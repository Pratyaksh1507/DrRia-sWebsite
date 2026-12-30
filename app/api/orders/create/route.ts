import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getProductBySlug, ProductQueryError } from '@/lib/products';
import { getRazorpayKeyId } from '@/lib/payment-verify';
import { isPaymentMethodEnabled } from '@/lib/payment-methods';
import { getPublicSettings } from '@/lib/settings';
import { productSlugSchema } from '@/lib/cart-schema';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendOrderConfirmationEmail } from '@/lib/email';
import { checkRateLimit } from '@/lib/rate-limit';
import { decrementProductStock } from '@/lib/inventory';
import { createOrder, type ExistingOrderRecord } from '@/lib/order-intake';

const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        slug: productSlugSchema,
        quantity: z.number().int().min(1).max(20),
      })
    )
    .min(1, 'Cart cannot be empty'),
  address: z.object({
    name: z.string().min(2, 'Name is required'),
    phone: z.string().regex(/^[6-9]\d{9}$/, 'Valid 10-digit mobile number required'),
    line1: z.string().min(3, 'Address line 1 is required'),
    line2: z.string().optional().default(''),
    city: z.string().min(2, 'City is required'),
    state: z.string().min(2, 'State is required'),
    pincode: z.string().regex(/^\d{6}$/, 'Valid 6-digit PIN code required'),
  }),
  paymentMethod: z.enum(['online', 'cod']).optional().default('online'),
  idempotencyKey: z.string().optional(),
});

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`order_create_${ip}`)) {
    return NextResponse.json(
      { error: 'Too many requests. Please slow down.' },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const validation = createOrderSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.error.issues[0].message },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in.' },
        { status: 401 }
      );
    }

    const adminSupabase = createAdminClient();
    const rzpKey = getRazorpayKeyId();
    const rzpSecret = process.env.RAZORPAY_KEY_SECRET;
    const publicSettings = await getPublicSettings();

    const result = await createOrder(
      {
        userId: user.id,
        userEmail: user.email,
        ...validation.data,
      },
      {
        isProduction: process.env.NODE_ENV === 'production',
        allowDevMockGateway:
          process.env.NODE_ENV === 'development' && !process.env.VERCEL,
        codEnabled: isPaymentMethodEnabled('cod'),
        shippingSettings: {
          shipping_flat_paise: publicSettings.shipping_flat_paise,
          free_shipping_threshold_paise: publicSettings.free_shipping_threshold_paise,
        },
        razorpayKeyId: rzpKey,
        razorpayKeySecret: rzpSecret,
        catalogue: {
          getProductBySlug: async (slug) => {
            const p = await getProductBySlug(slug);
            if (!p) return undefined;
            return {
              id: p.id,
              slug: p.slug,
              name: p.name,
              price: p.price,
              mrp: p.mrp,
              hsnCode: p.hsnCode,
              isActive: p.isActive,
              inStock: p.inStock,
              stockQuantity: p.stockQuantity,
            };
          },
        },
        orders: {
          async findByIdempotencyKey(key, userId) {
            const { data } = await adminSupabase
              .from('orders')
              .select('id, razorpay_order_id, total, total_paise')
              .eq('idempotency_key', key)
              .eq('user_id', userId)
              .maybeSingle<ExistingOrderRecord>();
            return data || null;
          },
          async insertOrder(record) {
            const { error } = await adminSupabase.from('orders').insert(record);
            return { error };
          },
          async insertOrderItems(records) {
            const { error } = await adminSupabase.from('order_items').insert(records);
            return { error };
          },
        },
        payments: {
          async createGatewayOrder({ amountPaise, currency, receipt }) {
            const authHeader = Buffer.from(`${rzpKey}:${rzpSecret}`).toString('base64');
            const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Basic ${authHeader}`,
              },
              body: JSON.stringify({
                amount: amountPaise,
                currency,
                receipt,
              }),
            });

            if (!rzpRes.ok) {
              return { ok: false, error: `Razorpay returned HTTP ${rzpRes.status}` };
            }

            const rzpData = await rzpRes.json();
            if (!rzpData?.id) {
              return { ok: false, error: 'Razorpay response missing order id' };
            }
            return { ok: true, id: String(rzpData.id) };
          },
        },
        stock: {
          async decrementStock(items) {
            await decrementProductStock(items);
          },
        },
        mailer: {
          async sendOrderConfirmation(payload) {
            await sendOrderConfirmationEmail(payload);
          },
        },
      }
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(result.data, { status: result.status });
  } catch (error: unknown) {
    if (error instanceof ProductQueryError) {
      console.error('[Order Create] Product catalogue query failed:', error.message);
      return NextResponse.json(
        { error: 'Product catalogue is temporarily unavailable. Please try again later.' },
        { status: 503 }
      );
    }
    console.error('[Order Creation Exception]', error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: 'Failed to create order. Please try again later.' },
      { status: 500 }
    );
  }
}
