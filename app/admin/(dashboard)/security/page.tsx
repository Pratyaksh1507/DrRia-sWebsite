import React from 'react';
import { requireAdmin } from '@/lib/admin-auth';
import { createClient } from '@/lib/supabase/server';
import AdminSecurityPanel from '@/components/admin/AdminSecurityPanel';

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

  return (
    <AdminSecurityPanel
      email={user.email || 'Administrator'}
      lastSignInAt={user.last_sign_in_at || null}
      currentAal={currentAal}
      verifiedTotpCount={verifiedTotpCount}
    />
  );
}
