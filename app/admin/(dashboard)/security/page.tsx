import React from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import { createClient } from '@/lib/supabase/server';
import { queryDb } from '@/lib/db';
import { getEnabledPaymentMethods } from '@/lib/payment-methods';
import AdminSecurityPanel, { type SystemReadinessCheck } from '@/components/admin/AdminSecurityPanel';

export const instant = false;

export default async function AdminSecurityPage() {
  const user = await requireAdmin();
  const supabase = await createClient();

  let currentAal = 'aal1';
  let verifiedTotpCount = 0;

  try {
    const { data: mfaData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    currentAal = mfaData?.currentLevel || 'aal1';
  } catch {}

  try {
    const { data: factorData } = await supabase.auth.mfa.listFactors();
    const totpFactors = factorData?.totp || [];
    verifiedTotpCount = totpFactors.filter((f) => f.status === 'verified').length;
  } catch {}

  // Strictly read-only boolean/label status checks — ZERO secret values ever leave the server.
  let dbReachable = false;
  let hasAppSettings = false;
  let hasInventoryMovements = false;
  let hasTaxVerified = false;
  let hasTotalPaise = false;

  try {
    const probe = await queryDb<{
      has_app_settings: boolean;
      has_inventory_movements: boolean;
      has_tax_verified: boolean;
      has_total_paise: boolean;
    }>(`
      SELECT
        (to_regclass('public.app_settings') IS NOT NULL) AS has_app_settings,
        (to_regclass('public.inventory_movements') IS NOT NULL) AS has_inventory_movements,
        EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='products' AND column_name='tax_verified') AS has_tax_verified,
        EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='orders' AND column_name='total_paise') AS has_total_paise;
    `);
    dbReachable = true;
    const row = probe.rows[0];
    hasAppSettings = Boolean(row?.has_app_settings);
    hasInventoryMovements = Boolean(row?.has_inventory_movements);
    hasTaxVerified = Boolean(row?.has_tax_verified);
    hasTotalPaise = Boolean(row?.has_total_paise);
  } catch {
    dbReachable = false;
  }

  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() &&
      (process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim())
  );

  const razorpayConfigured = Boolean(
    (process.env.RAZORPAY_KEY_ID?.trim() || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim()) &&
      process.env.RAZORPAY_KEY_SECRET?.trim()
  );

  const webhookConfigured = Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim());
  const resendConfigured = Boolean(process.env.RESEND_API_KEY?.trim());
  const paymentMethods = getEnabledPaymentMethods();

  const tlsMode = process.env.DATABASE_SSL_CA?.trim()
    ? 'CA verified (DATABASE_SSL_CA)'
    : process.env.DATABASE_SSL_ALLOW_SELF_SIGNED === 'true'
    ? 'Self-signed opt-out (local only)'
    : 'Default strict CA';

  const readinessChecks: SystemReadinessCheck[] = [
    {
      label: 'Supabase API keys',
      status: supabaseConfigured ? 'ok' : 'warn',
      detail: supabaseConfigured ? 'Configured' : 'Missing URL or key',
    },
    {
      label: 'Direct Postgres DB',
      status: dbReachable ? 'ok' : 'warn',
      detail: dbReachable ? `Reachable · ${tlsMode}` : `Unreachable · ${tlsMode}`,
    },
    {
      label: 'Razorpay checkout',
      status: razorpayConfigured ? 'ok' : 'pending',
      detail: razorpayConfigured
        ? webhookConfigured
          ? 'Keys + webhook secret set'
          : 'Keys set · webhook secret missing'
        : 'Not configured yet',
    },
    {
      label: 'Resend email',
      status: resendConfigured ? 'ok' : 'pending',
      detail: resendConfigured ? 'Configured' : 'Not configured yet',
    },
    {
      label: 'Payment methods',
      status: 'ok',
      detail: paymentMethods.join(', ').toUpperCase(),
    },
    {
      label: 'Schema: app_settings',
      status: hasAppSettings ? 'ok' : 'pending',
      detail: hasAppSettings ? 'Applied' : 'Pending 20261230010000',
    },
    {
      label: 'Schema: inventory_movements',
      status: hasInventoryMovements ? 'ok' : 'pending',
      detail: hasInventoryMovements ? 'Applied' : 'Pending 20261230010000',
    },
    {
      label: 'Schema: products.tax_verified',
      status: hasTaxVerified ? 'ok' : 'pending',
      detail: hasTaxVerified ? 'Applied' : 'Pending 20261230020000',
    },
    {
      label: 'Schema: orders.total_paise',
      status: hasTotalPaise ? 'ok' : 'pending',
      detail: hasTotalPaise ? 'Applied' : 'Pending 20261230040000',
    },
  ];

  return (
    <AdminSecurityPanel
      email={user.email || 'Administrator'}
      lastSignInAt={user.last_sign_in_at || null}
      currentAal={currentAal}
      verifiedTotpCount={verifiedTotpCount}
      readinessChecks={readinessChecks}
    />
  );
}
