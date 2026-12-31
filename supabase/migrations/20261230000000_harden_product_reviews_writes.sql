-- Migration: 20261230000000_harden_product_reviews_writes.sql
-- Hardens public.product_reviews write privileges so all submissions and edits
-- flow exclusively through the server API (service_role / postgres).
-- Prevents signed-in clients from spoofing verified_buyer, status, is_featured,
-- or admin_response directly via PostgREST while keeping non-buyer submissions
-- allowed through POST /api/products/[slug]/reviews.

revoke insert, update, delete on table public.product_reviews from anon, authenticated, public;

drop policy if exists "Authenticated customers can insert reviews" on public.product_reviews;
drop policy if exists "Customers can update own reviews" on public.product_reviews;

grant select on table public.product_reviews to anon, authenticated;
grant all on table public.product_reviews to service_role, postgres;
