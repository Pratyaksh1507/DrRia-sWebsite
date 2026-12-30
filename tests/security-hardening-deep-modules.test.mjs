import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createOrder } from '../lib/order-intake.ts';
import { escapeHtml, renderOrderConfirmationEmail } from '../lib/email-template.ts';
import { sanitizePostgrestSearch } from '../lib/admin-search.ts';
import { sanitizeProductImageUrl, mergePrimaryProductImage } from '../lib/product-media.ts';
import { resolveReviewStatusForUpsert } from '../lib/reviews.ts';

function buildBaseDeps(overrides = {}) {
  const calls = {
    insertedOrders: [],
    insertedItems: [],
    stockDecrements: [],
    emailsSent: [],
    couponRedemptions: [],
    razorpayCreates: [],
  };

  const deps = {
    isProduction: true,
    razorpayKeyId: 'rzp_live_testkey',
    razorpayKeySecret: 'secret_live_test',
    catalogue: {
      async getProductBySlug(slug) {
        if (slug === 'hydroboost-face-moisturizer') {
          return {
            slug: 'hydroboost-face-moisturizer',
            name: 'Hydroboost Face Moisturizer',
            price: 444,
            isActive: true,
            inStock: true,
            stockQuantity: 3,
          };
        }
        return undefined;
      },
    },
    orders: {
      async findByIdempotencyKey() {
        return null;
      },
      async insertOrder(order) {
        calls.insertedOrders.push(order);
        return { error: null };
      },
      async insertOrderItems(items) {
        calls.insertedItems.push(...items);
        return { error: null };
      },
      async findActiveCoupon() {
        return null;
      },
      async hasUserRedeemedCoupon() {
        return false;
      },
      async recordCouponRedemption(record) {
        calls.couponRedemptions.push(record);
      },
    },
    payments: {
      async createGatewayOrder(input) {
        calls.razorpayCreates.push(input);
        return { ok: true, id: 'order_rzp_real123' };
      },
    },
    stock: {
      async decrementStock(items) {
        calls.stockDecrements.push(...items);
      },
    },
    mailer: {
      async sendOrderConfirmation(payload) {
        calls.emailsSent.push(payload);
      },
    },
    ...overrides,
  };

  return { deps, calls };
}

const baseInput = {
  userId: 'user-1',
  userEmail: 'buyer@example.com',
  items: [{ slug: 'hydroboost-face-moisturizer', quantity: 2 }],
  address: {
    name: 'Ananya',
    phone: '9876543210',
    line1: '123 Main Street',
    line2: '',
    city: 'Jammu',
    state: 'Jammu and Kashmir',
    pincode: '180004',
  },
  paymentMethod: 'online',
};

describe('Order Intake Deep Module (fail-closed & invariants)', () => {
  test('fails with 500 on DB insert failure and never decrements stock or sends COD email', async () => {
    const { deps, calls } = buildBaseDeps({
      orders: {
        async findByIdempotencyKey() {
          return null;
        },
        async insertOrder() {
          return { error: new Error('db connection lost') };
        },
        async insertOrderItems() {
          return { error: null };
        },
        async findActiveCoupon() {
          return null;
        },
        async hasUserRedeemedCoupon() {
          return false;
        },
        async recordCouponRedemption(r) {
          calls.couponRedemptions.push(r);
        },
      },
    });

    const result = await createOrder({ ...baseInput, paymentMethod: 'cod' }, deps);

    assert.equal(result.ok, false);
    assert.equal(result.status, 500);
    assert.equal(calls.stockDecrements.length, 0);
    assert.equal(calls.emailsSent.length, 0);
  });

  test('rejects order with 409 when requested quantity exceeds stockQuantity', async () => {
    const { deps, calls } = buildBaseDeps();

    const result = await createOrder(
      { ...baseInput, items: [{ slug: 'hydroboost-face-moisturizer', quantity: 5 }] },
      deps
    );

    assert.equal(result.ok, false);
    assert.equal(result.status, 409);
    assert.equal(calls.insertedOrders.length, 0);
  });

  test('fails closed with 503 in production when Razorpay keys are missing', async () => {
    const { deps, calls } = buildBaseDeps({
      isProduction: true,
      razorpayKeyId: undefined,
      razorpayKeySecret: undefined,
    });

    const result = await createOrder(baseInput, deps);

    assert.equal(result.ok, false);
    assert.equal(result.status, 503);
    assert.equal(calls.insertedOrders.length, 0);
  });

  test('fails closed with 503 in production when Razorpay gateway returns failure', async () => {
    const { deps, calls } = buildBaseDeps({
      isProduction: true,
      payments: {
        async createGatewayOrder() {
          return { ok: false, error: 'Razorpay 502' };
        },
      },
    });

    const result = await createOrder(baseInput, deps);

    assert.equal(result.ok, false);
    assert.equal(result.status, 503);
    assert.equal(calls.insertedOrders.length, 0);
  });

  test('idempotency replay derives isCod from stored razorpay_order_id', async () => {
    const { deps } = buildBaseDeps({
      orders: {
        async findByIdempotencyKey() {
          return {
            id: 'DRRIA-EXISTING',
            razorpay_order_id: 'order_rzp_existing',
            total: 888,
          };
        },
        async insertOrder() {
          return { error: null };
        },
        async insertOrderItems() {
          return { error: null };
        },
        async findActiveCoupon() {
          return null;
        },
        async hasUserRedeemedCoupon() {
          return false;
        },
        async recordCouponRedemption() {},
      },
    });

    const result = await createOrder(
      { ...baseInput, paymentMethod: 'cod', idempotencyKey: 'idem-1' },
      deps
    );

    assert.equal(result.ok, true);
    assert.equal(result.data.orderId, 'DRRIA-EXISTING');
    assert.equal(result.data.isCod, false);
  });

  test('does not exhaust coupon usage on pending unpaid online order', async () => {
    const { deps, calls } = buildBaseDeps({
      orders: {
        async findByIdempotencyKey() {
          return null;
        },
        async insertOrder(order) {
          calls.insertedOrders.push(order);
          return { error: null };
        },
        async insertOrderItems(items) {
          calls.insertedItems.push(...items);
          return { error: null };
        },
        async findActiveCoupon() {
          return {
            id: 'coupon-1',
            code: 'SAVE10',
            discount_type: 'percentage',
            discount_value: 10,
            min_order_value: 100,
            max_discount: 200,
            usage_limit: 5,
            times_used: 1,
            is_active: true,
            starts_at: '2020-01-01T00:00:00Z',
            expires_at: null,
          };
        },
        async hasUserRedeemedCoupon() {
          return false;
        },
        async recordCouponRedemption(record) {
          calls.couponRedemptions.push(record);
        },
      },
    });

    const result = await createOrder({ ...baseInput, couponCode: 'SAVE10' }, deps);

    assert.equal(result.ok, true);
    assert.equal(result.data.subtotal, 888);
    assert.equal(result.data.discount, 89);
    assert.equal(result.data.total, 799);
    assert.equal(calls.couponRedemptions.length, 0);
  });
});

