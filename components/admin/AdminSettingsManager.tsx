'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { AppSettingsMap } from '@/lib/admin-part-a';

interface AdminSettingsManagerProps {
  initialSettings: AppSettingsMap;
  tableAvailable: boolean;
}

function formatRupeesFromPaise(paiseValue: string): string {
  const n = Number(paiseValue);
  if (!Number.isFinite(n) || n < 0) return '₹0.00';
  return `₹${(n / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function AdminSettingsManager({
  initialSettings,
  tableAvailable: initialTableAvailable,
}: AdminSettingsManagerProps) {
  const [form, setForm] = useState({
    shipping_flat_paise: String(initialSettings.shipping_flat_paise),
    free_shipping_threshold_paise: String(initialSettings.free_shipping_threshold_paise),
    support_whatsapp: initialSettings.support_whatsapp,
    support_email: initialSettings.support_email,
    low_stock_threshold: String(initialSettings.low_stock_threshold),
  });
  const [tableAvailable, setTableAvailable] = useState(initialTableAvailable);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    message: string;
    mfaRequired?: boolean;
  } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setNotice(null);

    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shipping_flat_paise: Number(form.shipping_flat_paise),
          free_shipping_threshold_paise: Number(form.free_shipping_threshold_paise),
          support_whatsapp: form.support_whatsapp.trim(),
          support_email: form.support_email.trim(),
          low_stock_threshold: Number(form.low_stock_threshold),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: 'error',
          message: data.error || 'Unable to save settings.',
          mfaRequired: data.code === 'mfa_challenge_required',
        });
        return;
      }

      if (data.settings) {
        setForm({
          shipping_flat_paise: String(data.settings.shipping_flat_paise),
          free_shipping_threshold_paise: String(data.settings.free_shipping_threshold_paise),
          support_whatsapp: data.settings.support_whatsapp,
          support_email: data.settings.support_email,
          low_stock_threshold: String(data.settings.low_stock_threshold),
        });
      }
      setTableAvailable(true);
      setNotice({
        type: 'success',
        message: 'Store settings saved. Changes are logged in the audit trail and public cache is refreshed.',
      });
    } catch {
      setNotice({ type: 'error', message: 'Network error while saving settings.' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E8E0D5] pb-3">
        <h1 className="text-2xl font-serif font-bold text-[#5C3D1E]">Settings</h1>
        <p className="text-sm text-[#5C3D1E]/70 mt-1">
          Configure shipping rules, support contacts, and low-stock alert thresholds. Saving
          changes requires MFA verification within the last 15 minutes.
        </p>
      </div>

      {!tableAvailable && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          Showing default values because the <code className="font-mono">app_settings</code> table
          is not available yet. Run migration{' '}
          <code className="font-mono">20261230010000_admin_part_a_schema.sql</code> to persist
          changes.
        </div>
      )}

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

      <form
        onSubmit={handleSave}
        className="bg-white border border-[#E8E0D5] rounded-xl p-5 sm:p-6 shadow-xs space-y-6"
      >
        {/* Shipping */}
        <section className="space-y-4">
          <div className="border-b border-[#E8E0D5]/80 pb-2">
            <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">Shipping Rules</h2>
            <p className="text-xs text-[#6B6B6B]">
              Amounts are stored in paise (100 paise = ₹1). Storefront reads these values safely
              via cache.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="shipping_flat_paise"
                className="block text-xs font-semibold text-[#5C3D1E] mb-1"
              >
                Flat Shipping Fee (paise)
              </label>
              <input
                id="shipping_flat_paise"
                type="number"
                min={0}
                max={500000}
                step={1}
                required
                value={form.shipping_flat_paise}
                onChange={(e) => setForm({ ...form, shipping_flat_paise: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm text-[#1A1A1A] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
              />
              <p className="text-[11px] text-[#6B6B6B] mt-1 tabular-nums">
                Preview: {formatRupeesFromPaise(form.shipping_flat_paise)} (0 = free shipping)
              </p>
            </div>

            <div>
              <label
                htmlFor="free_shipping_threshold_paise"
                className="block text-xs font-semibold text-[#5C3D1E] mb-1"
              >
                Free Shipping Threshold (paise)
              </label>
              <input
                id="free_shipping_threshold_paise"
                type="number"
                min={0}
                max={10000000}
                step={1}
                required
                value={form.free_shipping_threshold_paise}
                onChange={(e) =>
                  setForm({ ...form, free_shipping_threshold_paise: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm text-[#1A1A1A] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
              />
              <p className="text-[11px] text-[#6B6B6B] mt-1 tabular-nums">
                Preview: {formatRupeesFromPaise(form.free_shipping_threshold_paise)}
              </p>
            </div>
          </div>
        </section>

        {/* Support Contacts */}
        <section className="space-y-4">
          <div className="border-b border-[#E8E0D5]/80 pb-2">
            <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">Customer Support</h2>
            <p className="text-xs text-[#6B6B6B]">
              Public-safe contact details shown to customers on the storefront.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="support_whatsapp"
                className="block text-xs font-semibold text-[#5C3D1E] mb-1"
              >
                Support WhatsApp Number
              </label>
              <input
                id="support_whatsapp"
                type="text"
                required
                value={form.support_whatsapp}
                onChange={(e) => setForm({ ...form, support_whatsapp: e.target.value })}
                placeholder="+91-9469088317"
                className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm text-[#1A1A1A] focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
              />
            </div>

            <div>
              <label
                htmlFor="support_email"
                className="block text-xs font-semibold text-[#5C3D1E] mb-1"
              >
                Support Email
              </label>
              <input
                id="support_email"
                type="email"
                required
                value={form.support_email}
                onChange={(e) => setForm({ ...form, support_email: e.target.value })}
                placeholder="drrias.official@gmail.com"
                className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm text-[#1A1A1A] focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
              />
            </div>
          </div>
        </section>

        {/* Internal Thresholds */}
        <section className="space-y-4">
          <div className="border-b border-[#E8E0D5]/80 pb-2">
            <h2 className="font-serif text-lg font-bold text-[#5C3D1E]">Inventory Alerts</h2>
            <p className="text-xs text-[#6B6B6B]">
              Internal admin threshold only — never exposed to storefront pages.
            </p>
          </div>

          <div className="max-w-xs">
            <label
              htmlFor="low_stock_threshold"
              className="block text-xs font-semibold text-[#5C3D1E] mb-1"
            >
              Low-Stock Threshold (units)
            </label>
            <input
              id="low_stock_threshold"
              type="number"
              min={0}
              max={10000}
              step={1}
              required
              value={form.low_stock_threshold}
              onChange={(e) => setForm({ ...form, low_stock_threshold: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-[#D4C5B3] bg-white text-sm text-[#1A1A1A] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#C9952A]"
            />
            <p className="text-[11px] text-[#6B6B6B] mt-1">
              Products at or below this count are flagged on the Dashboard and Inventory screens.
            </p>
          </div>
        </section>

        <div className="pt-3 border-t border-[#E8E0D5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[11px] text-[#6B6B6B]">
            Old and new values are recorded in the Audit log on every save.
          </p>
          <button
            type="submit"
            disabled={isSaving}
            className="px-5 py-2.5 rounded-lg bg-[#5C3D1E] text-[#FBF6EE] text-xs font-semibold hover:bg-[#3E2914] disabled:opacity-60 transition-colors"
          >
            {isSaving ? 'Saving Settings...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
