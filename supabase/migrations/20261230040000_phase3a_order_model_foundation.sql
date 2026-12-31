-- Migration: 20261230040000_phase3a_order_model_foundation.sql
-- Phase 3A: Additive order model foundation.
-- Nothing is dropped; legacy rupee columns and legacy orders.status are kept in sync
-- and marked deprecated in comments.
--
-- IMPORTANT:
-- - Do NOT apply automatically; review and run manually in Supabase SQL Editor or via supabase db push.
-- - Reuse existing order_items.hsn_code (never duplicate).
-- - order_number is a customer-facing order reference generated from a sequence;
--   it is NOT a GST tax invoice number.

BEGIN;

--------------------------------------------------------------------------------
-- 1. ORDER NUMBER SEQUENCE (NOT A GST INVOICE NUMBER)
--------------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.order_number_seq START 1 INCREMENT 1;

--------------------------------------------------------------------------------
-- 2. ORDERS: PAISE COLUMNS, 3-AXIS STATUSES & SNAPSHOTS (ADDITIVE)
--------------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS subtotal_paise bigint NOT NULL DEFAULT 0 CHECK (subtotal_paise >= 0),
  ADD COLUMN IF NOT EXISTS discount_paise bigint NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  ADD COLUMN IF NOT EXISTS shipping_paise bigint NOT NULL DEFAULT 0 CHECK (shipping_paise >= 0),
  ADD COLUMN IF NOT EXISTS taxable_paise  bigint NOT NULL DEFAULT 0 CHECK (taxable_paise >= 0),
  ADD COLUMN IF NOT EXISTS cgst_paise     bigint NOT NULL DEFAULT 0 CHECK (cgst_paise >= 0),
  ADD COLUMN IF NOT EXISTS sgst_paise     bigint NOT NULL DEFAULT 0 CHECK (sgst_paise >= 0),
  ADD COLUMN IF NOT EXISTS igst_paise     bigint NOT NULL DEFAULT 0 CHECK (igst_paise >= 0),
  ADD COLUMN IF NOT EXISTS total_paise    bigint NOT NULL DEFAULT 0 CHECK (total_paise >= 0),
  ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS fulfilment_status text NOT NULL DEFAULT 'not_started',
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS order_number text,
  ADD COLUMN IF NOT EXISTS coupon_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS place_of_supply_state text;

