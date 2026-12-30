/**
 * Single authoritative state machine for Dr Ria's orders.
 * Every writer (verify route, Razorpay webhook, admin order API, cancellation)
 * MUST route state changes through this module so legacy `status` and the three
 * Phase 3A axes (`payment_status`, `approval_status`, `fulfilment_status`) never drift.
 */

export type LegacyOrderStatus =
  | 'pending'
  | 'paid'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export type PaymentStatus =
  | 'pending'
  | 'paid'
  | 'failed'
  | 'refund_pending'
  | 'refunded'
  | 'partially_refunded';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type FulfilmentStatus =
  | 'not_started'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export interface OrderStateSnapshot {
  status: LegacyOrderStatus;
  payment_status: PaymentStatus;
  approval_status: ApprovalStatus;
  fulfilment_status: FulfilmentStatus;
}

/**
 * Derives the legacy single-column `orders.status` from the 3-axis state.
 */
export function deriveLegacyStatus(state: {
  payment_status: PaymentStatus;
  approval_status: ApprovalStatus;
  fulfilment_status: FulfilmentStatus;
}): LegacyOrderStatus {
  if (state.fulfilment_status === 'cancelled') return 'cancelled';
  if (state.fulfilment_status === 'delivered') return 'delivered';
  if (state.fulfilment_status === 'shipped') return 'shipped';
  if (state.fulfilment_status === 'processing' || state.fulfilment_status === 'packed') {
    return 'processing';
  }
  if (state.payment_status === 'paid' || state.payment_status === 'refund_pending' || state.payment_status === 'partially_refunded' || state.payment_status === 'refunded') {
    return 'paid';
  }
  return 'pending';
}

/**
 * Maps an existing order row (even if Phase 3A columns aren't migrated yet) into a normalized snapshot.
 */
export function normalizeOrderState(row: {
  status?: string | null;
  payment_status?: string | null;
  approval_status?: string | null;
  fulfilment_status?: string | null;
  razorpay_payment_id?: string | null;
}): OrderStateSnapshot {
  const legacy = (row.status || 'pending') as LegacyOrderStatus;

  const payment_status: PaymentStatus = row.payment_status
    ? (row.payment_status as PaymentStatus)
    : ['paid', 'processing', 'shipped', 'delivered'].includes(legacy)
    ? 'paid'
    : legacy === 'cancelled' && row.razorpay_payment_id
    ? 'paid'
    : 'pending';

  const approval_status: ApprovalStatus = row.approval_status
    ? (row.approval_status as ApprovalStatus)
    : ['processing', 'shipped', 'delivered'].includes(legacy)
    ? 'approved'
    : 'pending';

  const fulfilment_status: FulfilmentStatus = row.fulfilment_status
    ? (row.fulfilment_status as FulfilmentStatus)
    : legacy === 'processing'
    ? 'processing'
    : legacy === 'shipped'
    ? 'shipped'
    : legacy === 'delivered'
    ? 'delivered'
    : legacy === 'cancelled'
    ? 'cancelled'
    : 'not_started';

  return {
    status: deriveLegacyStatus({ payment_status, approval_status, fulfilment_status }),
    payment_status,
    approval_status,
    fulfilment_status,
  };
}

/**
 * Validates cross-column DB CHECK invariants before persisting any state.
 */
export function validateOrderStateInvariants(
  state: OrderStateSnapshot
): { valid: true } | { valid: false; error: string } {
  if (state.approval_status === 'approved' && state.payment_status !== 'paid') {
    return {
      valid: false,
      error: 'An order can only be approved after payment is marked paid.',
    };
  }
  if (
    state.fulfilment_status !== 'not_started' &&
    state.fulfilment_status !== 'cancelled' &&
    state.approval_status !== 'approved'
  ) {
    return {
      valid: false,
      error: 'Fulfilment cannot begin before the order is approved.',
    };
  }
  return { valid: true };
}

/**
 * Produces the canonical update payload for the atomic `payment_status='pending' -> 'paid'` transition.
 */
