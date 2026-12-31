-- Migration: 20261230010000_admin_part_a_schema.sql
-- Adds schema required by Admin Part A:
-- 1. public.app_settings (RLS enabled, ZERO client policies; admin API / server helper only)
-- 2. public.inventory_movements (RLS enabled, ZERO client policies; immutable movement log)
-- 3. Extends public.coupons with per_customer_limit, applicable_product_ids, and first_order_only
--
-- IMPORTANT: Run manually in Supabase SQL Editor or via supabase db push.

--------------------------------------------------------------------------------
-- 1. APP SETTINGS TABLE
--------------------------------------------------------------------------------
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;

-- Lock down all direct client access (anon / authenticated / public).
-- Only server-side service_role / postgres (via admin API / server helper) may access.
revoke all on table public.app_settings from anon, authenticated, public;
grant all on table public.app_settings to service_role, postgres;

-- Seed initial safe defaults without overwriting admin changes.
insert into public.app_settings (key, value)
values
  ('shipping_flat_paise', '0'::jsonb),
  ('free_shipping_threshold_paise', '0'::jsonb),
  ('support_whatsapp', '"+91-9469088317"'::jsonb),
  ('support_email', '"drrias.official@gmail.com"'::jsonb),
  ('low_stock_threshold', '10'::jsonb)
on conflict (key) do nothing;

--------------------------------------------------------------------------------
-- 2. INVENTORY MOVEMENTS TABLE (Append-Only Movement Log)
--------------------------------------------------------------------------------
create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  delta integer not null check (delta <> 0),
  previous_stock integer not null check (previous_stock >= 0),
  new_stock integer not null check (new_stock >= 0),
  reason text not null check (char_length(trim(reason)) between 3 and 300),
  admin_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_inventory_movements_product_created
  on public.inventory_movements(product_id, created_at desc);

create index if not exists idx_inventory_movements_created
  on public.inventory_movements(created_at desc);

alter table public.inventory_movements enable row level security;

revoke all on table public.inventory_movements from anon, authenticated, public;
grant all on table public.inventory_movements to service_role, postgres;

--------------------------------------------------------------------------------
-- 3. EXTEND COUPONS TABLE (Preserves existing columns and RLS=true/no policies)
--------------------------------------------------------------------------------
alter table public.coupons
  add column if not exists per_customer_limit integer check (per_customer_limit is null or per_customer_limit > 0);

alter table public.coupons
  add column if not exists applicable_product_ids uuid[];

alter table public.coupons
  add column if not exists first_order_only boolean not null default false;

-- Enforce uppercase trimmed coupon codes on future writes safely
alter table public.coupons
  drop constraint if exists coupons_code_uppercase_check;

alter table public.coupons
  add constraint coupons_code_uppercase_check
  check (code = upper(trim(code)) and code ~ '^[A-Z0-9_-]{3,32}$');
