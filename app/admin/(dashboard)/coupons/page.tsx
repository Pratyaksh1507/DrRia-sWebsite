import React from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import AdminCouponsManager, {
  type AdminCouponRow,
  type CouponProductOption,
} from '@/components/admin/AdminCouponsManager';

export const instant = false;

export default async function AdminCouponsPage() {
  await requireAdmin();

  let coupons: AdminCouponRow[] = [];
  let productOptions: CouponProductOption[] = [];
  let loadError: string | null = null;

  try {
    const prodRes = await queryDb<CouponProductOption>(
      `SELECT id, name, slug FROM public.products WHERE deleted_at IS NULL ORDER BY name ASC;`
    );
    productOptions = prodRes.rows;
  } catch (err) {
    console.error('[AdminCouponsPage] Failed to load product options:', err);
  }

  try {
    const res = await queryDb<{
      id: string;
      code: string;
      discount_type: 'percentage' | 'flat';
      discount_value: number;
      min_order_value: number;
      max_discount: number | null;
      usage_limit: number | null;
      per_customer_limit?: number | null;
      applicable_product_ids?: string[] | null;
      first_order_only?: boolean;
      times_used: number;
      redemption_count: number;
      is_active: boolean;
      starts_at: Date | string;
      expires_at: Date | string | null;
      created_at: Date | string;
    }>(
      `SELECT c.*,
              COALESCE((SELECT COUNT(*)::int FROM public.coupon_redemptions cr WHERE cr.coupon_id = c.id), 0) AS redemption_count
       FROM public.coupons c
       ORDER BY c.created_at DESC;`
    );
    coupons = res.rows.map((r) => ({
      id: r.id,
      code: r.code,
      discount_type: r.discount_type,
      discount_value: r.discount_value,
      min_order_value: r.min_order_value,
      max_discount: r.max_discount,
      usage_limit: r.usage_limit,
      per_customer_limit: r.per_customer_limit ?? null,
      applicable_product_ids: r.applicable_product_ids ?? null,
      first_order_only: Boolean(r.first_order_only),
      times_used: r.times_used,
      redemption_count: r.redemption_count,
      is_active: r.is_active,
      starts_at: r.starts_at instanceof Date ? r.starts_at.toISOString() : String(r.starts_at),
      expires_at: r.expires_at
        ? r.expires_at instanceof Date
          ? r.expires_at.toISOString()
          : String(r.expires_at)
        : null,
      created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    }));
  } catch (err) {
    console.error('[AdminCouponsPage] Failed to load coupons:', err);
    loadError =
      'Unable to load coupons. Confirm migration 20261230010000_admin_part_a_schema.sql has been applied.';
  }

  return (
    <AdminCouponsManager
      initialCoupons={coupons}
      productOptions={productOptions}
      initialError={loadError}
    />
  );
}
