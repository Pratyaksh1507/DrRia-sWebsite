import { maskSensitiveAuditValue } from './admin-part-a.ts';
import { formatPaiseINR } from './money.ts';

export type RawAuditEntry = {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  old_value?: unknown;
  new_value?: unknown;
  ip?: string | null;
  created_at: Date | string;
};

export interface AuditFieldDiff {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface FormattedAuditEntry {
  title: string;
  summary: string;
  severity: 'urgent' | 'warning' | 'info';
  diffs: AuditFieldDiff[];
  maskedOld: unknown;
  maskedNew: unknown;
}

const ACTION_TITLES: Record<string, { title: string; severity: 'urgent' | 'warning' | 'info' }> = {
  admin_provisioned: { title: 'Admin account provisioned', severity: 'info' },
  admin_login: { title: 'Admin signed in', severity: 'info' },
  admin_logout: { title: 'Admin signed out', severity: 'info' },
  admin_password_verified: { title: 'Admin password verified', severity: 'info' },
  admin_mfa_enrolled: { title: 'MFA authenticator enrolled', severity: 'info' },
  admin_sessions_revoked_all: { title: 'Signed out from all devices', severity: 'warning' },
  failed_admin_login: { title: 'Failed admin sign-in attempt', severity: 'warning' },
  unauthorized_admin_access_attempt: { title: 'Blocked non-admin login attempt', severity: 'urgent' },
  unauthorized_admin_api_access: { title: 'Blocked non-admin API access', severity: 'urgent' },
  inventory_stock_adjusted: { title: 'Inventory stock adjusted', severity: 'info' },
  stock_shortage_after_payment: { title: 'Stock shortage after payment', severity: 'urgent' },
  payment_on_cancelled_order: { title: 'Payment received on cancelled order', severity: 'urgent' },
  order_status_updated: { title: 'Order status updated', severity: 'info' },
  coupon_created: { title: 'Coupon created', severity: 'info' },
  coupon_updated: { title: 'Coupon updated', severity: 'info' },
  coupon_activated: { title: 'Coupon activated', severity: 'info' },
  coupon_deactivated: { title: 'Coupon deactivated', severity: 'info' },
  coupon_deleted: { title: 'Unused coupon deleted', severity: 'warning' },
  app_settings_updated: { title: 'Store settings updated', severity: 'warning' },
  product_created: { title: 'Product added', severity: 'info' },
  product_updated: { title: 'Product updated', severity: 'info' },
  product_deleted: { title: 'Product deleted', severity: 'warning' },
};

const FIELD_LABELS: Record<string, string> = {
  price: 'Price',
  mrp: 'MRP',
  stock_quantity: 'Stock',
  is_active: 'Published',
  tax_rate: 'GST rate',
  hsn_code: 'HSN code',
  tax_verified: 'Tax verified',
  shipping_flat_paise: 'Flat shipping',
  free_shipping_threshold_paise: 'Free-shipping threshold',
  support_whatsapp: 'Support WhatsApp',
  support_email: 'Support email',
  low_stock_threshold: 'Low-stock threshold',
  status: 'Legacy status',
  payment_status: 'Payment',
  approval_status: 'Confirmation',
  fulfilment_status: 'Fulfilment',
  courier_name: 'Courier',
  awb_number: 'AWB',
  tracking_url: 'Tracking URL',
  code: 'Code',
  discount_value: 'Discount',
  discount_type: 'Type',
  min_order_value: 'Min order',
  delta: 'Change',
  reason: 'Reason',
  email: 'Email',
  amount_paise: 'Amount',
};

function humanizeAction(action: string): string {
  return action
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatFieldValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    if (field.endsWith('_paise') && Number.isSafeInteger(value) && value >= 0) {
      return formatPaiseINR(value);
    }
    if (field === 'price' || field === 'mrp' || field === 'min_order_value') {
      return `₹${value.toLocaleString('en-IN')}`;
    }
    if (field === 'tax_rate') return `${value}%`;
    if (field === 'delta') return value > 0 ? `+${value}` : String(value);
    return value.toLocaleString('en-IN');
  }
  if (typeof value === 'string') return value.length > 64 ? `${value.slice(0, 61)}...` : value;
  if (Array.isArray(value)) return `${value.length} item${value.length === 1 ? '' : 's'}`;
  return JSON.stringify(value).slice(0, 64);
}

