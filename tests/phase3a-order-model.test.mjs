import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  rupeesToPaise,
  paiseToWholeRupees,
  roundHalfUpNonNegative,
  multiplyUnitPaise,
  computeShippingPaise,
  formatPaiseINR,
} from '../lib/money.ts';
import {
  getEnabledPaymentMethods,
  isPaymentMethodEnabled,
} from '../lib/payment-methods.ts';
import {
  deriveLegacyStatus,
  resolveAdminOrderTransition,
  executeAtomicPaidTransition,
  describeOrderStatusesForCustomer,
} from '../lib/order-status.ts';
import { createOrder } from '../lib/order-intake.ts';
import { verifyPaymentCapturedAndAmount } from '../lib/payment-verify.ts';

const ROOT = process.cwd();

function makeAddress(state = 'Jammu and Kashmir') {
  return {
    name: 'Ananya',
    phone: '9876543210',
    line1: '123 Main Street',
    line2: '',
    city: 'Jammu',
    state,
    pincode: '180004',
  };
}

describe('Phase 3A — Money Helpers & Rounding Rule Table', () => {
  test('half-up rounding and rupee/paise conversions avoid float artifacts', () => {
    const table = [
      { inRupees: 0, paise: 0 },
      { inRupees: 1, paise: 100 },
      { inRupees: 1.005, paise: 101 },
      { inRupees: 19.99, paise: 1999 },
      { inRupees: 444, paise: 44400 },
      { inRupees: 411.555, paise: 41156 },
    ];
    for (const row of table) {
      assert.equal(rupeesToPaise(row.inRupees), row.paise);
    }

    assert.equal(roundHalfUpNonNegative(10.4), 10);
    assert.equal(roundHalfUpNonNegative(10.5), 11);
    assert.equal(paiseToWholeRupees(1050), 11);
    assert.equal(paiseToWholeRupees(1049), 10);
    assert.equal(multiplyUnitPaise(44400, 3), 133200);
    assert.equal(formatPaiseINR(44400), '₹444');
    assert.equal(formatPaiseINR(44450), '₹444.50');
    assert.equal(formatPaiseINR(100000, { alwaysShowDecimals: true }), '₹1,000.00');
    assert.throws(() => rupeesToPaise(-1));
  });

  test('shipping rule table matches app_settings logic', () => {
    const cases = [
      { subtotal: 50000, flat: 0, threshold: 0, expected: 0 },
      { subtotal: 50000, flat: 0, threshold: 100000, expected: 0 },
      { subtotal: 50000, flat: 9900, threshold: 0, expected: 9900 },
      { subtotal: 99999, flat: 9900, threshold: 100000, expected: 9900 },
      { subtotal: 100000, flat: 9900, threshold: 100000, expected: 0 },
      { subtotal: 150000, flat: 9900, threshold: 100000, expected: 0 },
    ];
    for (const c of cases) {
      assert.equal(
        computeShippingPaise(c.subtotal, {
          shipping_flat_paise: c.flat,
          free_shipping_threshold_paise: c.threshold,
        }),
        c.expected
      );
    }
  });
});

describe('Phase 3A — Payment Methods Gate', () => {
  test('defaults to online only and enables COD only when configured', () => {
    assert.deepEqual(getEnabledPaymentMethods(undefined), ['online']);
    assert.equal(isPaymentMethodEnabled('cod', undefined), false);
    assert.equal(isPaymentMethodEnabled('online', undefined), true);
    assert.equal(isPaymentMethodEnabled('cod', 'online, cod'), true);
    assert.deepEqual(getEnabledPaymentMethods('invalid'), ['online']);
  });
});