describe('Email Template Escaping', () => {
  test('escapes HTML special characters in customer, item, and address fields', () => {
    assert.equal(
      escapeHtml(`<script>alert("x")</script>'&`),
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&#39;&amp;'
    );

    const rendered = renderOrderConfirmationEmail({
      toEmail: 'buyer@example.com',
      customerName: '<img src=x onerror=alert(1)>',
      orderId: 'DRRIA-<b>1</b>',
      total: 444,
      items: [{ name: '<script>evil()</script>', quantity: 1, price: 444 }],
      address: {
        line1: '<a href="https://evil.example">Click</a>',
        line2: 'Floor & Suite',
        city: 'Jammu',
        state: 'J&K',
        pincode: '180004',
      },
    });

    assert.equal(rendered.html.includes('<script>'), false);
    assert.equal(rendered.html.includes('<img src=x'), false);
    assert.equal(rendered.html.includes('<a href="https://evil.example"'), false);
    assert.equal(rendered.html.includes('&lt;script&gt;evil()&lt;/script&gt;'), true);
    assert.equal(rendered.html.includes('DRRIA-&lt;b&gt;1&lt;/b&gt;'), true);
  });
});

describe('PostgREST Search Filter Sanitization', () => {
  test('strips filter delimiters, wildcards, and trims oversized search terms', () => {
    assert.equal(
      sanitizePostgrestSearch('ananya,status.eq.approved()%\\_test'),
      'ananyastatus.eq.approvedtest'
    );
    assert.equal(sanitizePostgrestSearch('   '), '');
    assert.equal(sanitizePostgrestSearch('a'.repeat(120)).length, 80);
  });
});

describe('Product Media Validation & Synchronization', () => {
  test('accepts safe /images/ and https:// URLs and rejects unsafe schemes', () => {
    assert.equal(sanitizeProductImageUrl('/images/lip-balm-jar-768.webp'), '/images/lip-balm-jar-768.webp');
    assert.equal(sanitizeProductImageUrl('https://cdn.example.com/p.webp'), 'https://cdn.example.com/p.webp');
    assert.equal(sanitizeProductImageUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeProductImageUrl('data:image/svg+xml,<svg/>'), null);
    assert.equal(sanitizeProductImageUrl('http://insecure.example.com/p.webp'), null);
    assert.equal(sanitizeProductImageUrl('//evil.example.com/p.webp'), null);
  });

  test('mergePrimaryProductImage updates images[0] while preserving secondary gallery entries', () => {
    const existing = [
      {
        src: '/images/old-main-768.webp',
        webpSrcSet: '/images/old-main-768.webp 768w',
        avifSrcSet: '/images/old-main-768.avif 768w',
        alt: 'Old main',
        width: 768,
        height: 768,
        blurDataURL: 'old-blur',
      },
      {
        src: '/images/benefits-768.webp',
        webpSrcSet: '/images/benefits-768.webp 768w',
        avifSrcSet: '/images/benefits-768.avif 768w',
        alt: 'Benefits',
        width: 768,
        height: 768,
        blurDataURL: 'ben-blur',
      },
    ];

    const updated = mergePrimaryProductImage(existing, '/images/new-main.webp', 'New Serum');
    assert.equal(updated.length, 2);
    assert.equal(updated[0].src, '/images/new-main.webp');
    assert.equal(updated[0].webpSrcSet, '/images/new-main.webp 768w');
    assert.equal(updated[0].avifSrcSet, '/images/new-main.webp 768w');
    assert.equal(updated[0].blurDataURL, '');
    assert.equal(updated[1].src, '/images/benefits-768.webp');
  });
});

describe('Review Upsert Status Preservation', () => {
  test('never flips an admin-rejected review back to approved on edit', () => {
    assert.equal(
      resolveReviewStatusForUpsert({ existingStatus: 'rejected', isCompliant: true }),
      'rejected'
    );
    assert.equal(
      resolveReviewStatusForUpsert({ existingStatus: 'rejected', isCompliant: false }),
      'rejected'
    );
    assert.equal(
      resolveReviewStatusForUpsert({ existingStatus: 'approved', isCompliant: false }),
      'pending'
    );
    assert.equal(
      resolveReviewStatusForUpsert({ existingStatus: null, isCompliant: true }),
      'approved'
    );
    assert.equal(
      resolveReviewStatusForUpsert({ existingStatus: null, isCompliant: false }),
      'pending'
    );
  });
});