function asRecord(val: unknown): Record<string, unknown> | null {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return null;
}

/**
 * Formats an audit log row into plain-English labels and field-level diffs.
 * Sensitive fields are always redacted via maskSensitiveAuditValue().
 */
export function formatAuditEntry(row: RawAuditEntry): FormattedAuditEntry {
  const meta = ACTION_TITLES[row.action] || {
    title: humanizeAction(row.action),
    severity: 'info' as const,
  };

  const maskedOld = maskSensitiveAuditValue(row.old_value ?? null);
  const maskedNew = maskSensitiveAuditValue(row.new_value ?? null);
  const oldRec = asRecord(maskedOld);
  const newRec = asRecord(maskedNew);

  const diffs: AuditFieldDiff[] = [];

  if (oldRec && newRec) {
    const keys = new Set([...Object.keys(oldRec), ...Object.keys(newRec)]);
    for (const key of keys) {
      if (key === 'updated_at' || key === 'created_at' || key === 'id') continue;
      const beforeRaw = oldRec[key];
      const afterRaw = newRec[key];
      if (JSON.stringify(beforeRaw) === JSON.stringify(afterRaw)) continue;
      diffs.push({
        field: key,
        label: FIELD_LABELS[key] || humanizeAction(key),
        before: formatFieldValue(key, beforeRaw),
        after: formatFieldValue(key, afterRaw),
      });
    }
  } else if (newRec) {
    for (const [key, val] of Object.entries(newRec)) {
      if (key === 'updated_at' || key === 'created_at' || key === 'id') continue;
      if (val === null || val === undefined) continue;
      diffs.push({
        field: key,
        label: FIELD_LABELS[key] || humanizeAction(key),
        before: '—',
        after: formatFieldValue(key, val),
      });
      if (diffs.length >= 4) break;
    }
  }

  let summary = '';
  if (row.action === 'inventory_stock_adjusted' && newRec) {
    const delta = typeof newRec.delta === 'number' ? (newRec.delta > 0 ? `+${newRec.delta}` : String(newRec.delta)) : '';
    const nextQty = newRec.stock_quantity;
    const prevQty = oldRec?.stock_quantity;
    const reason = typeof newRec.reason === 'string' ? ` · "${newRec.reason}"` : '';
    summary =
      prevQty !== undefined && nextQty !== undefined
        ? `Stock ${prevQty} → ${nextQty} (${delta})${reason}`
        : `Adjusted by ${delta}${reason}`;
  } else if (row.action === 'payment_on_cancelled_order' && newRec) {
    const amt =
      typeof newRec.amount_paise === 'number'
        ? formatPaiseINR(newRec.amount_paise)
        : typeof newRec.amount === 'number'
        ? `₹${newRec.amount.toLocaleString('en-IN')}`
        : 'Amount unknown';
    summary = `Order ${row.entity_id} · ${amt} needs refund review`;
  } else if (row.action === 'stock_shortage_after_payment') {
    summary = `Order ${row.entity_id} stayed pending confirmation for review`;
  } else if (row.action === 'coupon_created' && newRec?.code) {
    const desc =
      newRec.discount_type === 'percentage'
        ? `${newRec.discount_value}% off`
        : `₹${newRec.discount_value} off`;
    summary = `${String(newRec.code)} (${desc})`;
  } else if (row.action === 'app_settings_updated' && diffs.length > 0) {
    summary = diffs
      .slice(0, 3)
      .map((d) => `${d.label}: ${d.before} → ${d.after}`)
      .join(' · ');
  } else if (diffs.length > 0) {
    summary = diffs
      .slice(0, 3)
      .map((d) => (d.before === '—' ? `${d.label}: ${d.after}` : `${d.label}: ${d.before} → ${d.after}`))
      .join(' · ');
  } else {
    summary = `${humanizeAction(row.entity_type)} (${row.entity_id.slice(0, 12)})`;
  }

  return {
    title: meta.title,
    summary,
    severity: meta.severity,
    diffs: diffs.slice(0, 8),
    maskedOld,
    maskedNew,
  };
}
