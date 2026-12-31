import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  stockAdjustmentSchema,
  computeNextStock,
  createCouponSchema,
  updateCouponSchema,
  validateCouponDatesAndValue,
  appSettingsUpdateSchema,
  maskPhoneNumber,
  maskSensitiveAuditValue,
  PUBLIC_SAFE_SETTING_KEYS,
} from '../lib/admin-part-a.ts';
import { evaluateAdminSession } from '../lib/admin-evaluator.ts';

const ROOT = process.cwd();

describe('Admin Part A — Access Control & Guard Coverage', () => {
  test('non-admin gets 404/403 and AAL1 admin is denied access', () => {
    const nonAdmin = evaluateAdminSession({
      user: { id: '00000000-0000-4000-8000-000000000002', email: 'customer@example.com' },
      isAdminUser: false,
      currentAal: 'aal2',
      nextAal: 'aal2',
      lastActivityTimestamp: Date.now(),
    });
    assert.equal(nonAdmin.authorized, false);
    assert.equal(nonAdmin.status, 404);
    assert.equal(nonAdmin.reason, 'forbidden_non_admin');

    const aal1Admin = evaluateAdminSession({
      user: { id: '00000000-0000-4000-8000-000000000001', email: 'admin@example.com' },
      isAdminUser: true,
      currentAal: 'aal1',
      nextAal: 'aal2',
      lastActivityTimestamp: Date.now(),
    });
    assert.equal(aal1Admin.authorized, false);
    assert.equal(aal1Admin.status, 403);
    assert.equal(aal1Admin.redirectUrl, '/admin/mfa/challenge');

    const aal1Unenrolled = evaluateAdminSession({
      user: { id: '00000000-0000-4000-8000-000000000001', email: 'admin@example.com' },
      isAdminUser: true,
      currentAal: 'aal1',
      nextAal: 'aal1',
      lastActivityTimestamp: Date.now(),
    });
    assert.equal(aal1Unenrolled.authorized, false);
    assert.equal(aal1Unenrolled.status, 403);
    assert.equal(aal1Unenrolled.redirectUrl, '/admin/mfa/enroll');
  });

  test('every new Part A admin page calls requireAdmin()', () => {
    const pages = [
      'app/admin/page.tsx',
      'app/admin/(dashboard)/inventory/page.tsx',
      'app/admin/(dashboard)/coupons/page.tsx',
      'app/admin/(dashboard)/customers/page.tsx',
      'app/admin/(dashboard)/settings/page.tsx',
      'app/admin/(dashboard)/audit/page.tsx',
      'app/admin/(dashboard)/security/page.tsx',
    ];
    for (const rel of pages) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.match(src, /await\s+requireAdmin\(\)/, `${rel} must call await requireAdmin()`);
    }
  });

  test('every Part A admin API route calls requireAdminApi() and mutators log audit + recent auth', () => {
    const allRoutes = [
      'app/api/admin/inventory/route.ts',
      'app/api/admin/coupons/route.ts',
      'app/api/admin/coupons/[id]/route.ts',
      'app/api/admin/customers/route.ts',
      'app/api/admin/settings/route.ts',
      'app/api/admin/audit/route.ts',
      'app/api/admin/security/revoke-all/route.ts',
    ];
    for (const rel of allRoutes) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.match(src, /await\s+requireAdminApi\(/, `${rel} must call requireAdminApi()`);
    }

    const mutatingRoutes = [
      'app/api/admin/inventory/route.ts',
      'app/api/admin/coupons/route.ts',
      'app/api/admin/coupons/[id]/route.ts',
      'app/api/admin/settings/route.ts',
      'app/api/admin/security/revoke-all/route.ts',
    ];
    for (const rel of mutatingRoutes) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.match(src, /logAdminAudit\(/, `${rel} must record an audit entry`);
      assert.match(src, /requireRecentAuth\(/, `${rel} must enforce recent MFA`);
    }

    const settingsRoute = fs.readFileSync(
      path.join(ROOT, 'app/api/admin/settings/route.ts'),
      'utf8'
    );
    assert.match(
      settingsRoute,
      /requireRecentAuth\(15/,
      'settings PATCH must enforce requireRecentAuth(15)'
    );
    assert.match(
      settingsRoute,
      /revalidateTag\(APP_SETTINGS_CACHE_TAG,\s*'max'\)/,
      'settings PATCH must invalidate the app-settings cache tag with Next.js 16 profile arg'
    );
  });
});

describe('Admin Part A — Inventory Validation', () => {
  test('stock cannot go negative', () => {
    assert.deepEqual(computeNextStock(10, 5), { valid: true, nextStock: 15 });
    assert.deepEqual(computeNextStock(10, -10), { valid: true, nextStock: 0 });
    const neg = computeNextStock(4, -5);
    assert.equal(neg.valid, false);
  });

  test('stockAdjustmentSchema rejects delta 0, missing reason, non-integers, and unknown keys', () => {
    const validId = '550e8400-e29b-41d4-a716-446655440000';
    assert.equal(
      stockAdjustmentSchema.safeParse({
        product_id: validId,
        delta: -2,
        reason: 'Damaged caps during packing',
      }).success,
      true
    );
    assert.equal(
      stockAdjustmentSchema.safeParse({
        product_id: validId,
        delta: 0,
        reason: 'No change',
      }).success,
      false
    );
    assert.equal(
      stockAdjustmentSchema.safeParse({
        product_id: validId,
        delta: 5,
        reason: 'hi',
      }).success,
      false
    );
    assert.equal(
      stockAdjustmentSchema.safeParse({
        product_id: validId,
        delta: 1.5,
        reason: 'Fractional unit',
      }).success,
      false
    );
    assert.equal(
      stockAdjustmentSchema.safeParse({
        product_id: validId,
        delta: 5,
        reason: 'Restock batch',
        extra: true,
      }).success,
      false
    );
  });
});

describe('Admin Part A — Coupon Validation', () => {
  test('normalizes lowercase code to uppercase and validates percent 1-90 and flat > 0', () => {
    const okPct = createCouponSchema.safeParse({
      code: 'glow15',
      discount_type: 'percentage',
      discount_value: 15,
      starts_at: '2026-12-30T10:00:00.000Z',
      expires_at: '2027-01-30T10:00:00.000Z',
    });
    assert.equal(okPct.success, true);
    if (okPct.success) {
      assert.equal(okPct.data.code, 'GLOW15');
    }

    assert.equal(
      createCouponSchema.safeParse({
        code: 'TOO_HIGH',
        discount_type: 'percentage',
        discount_value: 95,
        starts_at: '2026-12-30T10:00:00.000Z',
      }).success,
      false
    );

    assert.equal(
      createCouponSchema.safeParse({
        code: 'ZERO_PCT',
        discount_type: 'percentage',
        discount_value: 0,
        starts_at: '2026-12-30T10:00:00.000Z',
      }).success,
      false
    );

    assert.equal(
      createCouponSchema.safeParse({
        code: 'FLAT200',
        discount_type: 'flat',
        discount_value: 200,
        starts_at: '2026-12-30T10:00:00.000Z',
      }).success,
      true
    );

    assert.equal(
      createCouponSchema.safeParse({
        code: 'BAD FLAT',
        discount_type: 'flat',
        discount_value: 100,
        starts_at: '2026-12-30T10:00:00.000Z',
      }).success,
      false
    );
  });

  test('rejects expiry before or equal to start date', () => {
    assert.equal(
      createCouponSchema.safeParse({
        code: 'BACKWARD',
        discount_type: 'flat',
        discount_value: 100,
        starts_at: '2027-01-10T10:00:00.000Z',
        expires_at: '2027-01-05T10:00:00.000Z',
      }).success,
      false
    );

    assert.equal(
      validateCouponDatesAndValue({
        discount_type: 'percentage',
        discount_value: 20,
        starts_at: '2027-01-10T10:00:00.000Z',
        expires_at: '2027-01-10T10:00:00.000Z',
      }).valid,
      false
    );

    assert.equal(updateCouponSchema.safeParse({ is_active: false }).success, true);
    assert.equal(updateCouponSchema.safeParse({ unexpected: 1 }).success, false);
  });
});

describe('Admin Part A — Settings & Privacy Masking', () => {
  test('appSettingsUpdateSchema enforces strict keys and valid ranges', () => {
    assert.equal(
      appSettingsUpdateSchema.safeParse({
        shipping_flat_paise: 9900,
        free_shipping_threshold_paise: 149900,
        support_whatsapp: '+91-9469088317',
        support_email: 'drrias.official@gmail.com',
        low_stock_threshold: 8,
      }).success,
      true
    );

    assert.equal(appSettingsUpdateSchema.safeParse({ shipping_flat_paise: -1 }).success, false);
    assert.equal(appSettingsUpdateSchema.safeParse({ support_email: 'not-an-email' }).success, false);
    assert.equal(appSettingsUpdateSchema.safeParse({ secret_key: 'leak' }).success, false);
    assert.equal(PUBLIC_SAFE_SETTING_KEYS.includes('low_stock_threshold'), false);
  });

  test('maskPhoneNumber hides middle digits and maskSensitiveAuditValue redacts secrets', () => {
    const masked = maskPhoneNumber('+919876543210');
    assert.match(masked, /\*{4,}/);
    assert.ok(!masked.includes('9876543210'));
    assert.ok(masked.endsWith('3210'));
    assert.equal(maskPhoneNumber(null), '—');

    const redacted = maskSensitiveAuditValue({
      name: 'Serum',
      password: 'plain',
      nested: { access_token: 'tok', api_key: 'k', price: 999 },
    });
    assert.deepEqual(redacted, {
      name: 'Serum',
      password: '[REDACTED]',
      nested: { access_token: '[REDACTED]', api_key: '[REDACTED]', price: 999 },
    });
  });
});

describe('Admin Part A — Live DB Tests (TEST_DATABASE_URL only)', () => {
  test(
    'app_settings and inventory_movements exist with RLS enabled',
    { skip: !process.env.TEST_DATABASE_URL },
    async () => {
      const { Pool } = await import('pg');
      const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
      try {
        const res = await pool.query(
          `SELECT tablename, rowsecurity FROM pg_tables
           WHERE schemaname = 'public' AND tablename IN ('app_settings', 'inventory_movements');`
        );
        assert.equal(res.rows.length, 2);
        for (const row of res.rows) {
          assert.equal(row.rowsecurity, true);
        }
      } finally {
        await pool.end();
      }
    }
  );
});
