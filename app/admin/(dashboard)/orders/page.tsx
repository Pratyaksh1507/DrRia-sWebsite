import React from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { normalizeOrderState } from '@/lib/order-status';
import AdminOrdersManager, {
  type AdminOrder,
  type OrderMetrics,
} from '@/components/admin/AdminOrdersManager';

export const instant = false;

interface AdminOrdersPageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function AdminOrdersPage({ searchParams }: AdminOrdersPageProps) {
  await requireAdmin();
  const sp = await searchParams;
  const initialSearch = typeof sp?.q === 'string' ? sp.q.trim().slice(0, 80) : '';

  let initialOrders: AdminOrder[] = [];
  const initialMetrics: OrderMetrics = {
    totalOrders: 0,
    totalRevenuePaise: 0,
    awaitingApproval: 0,
    pendingFulfillment: 0,
    pendingPayment: 0,
    inTransit: 0,
    delivered: 0,
  };
  let loadError: string | null = null;

  try {
    const colProbe = await queryDb<{
      has_phase3a: boolean;
    }>(`
      SELECT EXISTS(
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'total_paise'
      ) AS has_phase3a;
    `);
    const hasPhase3a = Boolean(colProbe.rows[0]?.has_phase3a);

    const extraCols = hasPhase3a
      ? `o.order_number, o.subtotal_paise, o.shipping_paise, o.total_paise,
         o.payment_status, o.approval_status, o.fulfilment_status, o.rejection_reason,`
      : `NULL::text AS order_number, (o.subtotal::bigint * 100) AS subtotal_paise,
         (o.shipping::bigint * 100) AS shipping_paise, (o.total::bigint * 100) AS total_paise,
         NULL::text AS payment_status, NULL::text AS approval_status,
         NULL::text AS fulfilment_status, NULL::text AS rejection_reason,`;

    const res = await queryDb<{
      id: string;
      order_number: string | null;
      user_id: string | null;
      status: AdminOrder['status'];
      payment_status: string | null;
      approval_status: string | null;
      fulfilment_status: string | null;
      rejection_reason: string | null;
      subtotal: number | string;
      shipping: number | string;
      total: number | string;
      subtotal_paise: number | string;
      shipping_paise: number | string;
      total_paise: number | string;
      address_snapshot: AdminOrder['address_snapshot'];
      razorpay_order_id: string | null;
      razorpay_payment_id: string | null;
      courier_name: string | null;
      awb_number: string | null;
      tracking_url: string | null;
      shipped_at: string | null;
      delivered_at: string | null;
      cancellation_reason: string | null;
      created_at: Date | string;
      updated_at: Date | string;
      items: AdminOrder['items'];
    }>(
      `SELECT
        o.id,
        o.user_id,
        o.status,
        ${extraCols}
        o.subtotal,
        o.shipping,
        o.total,
        o.address_snapshot,
        o.razorpay_order_id,
        o.razorpay_payment_id,
        o.courier_name,
        o.awb_number,
        o.tracking_url,
        o.shipped_at,
        o.delivered_at,
        o.cancellation_reason,
        o.created_at,
        o.updated_at,
        COALESCE(
          json_agg(
            json_build_object(
              'id', oi.id,
              'product_slug', oi.product_slug,
              'product_name', oi.product_name,
              'unit_price', oi.unit_price,
              'quantity', oi.quantity,
              'hsn_code', oi.hsn_code
            )
          ) FILTER (WHERE oi.id IS NOT NULL),
          '[]'::json
        ) AS items
      FROM public.orders o
      LEFT JOIN public.order_items oi ON oi.order_id = o.id
      GROUP BY o.id
      ORDER BY o.created_at DESC
      LIMIT 100;`
    );

    initialOrders = res.rows.map((r) => {
      const state = normalizeOrderState(r);
      const totalPaise = Number(r.total_paise || 0) || Number(r.total || 0) * 100;
      const subtotalPaise = Number(r.subtotal_paise || 0) || Number(r.subtotal || 0) * 100;
      const shippingPaise = Number(r.shipping_paise || 0) || Number(r.shipping || 0) * 100;
      return {
        id: r.id,
        order_number: r.order_number,
        user_id: r.user_id,
        status: state.status,
        payment_status: state.payment_status,
        approval_status: state.approval_status,
        fulfilment_status: state.fulfilment_status,
        rejection_reason: r.rejection_reason,
        subtotal: Number(r.subtotal) || 0,
        shipping: Number(r.shipping) || 0,
        total: Number(r.total) || 0,
        subtotal_paise: subtotalPaise,
        shipping_paise: shippingPaise,
        total_paise: totalPaise,
        address_snapshot: r.address_snapshot,
        razorpay_order_id: r.razorpay_order_id,
        razorpay_payment_id: r.razorpay_payment_id,
        courier_name: r.courier_name,
        awb_number: r.awb_number,
        tracking_url: r.tracking_url,
        shipped_at: r.shipped_at,
        delivered_at: r.delivered_at,
        cancellation_reason: r.cancellation_reason,
        created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
        items: r.items || [],
      };
    });

    initialMetrics.totalOrders = initialOrders.length;
    for (const o of initialOrders) {
      if (o.payment_status === 'paid') {
        initialMetrics.totalRevenuePaise += o.total_paise;
      }
      if (o.payment_status === 'paid' && o.approval_status === 'pending' && o.fulfilment_status !== 'cancelled') {
        initialMetrics.awaitingApproval += 1;
      }
      if (['processing', 'packed'].includes(o.fulfilment_status)) {
        initialMetrics.pendingFulfillment += 1;
      } else if (o.fulfilment_status === 'shipped') {
        initialMetrics.inTransit += 1;
      } else if (o.fulfilment_status === 'delivered') {
        initialMetrics.delivered += 1;
      } else if (o.payment_status === 'pending' && o.fulfilment_status !== 'cancelled') {
        initialMetrics.pendingPayment += 1;
      }
    }
  } catch (err) {
    console.warn('[AdminOrdersPage] Could not query live orders from database:', err);
    loadError = 'Unable to load orders from the database right now.';
  }

  return (
    <AdminOrdersManager
      initialOrders={initialOrders}
      initialMetrics={initialMetrics}
      initialSearch={initialSearch}
      initialError={loadError}
    />
  );
}