-- Backfill order_number from sequence for existing orders (NOT a GST invoice number)
UPDATE public.orders
SET order_number = 'DRR-' || to_char((created_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYYMMDD')
                   || '-' || lpad(nextval('public.order_number_seq')::text, 6, '0')
WHERE order_number IS NULL;

ALTER TABLE public.orders
  ALTER COLUMN order_number SET DEFAULT (
    'DRR-' || to_char((now() AT TIME ZONE 'Asia/Kolkata')::date, 'YYYYMMDD')
    || '-' || lpad(nextval('public.order_number_seq')::text, 6, '0')
  );

CREATE UNIQUE INDEX IF NOT EXISTS orders_order_number_unique_idx
  ON public.orders (order_number);

-- Backfill paise columns from legacy whole-rupee columns (x 100)
UPDATE public.orders
SET subtotal_paise = subtotal::bigint * 100,
    shipping_paise = shipping::bigint * 100,
    total_paise    = total::bigint * 100,
    place_of_supply_state = COALESCE(place_of_supply_state, address_snapshot->>'state')
WHERE total_paise = 0 AND total > 0;

-- Backfill 3-axis statuses from legacy status column
UPDATE public.orders
SET
  payment_status = CASE
    WHEN status IN ('paid', 'processing', 'shipped', 'delivered') THEN 'paid'
    WHEN status = 'cancelled' AND razorpay_payment_id IS NOT NULL THEN 'paid'
    ELSE 'pending'
  END,
  approval_status = CASE
    WHEN status IN ('processing', 'shipped', 'delivered') THEN 'approved'
    ELSE 'pending'
  END,
  fulfilment_status = CASE
    WHEN status = 'processing' THEN 'processing'
    WHEN status = 'shipped'    THEN 'shipped'
    WHEN status = 'delivered'  THEN 'delivered'
    WHEN status = 'cancelled'  THEN 'cancelled'
    ELSE 'not_started'
  END;

-- Status value CHECK constraints
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_status_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_payment_status_check
  CHECK (payment_status IN ('pending', 'paid', 'failed', 'refund_pending', 'refunded', 'partially_refunded'));

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_approval_status_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_approval_status_check
  CHECK (approval_status IN ('pending', 'approved', 'rejected'));

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_fulfilment_status_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_fulfilment_status_check
  CHECK (fulfilment_status IN ('not_started', 'processing', 'packed', 'shipped', 'delivered', 'cancelled'));

-- Cross-column lifecycle invariants
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_approved_requires_paid_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_approved_requires_paid_check
  CHECK (approval_status <> 'approved' OR payment_status = 'paid');

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_fulfilment_requires_approved_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_fulfilment_requires_approved_check
  CHECK (fulfilment_status IN ('not_started', 'cancelled') OR approval_status = 'approved');

CREATE INDEX IF NOT EXISTS orders_payment_status_idx ON public.orders (payment_status);
CREATE INDEX IF NOT EXISTS orders_approval_status_idx ON public.orders (approval_status);
CREATE INDEX IF NOT EXISTS orders_fulfilment_status_idx ON public.orders (fulfilment_status);

-- Deprecation comments on legacy columns
COMMENT ON COLUMN public.orders.subtotal IS 'DEPRECATED (Phase 3A): legacy whole-rupee value. Use subtotal_paise.';
COMMENT ON COLUMN public.orders.shipping IS 'DEPRECATED (Phase 3A): legacy whole-rupee value. Use shipping_paise.';
COMMENT ON COLUMN public.orders.total IS 'DEPRECATED (Phase 3A): legacy whole-rupee value. Use total_paise.';
COMMENT ON COLUMN public.orders.status IS 'DEPRECATED (Phase 3A): kept in sync with payment_status, approval_status, fulfilment_status via lib/order-status.ts.';
COMMENT ON COLUMN public.orders.order_number IS 'Human-readable order reference from order_number_seq. NOT a GST invoice number.';

--------------------------------------------------------------------------------
-- 3. ORDER_ITEMS: PAISE COLUMNS & GST_RATE_AT_PURCHASE (REUSES EXISTING hsn_code)
--------------------------------------------------------------------------------
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS mrp_paise            bigint NOT NULL DEFAULT 0 CHECK (mrp_paise >= 0),
  ADD COLUMN IF NOT EXISTS unit_price_paise     bigint NOT NULL DEFAULT 0 CHECK (unit_price_paise >= 0),
  ADD COLUMN IF NOT EXISTS taxable_paise        bigint NOT NULL DEFAULT 0 CHECK (taxable_paise >= 0),
  ADD COLUMN IF NOT EXISTS cgst_paise           bigint NOT NULL DEFAULT 0 CHECK (cgst_paise >= 0),
  ADD COLUMN IF NOT EXISTS sgst_paise           bigint NOT NULL DEFAULT 0 CHECK (sgst_paise >= 0),
  ADD COLUMN IF NOT EXISTS igst_paise           bigint NOT NULL DEFAULT 0 CHECK (igst_paise >= 0),
  ADD COLUMN IF NOT EXISTS line_total_paise     bigint NOT NULL DEFAULT 0 CHECK (line_total_paise >= 0),
  ADD COLUMN IF NOT EXISTS gst_rate_at_purchase numeric(5, 2);

-- Backfill paise values from legacy rupee columns (tax columns remain 0 until Phase 3B tax verification)
UPDATE public.order_items
SET unit_price_paise = unit_price::bigint * 100,
    mrp_paise        = unit_price::bigint * 100,
    line_total_paise = (unit_price::bigint * quantity::bigint) * 100
WHERE line_total_paise = 0 AND unit_price > 0 AND quantity > 0;

COMMENT ON COLUMN public.order_items.unit_price IS 'DEPRECATED (Phase 3A): legacy whole-rupee value. Use unit_price_paise.';
COMMENT ON COLUMN public.order_items.taxable_amount IS 'DEPRECATED (Phase 3A): legacy integer value. Use taxable_paise (Phase 3B).';
COMMENT ON COLUMN public.order_items.tax_amount IS 'DEPRECATED (Phase 3A): legacy integer value. Use cgst_paise/sgst_paise/igst_paise (Phase 3B).';
COMMENT ON COLUMN public.order_items.discount_amount IS 'DEPRECATED (Phase 3A): legacy integer value.';
COMMENT ON COLUMN public.order_items.total_amount IS 'DEPRECATED (Phase 3A): legacy integer value. Use line_total_paise.';

--------------------------------------------------------------------------------
-- 4. PAYMENTS & REFUNDS: ADD UNAMBIGUOUS amount_paise (legacy amount had no unit comment)
--------------------------------------------------------------------------------
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS amount_paise bigint;

UPDATE public.payments
SET amount_paise = amount::bigint * 100
WHERE amount_paise IS NULL;

ALTER TABLE public.payments
  ALTER COLUMN amount_paise SET NOT NULL;

ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_amount_paise_check;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_amount_paise_check CHECK (amount_paise > 0);

COMMENT ON COLUMN public.payments.amount IS 'DEPRECATED (Phase 3A): legacy integer column (rupee-era, lacked unit comment). Use amount_paise.';

ALTER TABLE public.refunds
  ADD COLUMN IF NOT EXISTS amount_paise bigint;

UPDATE public.refunds
SET amount_paise = amount::bigint * 100
WHERE amount_paise IS NULL;

ALTER TABLE public.refunds
  ALTER COLUMN amount_paise SET NOT NULL;

ALTER TABLE public.refunds DROP CONSTRAINT IF EXISTS refunds_amount_paise_check;
ALTER TABLE public.refunds
  ADD CONSTRAINT refunds_amount_paise_check CHECK (amount_paise > 0);

COMMENT ON COLUMN public.refunds.amount IS 'DEPRECATED (Phase 3A): legacy integer column (rupee-era, lacked unit comment). Use amount_paise.';

COMMIT;