export function buildPaidTransitionUpdate(
  razorpayPaymentId: string | undefined,
  nowIso: string = new Date().toISOString()
): {
  payment_status: 'paid';
  approval_status: 'pending';
  fulfilment_status: 'not_started';
  status: 'paid';
  razorpay_payment_id?: string;
  updated_at: string;
} {
  return {
    payment_status: 'paid',
    approval_status: 'pending',
    fulfilment_status: 'not_started',
    status: 'paid',
    ...(razorpayPaymentId ? { razorpay_payment_id: razorpayPaymentId } : {}),
    updated_at: nowIso,
  };
}

/**
 * Resolves an admin order transition request against the current state.
 * Enforces:
 * - Cancelled, shipped, and delivered orders NEVER revert to pending or paid.
 * - Fulfilment beyond not_started requires approval='approved' and payment='paid'.
 * - Legacy `status` stays strictly in sync with the 3 axes.
 */
export function resolveAdminOrderTransition(
  current: OrderStateSnapshot,
  request: {
    status?: LegacyOrderStatus;
    payment_status?: PaymentStatus;
    approval_status?: ApprovalStatus;
    fulfilment_status?: FulfilmentStatus;
  }
): { ok: true; next: OrderStateSnapshot } | { ok: false; error: string } {
  let payment_status = request.payment_status ?? current.payment_status;
  let approval_status = request.approval_status ?? current.approval_status;
  let fulfilment_status = request.fulfilment_status ?? current.fulfilment_status;

  // Map legacy status update cleanly onto the 3 axes when explicit axes weren't supplied
  if (
    request.status !== undefined &&
    request.payment_status === undefined &&
    request.approval_status === undefined &&
    request.fulfilment_status === undefined
  ) {
    switch (request.status) {
      case 'pending':
        if (current.fulfilment_status !== 'not_started' || current.payment_status === 'paid') {
          return {
            ok: false,
            error: 'Paid, shipped, delivered, or cancelled orders cannot revert to pending.',
          };
        }
        payment_status = 'pending';
        approval_status = 'pending';
        fulfilment_status = 'not_started';
        break;
      case 'paid':
        if (current.fulfilment_status !== 'not_started') {
          return {
            ok: false,
            error: 'Shipped, delivered, or cancelled orders cannot revert to paid.',
          };
        }
        payment_status = 'paid';
        if (approval_status !== 'approved') approval_status = 'pending';
        fulfilment_status = 'not_started';
        break;
      case 'processing':
        if (current.fulfilment_status === 'cancelled' || current.fulfilment_status === 'delivered') {
          return {
            ok: false,
            error: 'Cancelled or delivered orders cannot move back to processing.',
          };
        }
        if (current.payment_status !== 'paid') {
          return {
            ok: false,
            error: 'Only paid orders can move to processing.',
          };
        }
        payment_status = 'paid';
        approval_status = 'approved';
        fulfilment_status = 'processing';
        break;
      case 'shipped':
        if (current.fulfilment_status === 'cancelled' || current.fulfilment_status === 'delivered') {
          return {
            ok: false,
            error: 'Cancelled or delivered orders cannot move back to shipped.',
          };
        }
        if (current.payment_status !== 'paid') {
          return {
            ok: false,
            error: 'Only paid orders can be marked shipped.',
          };
        }
        payment_status = 'paid';
        approval_status = 'approved';
        fulfilment_status = 'shipped';
        break;
      case 'delivered':
        if (current.fulfilment_status === 'cancelled') {
          return {
            ok: false,
            error: 'Cancelled orders cannot be marked delivered.',
          };
        }
        if (current.payment_status !== 'paid') {
          return {
            ok: false,
            error: 'Only paid orders can be marked delivered.',
          };
        }
        payment_status = 'paid';
        approval_status = 'approved';
        fulfilment_status = 'delivered';
        break;
      case 'cancelled':
        fulfilment_status = 'cancelled';
        if (current.approval_status === 'pending') {
          approval_status = 'rejected';
        }
        break;
    }
  } else {
    // Guard explicit axis transitions against illegal reversions
    if (
      current.fulfilment_status === 'cancelled' &&
      fulfilment_status !== 'cancelled'
    ) {
      return { ok: false, error: 'Cancelled orders cannot be reopened.' };
    }
    if (
      (current.fulfilment_status === 'shipped' || current.fulfilment_status === 'delivered') &&
      (fulfilment_status === 'not_started' || payment_status === 'pending')
    ) {
      return {
        ok: false,
        error: 'Shipped or delivered orders cannot revert to unpaid or unstarted state.',
      };
    }
    if (current.payment_status === 'paid' && payment_status === 'pending') {
      return { ok: false, error: 'A paid order cannot revert to pending payment.' };
    }
  }

  const next: OrderStateSnapshot = {
    payment_status,
    approval_status,
    fulfilment_status,
    status: deriveLegacyStatus({ payment_status, approval_status, fulfilment_status }),
  };

  const invariant = validateOrderStateInvariants(next);
  if (!invariant.valid) {
    return { ok: false, error: invariant.error };
  }

  return { ok: true, next };
}