describe('Phase 3A — Order Creation Invariants', () => {
  test('lib/order-intake.ts has no rzp_test_placeholder and no calculateGstBreakdown call', () => {
    const src = fs.readFileSync(path.join(ROOT, 'lib/order-intake.ts'), 'utf8');
    assert.equal(src.includes('rzp_test_placeholder'), false);
    assert.equal(src.includes('calculateGstBreakdown'), false);
  });

  test('refuses COD when codEnabled is false, refuses inactive product, and returns 503 without keys outside dev mock', async () => {
    const inserted = [];
    const baseDeps = {
      isProduction: false,
      allowDevMockGateway: false,
      codEnabled: false,
      shippingSettings: { shipping_flat_paise: 9900, free_shipping_threshold_paise: 100000 },
      catalogue: {
        async getProductBySlug(slug) {
          if (slug === 'inactive-oil') {
            return { slug, name: 'Draft Oil', price: 411, isActive: false, inStock: false, stockQuantity: 10 };
          }
          return { id: 'p-1', slug, name: 'Face Wash', price: 444, mrp: 499, hsnCode: '3304', isActive: true, inStock: true, stockQuantity: 5 };
        },
      },
      orders: {
        async findByIdempotencyKey() { return null; },
        async insertOrder(r) { inserted.push(r); return { error: null }; },
        async insertOrderItems() { return { error: null }; },
      },
      payments: {
        async createGatewayOrder() { return { ok: true, id: 'order_rzp_1' }; },
      },
      stock: { async decrementStock() {} },
      mailer: { async sendOrderConfirmation() {} },
    };

    const codRes = await createOrder(
      { userId: 'u1', items: [{ slug: 'vita-c', quantity: 1 }], address: makeAddress(), paymentMethod: 'cod' },
      baseDeps
    );
    assert.equal(codRes.ok, false);
    assert.equal(codRes.status, 400);
    assert.equal(inserted.length, 0);

    const noKeyRes = await createOrder(
      { userId: 'u1', items: [{ slug: 'vita-c', quantity: 1 }], address: makeAddress(), paymentMethod: 'online' },
      baseDeps
    );
    assert.equal(noKeyRes.ok, false);
    assert.equal(noKeyRes.status, 503);
    assert.equal(inserted.length, 0);

    const inactiveRes = await createOrder(
      { userId: 'u1', items: [{ slug: 'inactive-oil', quantity: 1 }], address: makeAddress(), paymentMethod: 'online' },
      { ...baseDeps, razorpayKeyId: 'rzp_live_x', razorpayKeySecret: 'sec_x' }
    );
    assert.equal(inactiveRes.ok, false);
    assert.equal(inactiveRes.status, 400);
    assert.equal(inserted.length, 0);
  });

  test('price change in admin applies to new orders and never alters old order snapshots', async () => {
    let livePrice = 444;
    const savedOrders = [];
    const savedItems = [];
    const deps = {
      isProduction: true,
      razorpayKeyId: 'rzp_live_x',
      razorpayKeySecret: 'sec_x',
      shippingSettings: { shipping_flat_paise: 9900, free_shipping_threshold_paise: 100000 },
      catalogue: {
        async getProductBySlug() {
          return { id: 'p-1', slug: 'vita-c', name: 'Face Wash', price: livePrice, mrp: livePrice, hsnCode: '3304', isActive: true, inStock: true, stockQuantity: 20 };
        },
      },
      orders: {
        async findByIdempotencyKey() { return null; },
        async insertOrder(r) { savedOrders.push(structuredClone(r)); return { error: null }; },
        async insertOrderItems(rs) { savedItems.push(structuredClone(rs)); return { error: null }; },
      },
      payments: { async createGatewayOrder() { return { ok: true, id: `order_rzp_${livePrice}` }; } },
      stock: { async decrementStock() {} },
      mailer: { async sendOrderConfirmation() {} },
    };

    const first = await createOrder(
      { userId: 'u1', items: [{ slug: 'vita-c', quantity: 1 }], address: makeAddress(), paymentMethod: 'online' },
      deps
    );
    assert.equal(first.ok, true);
    livePrice = 600;
    const second = await createOrder(
      { userId: 'u1', items: [{ slug: 'vita-c', quantity: 1 }], address: makeAddress(), paymentMethod: 'online' },
      deps
    );
    assert.equal(second.ok, true);

    assert.equal(savedOrders[0].subtotal_paise, 44400);
    assert.equal(savedOrders[0].shipping_paise, 9900);
    assert.equal(savedOrders[0].total_paise, 54300);
    assert.equal(savedItems[0][0].unit_price_paise, 44400);

    assert.equal(savedOrders[1].subtotal_paise, 60000);
    assert.equal(savedOrders[1].shipping_paise, 9900);
    assert.equal(savedOrders[1].total_paise, 69900);
    assert.equal(savedItems[1][0].unit_price_paise, 60000);
  });

  test('verifyPaymentCapturedAndAmount compares directly against orderTotalPaise', () => {
    assert.equal(
      verifyPaymentCapturedAndAmount({
        payment: { status: 'captured', amount: 54350, currency: 'INR' },
        orderTotalPaise: 54350,
      }).valid,
      true
    );
    assert.equal(
      verifyPaymentCapturedAndAmount({
        payment: { status: 'captured', amount: 54349, currency: 'INR' },
        orderTotalPaise: 54350,
      }).valid,
      false
    );
  });
});

