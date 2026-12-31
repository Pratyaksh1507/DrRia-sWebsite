-- Migration: 20261230020000_phase2_6_product_defaults_and_tax_verified.sql
-- Phase 2.6: Drop fabricated/hardcoded column defaults on public.products,
-- add tax_verified boolean flag (default false), and reset rating/reviews_count
-- for products that have zero rows in public.product_reviews.
--
-- IMPORTANT:
-- - Does NOT modify hsn_code or tax_rate values.
-- - Do NOT run automatically; review and run manually in Supabase SQL Editor or via supabase db push.

BEGIN;

-- 1. Drop misleading/hardcoded column defaults
ALTER TABLE public.products
  ALTER COLUMN manufacturer_details DROP DEFAULT;

ALTER TABLE public.products
  ALTER COLUMN marketed_by DROP DEFAULT;

ALTER TABLE public.products
  ALTER COLUMN rating DROP DEFAULT;

-- 2. Track whether HSN/GST has been accountant-verified (never modifies hsn_code or tax_rate)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS tax_verified boolean NOT NULL DEFAULT false;

-- 3. Clear fabricated/seed ratings for products with no real rows in public.product_reviews
UPDATE public.products p
SET rating = NULL,
    reviews_count = 0
WHERE NOT EXISTS (
  SELECT 1
  FROM public.product_reviews r
  WHERE r.product_id = p.id
);

COMMIT;
