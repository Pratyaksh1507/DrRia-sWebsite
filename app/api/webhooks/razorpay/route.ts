import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendOrderConfirmationEmail } from '@/lib/email';
import { decrementProductStock } from '@/lib/inventory';
import { paiseToWholeRupees, rupeesToPaise } from '@/lib/money';
import {
  buildPaidTransitionUpdate,
  executeAtomicPaidTransition,
  normalizeOrderState,
} from '@/lib/order-status';
import {
  verifyRazorpayWebhookSignature,
  verifyPaymentCapturedAndAmount,
  getRazorpayKeyId,
} from '@/lib/payment-verify';

interface RazorpayWebhookPayload {
  id?: string;
  event_id?: string;
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        method?: string;
      };
    };
  };
}

interface OrderItemRow {
  product_slug?: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  unit_price_paise?: number | null;
}

export async function POST(request: Request) {
  let eventId: string | null = null;
  let adminSupabase: ReturnType<typeof createAdminClient> | null = null;

  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-razorpay-signature');
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const rzpKeyId = getRazorpayKeyId();

    const isProduction = process.env.NODE_ENV === 'production';
    const isPlaceholderSecret = !webhookSecret || webhookSecret.includes('placeholder');

    if (isPlaceholderSecret) {
      if (isProduction || process.env.VERCEL) {
        return NextResponse.json(
          { error: 'Webhook secret is not configured in production.' },
          { status: 503 }
        );
      }
      console.warn(
        `[Webhook Warning] RAZORPAY_WEBHOOK_SECRET is unset; running in development mode (keyId: ${rzpKeyId || 'unset'}).`
      );
    } else {
      if (!signature) {
        return NextResponse.json({ error: 'Missing webhook signature' }, { status: 400 });
      }
      if (!verifyRazorpayWebhookSignature({ rawBody, signature, secret: webhookSecret })) {
        console.error('[Webhook Signature Mismatch] Invalid signature rejected.');
        return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
      }
    }

    let event: RazorpayWebhookPayload;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Malformed JSON payload' }, { status: 400 });
    }

    const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');
    eventId =
      request.headers.get('x-razorpay-event-id') ||
      event.id ||
      event.event_id ||
      `evt_${payloadHash}`;
    const eventType = event.event || 'unknown';

    adminSupabase = createAdminClient();

    // Idempotent webhook_events insert
    const { error: insertError } = await adminSupabase
      .from('webhook_events')
      .insert({
        gateway: 'razorpay',
        event_id: eventId,
        event_type: eventType,
        processing_status: 'processing',
        payload_hash: payloadHash,
      });

    if (insertError) {
      if (insertError.code === '23505' || insertError.message?.includes('duplicate key')) {
        const { data: existingEvent } = await adminSupabase
          .from('webhook_events')
          .select('processing_status, created_at')
          .eq('event_id', eventId)
          .single();

        if (existingEvent) {
          if (existingEvent.processing_status === 'processed') {
            return NextResponse.json({ received: true, duplicate: true, status: 'processed' });
          }
          const isFailed = existingEvent.processing_status === 'failed';
          const ageMs = Date.now() - new Date(existingEvent.created_at).getTime();
          const isStaleProcessing =
            existingEvent.processing_status === 'processing' && ageMs > 2 * 60 * 1000;

          if (isFailed || isStaleProcessing) {
            await adminSupabase
              .from('webhook_events')
              .update({ processing_status: 'processing', processed_at: null })
              .eq('event_id', eventId);
          } else {
            return NextResponse.json({ received: true, duplicate: true, status: 'processing' });
          }
        }
      } else {
        console.warn('[Webhook Event Record Warning]', insertError);
      }
    }

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const payment = event.payload?.payment?.entity;
      const razorpayOrderId = payment?.order_id;
      const razorpayPaymentId = payment?.id;

      if (!razorpayOrderId || !razorpayPaymentId) {
        await adminSupabase
          .from('webhook_events')
          .update({ processing_status: 'skipped', processed_at: new Date().toISOString() })
          .eq('event_id', eventId);
        return NextResponse.json({ received: true, skipped: true });
      }

      const { data: storedOrder, error: orderFetchError } = await adminSupabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('razorpay_order_id', razorpayOrderId)
        .maybeSingle();

      if (orderFetchError || !storedOrder) {
        await adminSupabase
          .from('webhook_events')
          .update({ processing_status: 'failed', processed_at: new Date().toISOString() })
          .eq('event_id', eventId);
        return NextResponse.json(
          { error: 'Order not found for gateway order ID' },
          { status: 404 }
        );
      }

      const orderTotalPaise =
        typeof storedOrder.total_paise === 'number' && storedOrder.total_paise > 0
          ? storedOrder.total_paise
          : rupeesToPaise(Number(storedOrder.total || 0));

      // Compare gateway amount directly against authoritative total_paise
      const verification = verifyPaymentCapturedAndAmount({
        payment: {
          status: payment?.status,
          amount: payment?.amount,
          currency: payment?.currency,
        },
        orderTotalPaise,
        orderTotalRupees: storedOrder.total,
      });

      if (!verification.valid) {
        await adminSupabase
          .from('webhook_events')
          .update({ processing_status: 'failed', processed_at: new Date().toISOString() })
          .eq('event_id', eventId);
        return NextResponse.json({ error: verification.error }, { status: 400 });
      }

      const result = await executeAtomicPaidTransition({
        orderId: storedOrder.id,
        razorpayPaymentId,
        amountPaise: orderTotalPaise,
        currency: 'INR',
        tryMarkOrderPaid: async () => {
          const payload = buildPaidTransitionUpdate(razorpayPaymentId);
          const { data: updatedOrders, error: updateError } = await adminSupabase!
            .from('orders')
            .update(payload)
            .eq('id', storedOrder.id)
            .eq('payment_status', 'pending')
            .select('id');

          if (updateError) throw updateError;
          return { updated: Boolean(updatedOrders && updatedOrders.length > 0) };
        },
        readCurrentOrderState: async () => {
          const { data: currentOrder, error: checkError } = await adminSupabase!
            .from('orders')
            .select('status, payment_status, approval_status, fulfilment_status, razorpay_payment_id')
            .eq('id', storedOrder.id)
            .maybeSingle();

          if (checkError || !currentOrder) return null;
          return normalizeOrderState(currentOrder);
        },
        recordPaymentLedger: async () => {
          const { error: payErr } = await adminSupabase!
            .from('payments')
            .insert({
              order_id: storedOrder.id,
              gateway: 'razorpay',
              gateway_payment_id: razorpayPaymentId,
              gateway_order_id: razorpayOrderId,
              amount: paiseToWholeRupees(orderTotalPaise),
              amount_paise: orderTotalPaise,
              currency: 'INR',
              status: 'captured',
              method: typeof payment?.method === 'string' ? payment.method : null,
            });
          if (payErr && payErr.code !== '23505') {
            throw payErr;
          }
        },
        clearCart: async () => {
          if (storedOrder.user_id) {
            await adminSupabase!.from('carts').delete().eq('user_id', storedOrder.user_id);
          }
        },
        decrementStockConditional: async () => {
          const orderItems = (storedOrder.order_items || []) as OrderItemRow[];
          const itemsToDecrement = orderItems
            .filter((i) => i.product_slug && i.quantity)
            .map((i) => ({ slug: i.product_slug!, quantity: i.quantity }));
          if (itemsToDecrement.length === 0) return { shortages: [] };
          const res = await decrementProductStock(itemsToDecrement);
          return { shortages: res.shortages };
        },
        sendConfirmationEmail: async () => {
          const address = storedOrder.address_snapshot || {};
          const customerEmail = address.email || storedOrder.user_email;
          if (!customerEmail) return;
          const orderItems = (storedOrder.order_items || []) as OrderItemRow[];
          await sendOrderConfirmationEmail({
            toEmail: customerEmail,
            customerName: address.name || 'Customer',
            orderId: storedOrder.id,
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
          await adminSupabase!.from('audit_logs').insert({
            action: entry.action,
            entity_type: entry.entityType,
            entity_id: entry.entityId,
            new_value: entry.newValue,
          });
        },
      });

      if (result.outcome === 'not_found') {
        await adminSupabase
          .from('webhook_events')
          .update({ processing_status: 'failed', processed_at: new Date().toISOString() })
          .eq('event_id', eventId);
        return NextResponse.json(
          { error: 'Order not found upon status check' },
          { status: 500 }
        );
      }

      await adminSupabase
        .from('webhook_events')
        .update({ processing_status: 'processed', processed_at: new Date().toISOString() })
        .eq('event_id', eventId);

      if (result.outcome === 'cancelled_payment_needs_review') {
        return NextResponse.json({
          received: true,
          note: 'Payment received for cancelled order. Flagged for review.',
        });
      }
    } else {
      await adminSupabase
        .from('webhook_events')
        .update({ processing_status: 'skipped', processed_at: new Date().toISOString() })
        .eq('event_id', eventId);
    }

    return NextResponse.json({ received: true });
  } catch (error: unknown) {
    console.error('[Webhook Exception]', error);
    if (eventId && adminSupabase) {
      try {
        await adminSupabase
          .from('webhook_events')
          .update({ processing_status: 'failed', processed_at: new Date().toISOString() })
          .eq('event_id', eventId);
      } catch (statusErr) {
        console.error('[Webhook Failed Status Update Error]', statusErr);
      }
    }
    const message = error instanceof Error ? error.message : 'Webhook processing failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