describe('Phase 3A — Order State Machine & Concurrency', () => {
  test('transitions keep legacy status and 3 axes in sync and block illegal reversions', () => {
    const pending = {
      status: 'pending',
      payment_status: 'pending',
      approval_status: 'pending',
      fulfilment_status: 'not_started',
    };
    assert.equal(resolveAdminOrderTransition(pending, { status: 'shipped' }).ok, false);
    assert.equal(resolveAdminOrderTransition(pending, { approval_status: 'approved' }).ok, false);

    const paid = {
      status: 'paid',
      payment_status: 'paid',
      approval_status: 'pending',
      fulfilment_status: 'not_started',
    };
    const proc = resolveAdminOrderTransition(paid, { status: 'processing' });
    assert.equal(proc.ok, true);
    if (proc.ok) {
      assert.equal(proc.next.payment_status, 'paid');
      assert.equal(proc.next.approval_status, 'approved');
      assert.equal(proc.next.fulfilment_status, 'processing');
      assert.equal(proc.next.status, deriveLegacyStatus(proc.next));
    }

    const shipped = {
      status: 'shipped',
      payment_status: 'paid',
      approval_status: 'approved',
      fulfilment_status: 'shipped',
    };
    assert.equal(resolveAdminOrderTransition(shipped, { status: 'pending' }).ok, false);
    assert.equal(resolveAdminOrderTransition(shipped, { status: 'paid' }).ok, false);

    const cancelled = {
      status: 'cancelled',
      payment_status: 'pending',
      approval_status: 'rejected',
      fulfilment_status: 'cancelled',
    };
    assert.equal(resolveAdminOrderTransition(cancelled, { status: 'paid' }).ok, false);
    assert.equal(resolveAdminOrderTransition(cancelled, { status: 'shipped' }).ok, false);
  });

  test('two simultaneous paid updates win once and send exactly one email', async () => {
    let dbPaymentStatus = 'pending';
    let emailCount = 0;
    let cartClears = 0;
    let stockCalls = 0;
    let paymentsRecorded = 0;

    const runCall = () =>
      executeAtomicPaidTransition({
        orderId: 'ORD-RACE-1',
        razorpayPaymentId: 'pay_race_1',
        amountPaise: 44400,
        tryMarkOrderPaid: async () => {
          if (dbPaymentStatus === 'pending') {
            dbPaymentStatus = 'paid';
            return { updated: true };
          }
          return { updated: false };
        },
        readCurrentOrderState: async () => ({
          status: 'paid',
          payment_status: dbPaymentStatus,
          approval_status: 'pending',
          fulfilment_status: 'not_started',
        }),
        recordPaymentLedger: async () => {
          paymentsRecorded += 1;
        },
        clearCart: async () => {
          cartClears += 1;
        },
        decrementStockConditional: async () => {
          stockCalls += 1;
          return { shortages: [] };
        },
        sendConfirmationEmail: async () => {
          emailCount += 1;
        },
        writeAuditLog: async () => {},
      });

    const [r1, r2] = await Promise.all([runCall(), runCall()]);
    const outcomes = [r1.outcome, r2.outcome].sort();
    assert.deepEqual(outcomes, ['already_processed', 'paid_now']);
    assert.equal(emailCount, 1);
    assert.equal(cartClears, 1);
    assert.equal(stockCalls, 1);
    assert.equal(paymentsRecorded, 1);
  });

  test('cancelled order payment never modifies order and writes durable audit row; stock shortage logs audit', async () => {
    const audits = [];
    let modified = false;

    const cancelledRes = await executeAtomicPaidTransition({
      orderId: 'ORD-CANCEL-1',
      razorpayPaymentId: 'pay_late_1',
      amountPaise: 44400,
      tryMarkOrderPaid: async () => ({ updated: false }),
      readCurrentOrderState: async () => ({
        status: 'cancelled',
        payment_status: 'pending',
        approval_status: 'rejected',
        fulfilment_status: 'cancelled',
      }),
      recordPaymentLedger: async () => {},
      clearCart: async () => { modified = true; },
      decrementStockConditional: async () => { modified = true; return { shortages: [] }; },
      sendConfirmationEmail: async () => { modified = true; },
      writeAuditLog: async (e) => { audits.push(e); },
    });

    assert.equal(cancelledRes.outcome, 'cancelled_payment_needs_review');
    assert.equal(modified, false);
    assert.equal(audits[0].action, 'payment_on_cancelled_order');

    const shortageAudits = [];
    const shortageRes = await executeAtomicPaidTransition({
      orderId: 'ORD-SHORT-1',
      razorpayPaymentId: 'pay_ok_short',
      amountPaise: 44400,
      tryMarkOrderPaid: async () => ({ updated: true }),
      readCurrentOrderState: async () => null,
      recordPaymentLedger: async () => {},
      clearCart: async () => {},
      decrementStockConditional: async () => ({ shortages: [{ slug: 'vita-c', quantity: 2 }] }),
      sendConfirmationEmail: async () => { throw new Error('SMTP down'); },
      writeAuditLog: async (e) => { shortageAudits.push(e); },
    });

    assert.equal(shortageRes.outcome, 'paid_now');
    assert.equal(shortageRes.stockShortages, 1);
    assert.equal(shortageAudits[0].action, 'stock_shortage_after_payment');
  });

  test('customer plain-English status copy shows awaiting confirmation after payment', () => {
    const desc = describeOrderStatusesForCustomer({
      status: 'paid',
      payment_status: 'paid',
      approval_status: 'pending',
      fulfilment_status: 'not_started',
    });
    assert.equal(desc.headline, 'Payment received, awaiting confirmation');
    assert.equal(desc.paymentLabel, 'Payment received');
    assert.equal(desc.approvalLabel, 'Awaiting confirmation');
    assert.equal(desc.fulfilmentLabel, 'Not started yet');
  });

  test('cross-user order isolation enforced in verify route, order detail page, and order intake', () => {
    const verifySrc = fs.readFileSync(path.join(ROOT, 'app/api/orders/verify/route.ts'), 'utf8');
    const detailSrc = fs.readFileSync(path.join(ROOT, 'app/account/orders/[id]/page.tsx'), 'utf8');
    const createSrc = fs.readFileSync(path.join(ROOT, 'app/api/orders/create/route.ts'), 'utf8');

    assert.match(verifySrc, /\.eq\('user_id',\s*user\.id\)/);
    assert.match(detailSrc, /\.eq\('user_id',\s*user\.id\)/);
    assert.match(createSrc, /\.eq\('user_id',\s*userId\)/);
  });
});

describe('Phase 3A — Live DB Tests (TEST_DATABASE_URL only, never equals DATABASE_URL)', () => {
  const testDbUrl = process.env.TEST_DATABASE_URL?.trim();
  const prodDbUrl = process.env.DATABASE_URL?.trim();
  const sameAsMainDb = Boolean(testDbUrl && prodDbUrl && testDbUrl === prodDbUrl);

  test(
    'refuses to run against DATABASE_URL and checks Phase 3A schema when isolated TEST_DATABASE_URL is set',
    { skip: !testDbUrl },
    async () => {
      assert.equal(sameAsMainDb, false, 'TEST_DATABASE_URL must never equal DATABASE_URL');
      const { Pool } = await import('pg');
      const pool = new Pool({ connectionString: testDbUrl });
      try {
        const res = await pool.query(
          `SELECT column_name FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'orders'
             AND column_name IN ('subtotal_paise','total_paise','payment_status','approval_status','fulfilment_status','order_number');`
        );
        assert.equal(res.rows.length, 6);
      } finally {
        await pool.end();
      }
    }
  );
});