export interface AtomicPaidTransitionDeps {
  orderId: string;
  razorpayPaymentId: string;
  /** Atomic UPDATE ... WHERE id=$1 AND payment_status='pending' RETURNING id */
  tryMarkOrderPaid: () => Promise<{ updated: boolean }>;
  /** Read current order state when updated=false (for cancelled vs already-paid reporting) */
  readCurrentOrderState: () => Promise<OrderStateSnapshot | null>;
  clearCart: () => Promise<void>;
  decrementStockConditional: () => Promise<{ shortages: Array<{ slug: string; quantity: number }> }>;
  recordPaymentLedger: () => Promise<void>;
  sendConfirmationEmail: () => Promise<void>;
  writeAuditLog: (entry: {
    action: string;
    entityType: string;
    entityId: string;
    newValue: Record<string, unknown>;
  }) => Promise<void>;
  amountPaise: number;
  currency?: 'INR';
}

export type AtomicPaidOutcome =
  | { outcome: 'paid_now'; stockShortages: number }
  | { outcome: 'already_processed' }
  | { outcome: 'cancelled_payment_needs_review' }
  | { outcome: 'not_found' };

/**
 * Shared idempotent paid transition used by BOTH /api/orders/verify and /api/webhooks/razorpay.
 * Guarantees:
 * - Exactly one caller wins the atomic `payment_status='pending' -> 'paid'` update.
 * - Cart clear, stock decrement, and confirmation email run ONLY for the winning caller.
 * - Emails are always wrapped in try/catch so email failure never breaks payment confirmation.
 * - Stock shortages never go negative and write a durable `stock_shortage_after_payment` audit row.
 * - A payment captured on a cancelled order NEVER modifies the order and writes `payment_on_cancelled_order`.
 */
export async function executeAtomicPaidTransition(
  deps: AtomicPaidTransitionDeps
): Promise<AtomicPaidOutcome> {
  const { updated } = await deps.tryMarkOrderPaid();

  if (updated) {
    // Record idempotent captured payment row
    try {
      await deps.recordPaymentLedger();
    } catch (payErr) {
      console.error('[OrderStatus] Payment ledger insert warning:', payErr);
    }

    // Clear server cart only when this caller won the atomic transition
    try {
      await deps.clearCart();
    } catch (cartErr) {
      console.warn('[OrderStatus] Cart clear warning:', cartErr);
    }

    // Single conditional stock decrement (never goes negative)
    let shortages: Array<{ slug: string; quantity: number }> = [];
    try {
      const stockRes = await deps.decrementStockConditional();
      shortages = stockRes.shortages;
      if (shortages.length > 0) {
        await deps.writeAuditLog({
          action: 'stock_shortage_after_payment',
          entityType: 'orders',
          entityId: deps.orderId,
          newValue: {
            payment_id: deps.razorpayPaymentId,
            shortages,
            note: 'Order remains approval_status=pending for admin review.',
          },
        });
      }
    } catch (stockErr) {
      console.warn('[OrderStatus] Stock decrement warning:', stockErr);
    }

    // Send single confirmation email inside try/catch
    try {
      await deps.sendConfirmationEmail();
    } catch (emailErr) {
      console.error('[OrderStatus] Confirmation email failed:', emailErr);
    }

    return { outcome: 'paid_now', stockShortages: shortages.length };
  }

  // No row updated — inspect current state (read-only reporting)
  const current = await deps.readCurrentOrderState();
  if (!current) {
    return { outcome: 'not_found' };
  }

  if (current.fulfilment_status === 'cancelled' || current.status === 'cancelled') {
    // Record captured payment row for refund tracking without altering the order
    try {
      await deps.recordPaymentLedger();
    } catch (payErr) {
      console.error('[OrderStatus] Payment ledger insert warning (cancelled order):', payErr);
    }

    console.warn(
      `PAYMENT RECEIVED FOR CANCELLED ORDER ${deps.orderId} ${deps.razorpayPaymentId} needs refund review`
    );

    try {
      await deps.writeAuditLog({
        action: 'payment_on_cancelled_order',
        entityType: 'order',
        entityId: deps.orderId,
        newValue: {
          payment_id: deps.razorpayPaymentId,
          amount_paise: deps.amountPaise,
          currency: deps.currency ?? 'INR',
        },
      });
    } catch (auditErr) {
      console.error('[OrderStatus] Audit log insert error:', auditErr);
    }

    return { outcome: 'cancelled_payment_needs_review' };
  }

  return { outcome: 'already_processed' };
}

