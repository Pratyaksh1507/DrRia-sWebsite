import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendOrderConfirmationEmail } from '@/lib/email';
import { checkRateLimit } from '@/lib/rate-limit';
import { decrementProductStock } from '@/lib/inventory';
import { paiseToWholeRupees, rupeesToPaise } from '@/lib/money';
import {
  buildPaidTransitionUpdate,
  executeAtomicPaidTransition,
  normalizeOrderState,
} from '@/lib/order-status';
import {
  verifyRazorpayPaymentSignature,
  verifyPaymentCapturedAndAmount,
  getRazorpayKeyId,
} from '@/lib/payment-verify';

const verifyPaymentSchema = z.object({
  orderId: z.string().min(1),
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

interface OrderItemRow {
  product_slug?: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  unit_price_paise?: number | null;
}

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`order_verify_${ip}`, 15, 60000)) {
    return NextResponse.json(
      { error: 'Too many requests. Please slow down.' },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const validation = verifyPaymentSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.error.issues[0].message },
        { status: 400 }
      );
    }

    const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      validation.data;

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized request.' }, { status: 401 });
    }

    const adminSupabase = createAdminClient();

    // Confirm order belongs to the signed-in user
    const { data: order, error: fetchError } = await adminSupabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', orderId)
      .eq('user_id', user.id)
      .single();

    if (fetchError || !order) {
      return NextResponse.json(
        { error: 'Order not found or access denied.' },
        { status: 404 }
      );
    }

    if (order.razorpay_order_id !== razorpay_order_id) {
      return NextResponse.json(
        { error: 'Razorpay order ID mismatch.' },
        { status: 400 }
      );
    }

    const orderTotalPaise =
      typeof order.total_paise === 'number' && order.total_paise > 0
        ? order.total_paise
        : rupeesToPaise(Number(order.total || 0));

    const isProduction = process.env.NODE_ENV === 'production';
    const rzpSecret = process.env.RAZORPAY_KEY_SECRET;
    const isPlaceholderSecret = !rzpSecret || rzpSecret.includes('placeholder');

    let paymentMethodName: string | null = null;

    if (isPlaceholderSecret) {
      if (isProduction || process.env.VERCEL) {
        return NextResponse.json(
          { error: 'Payment gateway configuration is unavailable in production.' },
          { status: 503 }
        );
      }
      console.log('[Payment Verification Mock] Gateway secret unset; running in development test mode.');
    } else {
      if (
        !verifyRazorpayPaymentSignature({
          orderId: razorpay_order_id,
          paymentId: razorpay_payment_id,
          signature: razorpay_signature,
          secret: rzpSecret,
        })
      ) {
        return NextResponse.json(
          { error: 'Payment signature verification failed. Tampering detected.' },
          { status: 400 }
        );
      }

      const rzpKeyId = getRazorpayKeyId();
      if (!rzpKeyId) {
        return NextResponse.json(
          { error: 'Razorpay Key ID is not configured.' },
          { status: 500 }
        );
      }

      const authHeader = Buffer.from(`${rzpKeyId}:${rzpSecret}`).toString('base64');
      const rzpRes = await fetch(`https://api.razorpay.com/v1/payments/${razorpay_payment_id}`, {
        headers: {
          Authorization: `Basic ${authHeader}`,
        },
      });

      if (!rzpRes.ok) {
        return NextResponse.json(
          { error: 'Failed to verify payment status with payment gateway.' },
          { status: 400 }
        );
      }

      const payment = await rzpRes.json();
      paymentMethodName = typeof payment?.method === 'string' ? payment.method : null;

      // Compare gateway amount directly against authoritative total_paise
      const verification = verifyPaymentCapturedAndAmount({
        payment: {
          status: payment?.status,
          amount: payment?.amount,
          currency: payment?.currency,
        },
        orderTotalPaise,
        orderTotalRupees: order.total,
      });

      if (!verification.valid) {
        return NextResponse.json({ error: verification.error }, { status: 400 });
      }
    }

    const result = await executeAtomicPaidTransition({
      orderId,
      razorpayPaymentId: razorpay_payment_id,
      amountPaise: orderTotalPaise,
      currency: 'INR',
      tryMarkOrderPaid: async () => {
        const payload = buildPaidTransitionUpdate(razorpay_payment_id);
        const { data: updatedRows, error: updateError } = await adminSupabase
          .from('orders')
          .update(payload)
          .eq('id', orderId)
          .eq('payment_status', 'pending')
          .select('id');

        if (updateError) {
          throw updateError;
        }
        return { updated: Boolean(updatedRows && updatedRows.length > 0) };
      },
      readCurrentOrderState: async () => {
        const { data: currentOrder, error: readErr } = await adminSupabase
          .from('orders')
          .select('status, payment_status, approval_status, fulfilment_status, razorpay_payment_id')
          .eq('id', orderId)
          .maybeSingle();

        if (readErr || !currentOrder) return null;
        return normalizeOrderState(currentOrder);
      },
      recordPaymentLedger: async () => {
        const { error: payErr } = await adminSupabase
          .from('payments')
          .insert({
            order_id: orderId,
            gateway: 'razorpay',
            gateway_payment_id: razorpay_payment_id,
            gateway_order_id: razorpay_order_id,
            amount: paiseToWholeRupees(orderTotalPaise),
            amount_paise: orderTotalPaise,
            currency: 'INR',
            status: 'captured',
            method: paymentMethodName,
          });
        if (payErr && payErr.code !== '23505') {
          throw payErr;
        }
      },
      clearCart: async () => {
        await adminSupabase.from('carts').delete().eq('user_id', user.id);
      },
      decrementStockConditional: async () => {
        const orderItems = (order.order_items || []) as OrderItemRow[];
        const itemsToDecrement = orderItems
          .filter((i) => i.product_slug && i.quantity)
          .map((i) => ({ slug: i.product_slug!, quantity: i.quantity }));
        if (itemsToDecrement.length === 0) return { shortages: [] };
        const res = await decrementProductStock(itemsToDecrement);
        return { shortages: res.shortages };
      },
      sendConfirmationEmail: async () => {
        if (!user.email) return;
        const address = order.address_snapshot || {
          line1: 'Address provided at checkout',
          city: '',
          state: '',
          pincode: '',
        };
        const orderItems = (order.order_items || []) as OrderItemRow[];
        await sendOrderConfirmationEmail({
          toEmail: user.email,
          customerName: address.name || user.user_metadata?.full_name || 'Customer',
          orderId,
          total: paiseToWholeRupees(orderTotalPaise),
          items: orderItems.map((i) => ({
            name: i.product_name,
            quantity: i.quantity,
            price:
              typeof i.unit_price_paise === 'number' && i.unit_price_paise > 0
                ? paiseToWholeRupees(i.unit_price_paise)
                : i.unit_price,
          })),
          address,
        });
      },
      writeAuditLog: async (entry) => {
        await adminSupabase.from('audit_logs').insert({
          action: entry.action,
          entity_type: entry.entityType,
          entity_id: entry.entityId,
          new_value: entry.newValue,
        });
      },
    });

    if (result.outcome === 'not_found') {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    if (result.outcome === 'cancelled_payment_needs_review') {
      return NextResponse.json({
        success: false,
        code: 'ORDER_CANCELLED_PAYMENT_RECEIVED',
        message: 'Payment received for a cancelled order. Our team will contact you about a refund.',
        orderId,
      });
    }

    return NextResponse.json({
      success: true,
      orderId,
      message:
        result.outcome === 'already_processed'
          ? 'Payment already verified.'
          : 'Payment verified successfully.',
    });
  } catch (error: unknown) {
    console.error('[Payment Verification Error]', error);
    const message = error instanceof Error ? error.message : 'Payment verification failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
