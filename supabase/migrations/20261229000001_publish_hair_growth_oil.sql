-- Migration: 20261229000001_publish_hair_growth_oil.sql
-- Publishes Hair Growth Oil per owner approval.
-- Idempotent and preserves admin-edited price, MRP, stock, HSN, and tax rate.
-- Note: Gel Moisturizer remains unpublished (is_active = false) until its real data/images are added.

UPDATE public.products
SET is_active = true,
    updated_at = now()
WHERE slug = 'hair-growth-oil'
  AND deleted_at IS NULL;