/**
 * Plain-English labels for customer order list and detail pages.
 */
export function describeOrderStatusesForCustomer(order: {
  status?: string | null;
  payment_status?: string | null;
  approval_status?: string | null;
  fulfilment_status?: string | null;
  razorpay_payment_id?: string | null;
}): {
  headline: string;
  paymentLabel: string;
  approvalLabel: string;
  fulfilmentLabel: string;
  state: OrderStateSnapshot;
} {
  const state = normalizeOrderState(order);

  const paymentLabel =
    state.payment_status === 'paid'
      ? 'Payment received'
      : state.payment_status === 'failed'
      ? 'Payment failed'
      : state.payment_status === 'refund_pending'
      ? 'Refund initiated'
      : state.payment_status === 'partially_refunded'
      ? 'Partially refunded'
      : state.payment_status === 'refunded'
      ? 'Refunded'
      : 'Awaiting payment';

  const approvalLabel =
    state.approval_status === 'approved'
      ? 'Order confirmed'
      : state.approval_status === 'rejected'
      ? 'Order could not be confirmed'
      : state.payment_status === 'paid'
      ? 'Awaiting confirmation'
      : 'Pending payment';

  const fulfilmentLabel =
    state.fulfilment_status === 'delivered'
      ? 'Delivered'
      : state.fulfilment_status === 'shipped'
      ? 'Shipped'
      : state.fulfilment_status === 'packed'
      ? 'Packed'
      : state.fulfilment_status === 'processing'
      ? 'Being prepared'
      : state.fulfilment_status === 'cancelled'
      ? 'Cancelled'
      : 'Not started yet';

  let headline = 'Awaiting payment';
  if (state.fulfilment_status === 'cancelled') {
    headline =
      state.payment_status === 'paid'
        ? 'Cancelled — refund review pending'
        : 'Order cancelled';
  } else if (state.fulfilment_status === 'delivered') {
    headline = 'Delivered';
  } else if (state.fulfilment_status === 'shipped') {
    headline = 'Shipped and on the way';
  } else if (state.fulfilment_status === 'packed') {
    headline = 'Packed and ready to ship';
  } else if (state.fulfilment_status === 'processing') {
    headline = 'Confirmed and being prepared';
  } else if (state.payment_status === 'paid' && state.approval_status === 'pending') {
    headline = 'Payment received, awaiting confirmation';
  } else if (state.payment_status === 'paid' && state.approval_status === 'approved') {
    headline = 'Order confirmed';
  } else if (state.payment_status === 'failed') {
    headline = 'Payment failed';
  } else if (state.payment_status === 'refund_pending') {
    headline = 'Refund initiated';
  } else if (state.payment_status === 'refunded') {
    headline = 'Refunded';
  }

  return { headline, paymentLabel, approvalLabel, fulfilmentLabel, state };
}
