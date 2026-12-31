'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export interface SystemReadinessCheck {
  label: string;
  status: 'ok' | 'warn' | 'pending';
  detail: string;
}

interface AdminSecurityPanelProps {
  email: string;
  lastSignInAt: string | null;
  currentAal: string;
  verifiedTotpCount: number;
  readinessChecks?: SystemReadinessCheck[];
}

export default function AdminSecurityPanel({
  email,
  lastSignInAt,
  currentAal,
  verifiedTotpCount,
  readinessChecks = [],
}: AdminSecurityPanelProps) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    message: string;
    mfaRequired?: boolean;
  } | null>(null);

  const mfaEnrolled = verifiedTotpCount > 0;
  const mfaVerified = currentAal === 'aal2';

  const handleRevokeAll = async () => {
    setIsRevoking(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/security/revoke-all', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: data.error || 'Unable to revoke active sessions.',
          mfaRequired: data.code === 'mfa_challenge_required',
        });
        setConfirmOpen(false);
        return;
      }

      setConfirmOpen(false);
      router.push(data.redirect || '/admin/login?message=sessions_revoked');
      router.refresh();
    } catch {
      setNotice({ type: 'error', message: 'Network error while revoking sessions.' });
      setConfirmOpen(false);
    } finally {
      setIsRevoking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E8E0D5] pb-3">
        <h1 className="text-2xl font-serif font-bold text-[#5C3D1E]">Security</h1>
        <p className="text-sm text-[#5C3D1E]/70 mt-1">
          Review MFA status, last administrator sign-in, session revocation, and emergency recovery
          steps.
        </p>
      </div>

      {notice && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            notice.type === 'success'
              ? 'bg-[#3A7D44]/10 border-[#3A7D44]/30 text-[#285730]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{notice.message}</span>
          {notice.mfaRequired && (
            <Link
              href="/admin/mfa/challenge"
              className="font-semibold underline text-[#5C3D1E] shrink-0"
            >
              Re-verify MFA
            </Link>
          )}
        </div>
      )}

      {/* Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
            MFA Enrolled
          </p>
          <p className="text-lg font-serif font-bold mt-1 text-[#5C3D1E]">
            {mfaEnrolled ? 'Enrolled' : 'Not enrolled'}
          </p>
          <p className="text-xs text-[#6B6B6B] mt-1">
            {verifiedTotpCount} verified authenticator factor(s)
          </p>
        </div>

        <div className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
            Session Verification
          </p>
          <p
            className={`text-lg font-serif font-bold mt-1 ${
              mfaVerified ? 'text-[#285730]' : 'text-amber-800'
            }`}
          >
            {mfaVerified ? 'Verified (AAL2)' : `Limited (${currentAal.toUpperCase()})`}
          </p>
          <p className="text-xs text-[#6B6B6B] mt-1 truncate">{email}</p>
        </div>

        <div className="bg-white border border-[#E8E0D5] rounded-xl p-5 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6B6B]">
            Last Admin Sign-in
          </p>
          <p className="text-sm font-semibold text-[#5C3D1E] mt-2 tabular-nums">
            {lastSignInAt ? new Date(lastSignInAt).toLocaleString('en-IN') : 'Unknown'}
          </p>
          <p className="text-xs text-[#6B6B6B] mt-1">30-minute inactivity timeout active</p>
        </div>
      </div>

      {/* System Readiness Strip (zero secret values exposed) */}
      {readinessChecks.length > 0 && (
        <section className="bg-white border border-[#E8E0D5] rounded-xl p-5 sm:p-6 shadow-xs space-y-4">
          <div className="border-b border-[#E8E0D5] pb-2">
            <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">System Readiness</h2>
            <p className="text-xs text-[#6B6B6B] mt-0.5">
              Read-only environment and schema verification. No secret values are ever read or rendered here.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {readinessChecks.map((check) => {
              const badgeClass =
                check.status === 'ok'
                  ? 'bg-[#3A7D44]/10 text-[#285730] border-[#3A7D44]/25'
                  : check.status === 'warn'
                  ? 'bg-red-50 text-red-800 border-red-200'
                  : 'bg-amber-50 text-amber-900 border-amber-200';
              const badgeText =
                check.status === 'ok' ? 'Ready' : check.status === 'warn' ? 'Attention' : 'Pending';
              return (
                <div
                  key={check.label}
                  className="p-3.5 rounded-xl bg-[#FDFBF7] border border-[#E8E0D5] flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1A1A1A]">{check.label}</span>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${badgeClass}`}
                    >
                      {badgeText}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#6B6B6B]">{check.detail}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Sign out everywhere */}
      <section className="bg-white border border-[#E8E0D5] rounded-xl p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">Active Sessions</h2>
          <p className="text-xs text-[#6B6B6B] max-w-xl">
            Immediately revoke all administrator sessions across phones, tablets, and laptops. You
            will need to sign in again with your password and 6-digit authenticator code. Requires
            MFA verification within the last 10 minutes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          className="px-4 py-2.5 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800 transition-colors shrink-0 self-start sm:self-auto"
        >
          Sign out everywhere
        </button>
      </section>

      {/* Recovery Steps (matching docs/ADMIN-RECOVERY.md) */}
      <section className="bg-[#FAF4EA] border border-[#E8E0D5] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="border-b border-[#E8E0D5] pb-2">
          <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">
            Account Recovery Steps
          </h2>
          <p className="text-xs text-[#6B6B6B] mt-0.5">
            From <code className="font-mono">docs/ADMIN-RECOVERY.md</code>. Keep these steps saved
            outside your browser.
          </p>
        </div>

        <div className="space-y-2 text-xs text-[#1A1A1A]">
          <h3 className="font-semibold text-[#5C3D1E]">1. Password Reset</h3>
          <ol className="list-decimal list-inside space-y-1 text-[#5C3D1E]/90">
            <li>Sign in to the Supabase Project Dashboard.</li>
            <li>
              Open <strong>Authentication &rarr; Users</strong> and locate{' '}
              <code className="font-mono">drrias.official@gmail.com</code>.
            </li>
            <li>
              Click the three-dot menu (<strong>...</strong>) &rarr; <strong>Edit user</strong>,
              enter a new secure password, and click <strong>Save</strong>.
            </li>
            <li>
              Do <strong>not</strong> delete or re-create the user — editing preserves the account
              UUID and single-admin record in <code className="font-mono">public.admin_users</code>.
            </li>
          </ol>
        </div>

        <div className="space-y-2 text-xs text-[#1A1A1A]">
          <h3 className="font-semibold text-[#5C3D1E]">2. Lost Authenticator Device (MFA Reset)</h3>
          <ol className="list-decimal list-inside space-y-1 text-[#5C3D1E]/90">
            <li>Sign in to the Supabase Project Dashboard as the project owner.</li>
            <li>
              Open <strong>Authentication &rarr; Users</strong> and select{' '}
              <code className="font-mono">drrias.official@gmail.com</code>.
            </li>
            <li>
              Scroll to <strong>Multi-Factor Authentication (MFA)</strong> and click{' '}
              <strong>Remove Factor</strong> on the old TOTP entry.
            </li>
            <li>
              Visit <code className="font-mono">/admin/login</code>, enter your email and password,
              and you will automatically be redirected to{' '}
              <code className="font-mono">/admin/mfa/enroll</code> to scan a fresh QR code.
            </li>
          </ol>
        </div>

        <div className="space-y-2 text-xs text-[#1A1A1A]">
          <h3 className="font-semibold text-[#5C3D1E]">3. Recommended Best Practices</h3>
          <ul className="list-disc list-inside space-y-1 text-[#5C3D1E]/90">
            <li>Scan the MFA QR code on both a primary phone and a trusted backup device.</li>
            <li>
              Store the setup secret key inside an encrypted password manager (1Password, Bitwarden,
              or Apple Keychain).
            </li>
          </ul>
        </div>
      </section>

      {/* Confirm Sign Out Everywhere Modal */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FBF6EE] border border-[#E8E0D5] rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">
              Sign out from every device?
            </h2>
            <p className="text-xs text-[#6B6B6B]">
              All active admin sessions and refresh tokens will be revoked immediately, including
              this browser window.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#E8E0D5] bg-white text-xs font-semibold text-[#5C3D1E]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isRevoking}
                onClick={handleRevokeAll}
                className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800 disabled:opacity-60"
              >
                {isRevoking ? 'Revoking...' : 'Confirm Sign Out Everywhere'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
