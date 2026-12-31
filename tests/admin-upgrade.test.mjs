import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseRangeDays,
  computePeriodComparison,
  computeAovPaise,
  buildActionQueue,
} from '../lib/admin-dashboard.ts';
import { formatAuditEntry } from '../lib/audit-format.ts';
import { sanitizeQuickSearchTerm, searchAdminEntities } from '../lib/admin-quick-search.ts';

const ROOT = process.cwd();

describe('Admin 10/10 Upgrade — Pure Modules & Security Guards', () => {
  describe('lib/admin-dashboard.ts', () => {
    it('parseRangeDays accepts 7, 30, 90 and defaults safely to 30', () => {
      assert.equal(parseRangeDays('7'), 7);
      assert.equal(parseRangeDays('30'), 30);
      assert.equal(parseRangeDays('90'), 90);
      assert.equal(parseRangeDays('365'), 30);
      assert.equal(parseRangeDays(null), 30);
      assert.equal(parseRangeDays(undefined), 30);
    });

    it('computePeriodComparison formats positive, negative, and zero deltas cleanly', () => {
      assert.equal(computePeriodComparison(5, 3, 7, 'count').label, '+2 vs prior 7d');
      assert.equal(computePeriodComparison(1, 4, 30, 'count').label, '-3 vs prior 30d');
      assert.equal(computePeriodComparison(0, 0, 30, 'count').label, 'No change vs prior 30d');
      assert.equal(
        computePeriodComparison(250000, 100000, 30, 'currency').label,
        '+₹1,500 vs prior 30d'
      );
      assert.equal(
        computePeriodComparison(50000, 150000, 7, 'currency').label,
        '-₹1,000 vs prior 7d'
      );
    });

    it('computeAovPaise rounds to nearest integer paise and handles zero safely', () => {
      assert.equal(computeAovPaise(0, 0), 0);
      assert.equal(computeAovPaise(10000, 0), 0);
      assert.equal(computeAovPaise(100000, 2), 50000);
      assert.equal(computeAovPaise(100, 3), 33);
      assert.equal(computeAovPaise(200, 3), 67);
    });

    it('buildActionQueue prioritizes urgent -> warning -> info and omits zero items', () => {
      const empty = buildActionQueue({
        cancelledPaidAlerts: 0,
        shortageAlerts: 0,
        pendingApprovalOrders: 0,
        outOfStockCount: 0,
        lowStockCount: 0,
        lowStockThreshold: 10,
        taxUnverifiedCount: 0,
        pendingReviewsCount: 0,
        inactiveProducts: 0,
        pendingMigrations: [],
      });
      assert.equal(empty.length, 0);

      const queue = buildActionQueue({
        cancelledPaidAlerts: 1,
        shortageAlerts: 2,
        pendingApprovalOrders: 3,
        outOfStockCount: 1,
        lowStockCount: 2,
        lowStockThreshold: 10,
        taxUnverifiedCount: 6,
        pendingReviewsCount: 4,
        inactiveProducts: 1,
        pendingMigrations: ['app_settings'],
      });
      assert.equal(queue[0].severity, 'urgent');
      assert.equal(queue[0].id, 'cancelled-paid');
      assert.equal(queue[1].id, 'stock-shortage');
      assert.equal(queue[2].id, 'pending-approval');
      assert.equal(queue[3].severity, 'warning');
      assert.equal(queue[queue.length - 1].severity, 'info');
      assert.equal(queue[queue.length - 1].id, 'pending-migrations');
      assert.equal(queue[0].href, '/admin/audit?action=payment_on_cancelled_order');
    });
  });

  describe('lib/audit-format.ts', () => {
    it('formats *_paise fields as INR and computes before -> after diffs', () => {
      const entry = formatAuditEntry({
        id: '1',
        action: 'app_settings_updated',
        entity_type: 'app_settings',
        entity_id: 'shipping_flat_paise',
        old_value: { shipping_flat_paise: 5000 },
        new_value: { shipping_flat_paise: 7500 },
        created_at: '2026-12-30T10:00:00.000Z',
      });
      assert.equal(entry.title, 'Store settings updated');
      assert.equal(entry.severity, 'warning');
      assert.ok(entry.summary.includes('₹50'));
      assert.ok(entry.summary.includes('₹75'));
      assert.equal(entry.diffs[0].label, 'Flat shipping');
    });

    it('formats stock adjustments in plain English with reason', () => {
      const entry = formatAuditEntry({
        id: '2',
        action: 'inventory_stock_adjusted',
        entity_type: 'products',
        entity_id: 'prod-1',
        old_value: { stock_quantity: 10 },
        new_value: { stock_quantity: 30, delta: 20, reason: 'New batch received' },
        created_at: '2026-12-30T10:00:00.000Z',
      });
      assert.equal(entry.title, 'Inventory stock adjusted');
      assert.equal(entry.summary, 'Stock 10 → 30 (+20) · "New batch received"');
    });

    it('redacts sensitive secrets/tokens before generating diffs or JSON output', () => {
      const entry = formatAuditEntry({
        id: '3',
        action: 'admin_login',
        entity_type: 'auth_session',
        entity_id: 'sess-1',
        old_value: null,
        new_value: {
          email: 'drrias.official@gmail.com',
          access_token: 'super-secret-jwt',
          password: 'my-password',
        },
        created_at: '2026-12-30T10:00:00.000Z',
      });
      const serialized = JSON.stringify(entry);
      assert.ok(!serialized.includes('super-secret-jwt'));
      assert.ok(!serialized.includes('my-password'));
    });
  });

  describe('lib/admin-quick-search.ts', () => {
    it('strips control characters, trims, and caps length at 64 chars', () => {
      assert.equal(sanitizeQuickSearchTerm('  hello\x00world\n  '), 'helloworld');
      assert.equal(sanitizeQuickSearchTerm('a'.repeat(100)).length, 64);
      assert.equal(sanitizeQuickSearchTerm(null), '');
    });

    it('skips DB queries when query is shorter than 2 characters', async () => {
      let called = 0;
      const res = await searchAdminEntities('a', async () => {
        called += 1;
        return { rows: [] };
      });
      assert.equal(called, 0);
      assert.deepEqual(res.items, []);
    });

    it('uses parameterized queries and masks customer phone numbers', async () => {
      const seenParams = [];
      const res = await searchAdminEntities('vita', async (sql, params) => {
        seenParams.push(params);
        if (sql.includes('FROM public.products')) {
          return {
            rows: [
              { id: 'p1', name: 'Vita C Wash', slug: 'vita-c', is_active: true, stock_quantity: 50 },
            ],
          };
        }
        if (sql.includes('FROM auth.users')) {
          return {
            rows: [
              { id: 'u1', email: 'test@example.com', full_name: 'Test Buyer', phone: '9876543210' },
            ],
          };
        }
        return { rows: [] };
      });

      assert.equal(seenParams.length, 4);
      for (const p of seenParams) {
        assert.deepEqual(p, ['%vita%']);
      }
      const customerItem = res.items.find((i) => i.group === 'customers');
      assert.ok(customerItem);
      assert.ok(!customerItem.subtitle.includes('9876543210'));
    });
  });

  describe('Static Auth & Next.js 16 Guard Coverage', () => {
    const dynamicAdminPages = [
      'app/admin/page.tsx',
      'app/admin/(dashboard)/analytics/page.tsx',
      'app/admin/(dashboard)/orders/page.tsx',
      'app/admin/(dashboard)/security/page.tsx',
      'app/admin/(dashboard)/audit/page.tsx',
      'app/admin/(dashboard)/inventory/page.tsx',
      'app/admin/(dashboard)/customers/page.tsx',
    ];

    for (const rel of dynamicAdminPages) {
      it(`${rel} exports instant = false and calls requireAdmin()`, () => {
        const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        assert.match(src, /export const instant = false;/);
        assert.match(src, /await requireAdmin\(\)/);
      });
    }

    it('app/api/admin/search/route.ts calls requireAdminApi()', () => {
      const src = fs.readFileSync(path.join(ROOT, 'app/api/admin/search/route.ts'), 'utf8');
      assert.match(src, /await requireAdminApi\(request\)/);
    });

    it('AdminSecurityPanel never renders process.env secrets directly', () => {
      const src = fs.readFileSync(
        path.join(ROOT, 'components/admin/AdminSecurityPanel.tsx'),
        'utf8'
      );
      assert.doesNotMatch(src, /process\.env/);
    });
  });
});
