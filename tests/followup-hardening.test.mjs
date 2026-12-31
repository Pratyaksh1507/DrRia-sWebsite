import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  RAZORPAY_UNAVAILABLE_MESSAGE,
  resolvePublicRazorpayKeyId,
  processRazorpayPayment,
} from '../lib/razorpay.ts';
import { INSERT_AUDIT_LOG_SQL, writeAuditLog } from '../lib/audit-insert.ts';
import { sanitizeNext } from '../lib/auth-helpers.ts';
import { mapDbProductToStorefront } from '../lib/products.ts';

const ROOT = process.cwd();

describe('Razorpay Client Key Guard', () => {
  test('resolvePublicRazorpayKeyId throws when key is missing, empty, or placeholder', () => {
    for (const bad of [undefined, '', '   ', 'rzp_test_placeholder', 'my_placeholder_key']) {
      assert.throws(
        () => resolvePublicRazorpayKeyId(bad),
        { message: RAZORPAY_UNAVAILABLE_MESSAGE }
      );
    }
    assert.equal(resolvePublicRazorpayKeyId('  rzp_live_abc123  '), 'rzp_live_abc123');
  });

  test('processRazorpayPayment throws before loading script when key is missing', async () => {
    const prevKey = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
    const prevDoc = globalThis.document;
    let scriptCreated = false;

    delete process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
    globalThis.document = {
      createElement: () => {
        scriptCreated = true;
        return {};
      },
      body: { appendChild: () => {} },
    };

    try {
      await assert.rejects(
        () =>
          processRazorpayPayment({
            amount: 444,
            name: 'Test',
            email: 'test@example.com',
            contact: '9876543210',
            description: 'Test Order',
            onSuccess: () => {},
            onFailure: () => {},
          }),
        { message: RAZORPAY_UNAVAILABLE_MESSAGE }
      );
      assert.equal(scriptCreated, false, 'Razorpay SDK script must not be loaded when key is missing');
    } finally {
      if (prevKey === undefined) delete process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
      else process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = prevKey;
      if (prevDoc === undefined) delete globalThis.document;
      else globalThis.document = prevDoc;
    }
  });
});

describe('Audit Log Parameterized Writer', () => {
  test('lib/audit.ts has no string .replace SQL hack', () => {
    const src = fs.readFileSync(path.join(ROOT, 'lib/audit.ts'), 'utf8');
    assert.equal(src.includes('.replace('), false);
    assert.equal(src.includes('newValue: new_value'), false);
  });

  test('writeAuditLog sends parameterized SQL with old_value and new_value JSON', async () => {
    const calls = [];
    await writeAuditLog(
      {
        adminId: 'admin-uuid-1',
        action: 'product_price_updated',
        entityType: 'products',
        entityId: 'prod-uuid-1',
        oldValue: { price: 411 },
        newValue: { price: 499 },
        ip: '127.0.0.1',
      },
      async (sql, params) => {
        calls.push({ sql, params });
        return { rows: [{ id: 'audit-1' }] };
      }
    );

    assert.equal(calls.length, 1);
    assert.equal(calls[0].sql, INSERT_AUDIT_LOG_SQL);
    assert.match(calls[0].sql, /old_value,\s*\n\s*new_value,/);
    assert.match(calls[0].sql, /VALUES \(\$1, \$2, \$3, \$4, \$5::jsonb, \$6::jsonb, \$7\)/);
    assert.deepEqual(calls[0].params, [
      'admin-uuid-1',
      'product_price_updated',
      'products',
      'prod-uuid-1',
      JSON.stringify({ price: 411 }),
      JSON.stringify({ price: 499 }),
      '127.0.0.1',
    ]);
  });

  test(
    'live DB insert writes old_value and new_value inside a rolled-back transaction (TEST_DATABASE_URL only)',
    { skip: !process.env.TEST_DATABASE_URL },
    async () => {
      const { Pool } = await import('pg');
      const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        let inserted = null;
        await writeAuditLog(
          {
            adminId: null,
            action: 'test_followup_audit_write',
            entityType: 'products',
            entityId: 'test-entity',
            oldValue: { price: 100 },
            newValue: { price: 200 },
            ip: '127.0.0.1',
          },
          async (sql, params) => {
            const res = await client.query(`${sql} RETURNING old_value, new_value`, params);
            inserted = res.rows[0];
            return res;
          }
        );
        assert.deepEqual(inserted.old_value, { price: 100 });
        assert.deepEqual(inserted.new_value, { price: 200 });
      } finally {
        await client.query('ROLLBACK');
        client.release();
        await pool.end();
      }
    }
  );
});

describe('Proxy Code-Forwarding Redirect Safety', () => {
  test('sanitizeNext allows same-origin relative paths and blocks off-site redirects', () => {
    assert.equal(sanitizeNext('/account'), '/account');
    assert.equal(sanitizeNext('/shop?sort=price'), '/shop?sort=price');
    assert.equal(sanitizeNext('https://evil.example.com'), '/account');
    assert.equal(sanitizeNext('http://evil.example.com/phish'), '/account');
    assert.equal(sanitizeNext('//evil.example.com'), '/account');
    assert.equal(sanitizeNext('/\\evil.example.com'), '/account');
    assert.equal(sanitizeNext('javascript:alert(1)'), '/account');
    assert.equal(sanitizeNext(null), '/account');
  });

  test('proxy.ts forwards only code and sanitizeNext(next) to same-origin /auth/callback', () => {
    const src = fs.readFileSync(path.join(ROOT, 'proxy.ts'), 'utf8');
    const blockMatch = src.match(
      /if \(pathname === '\/' && searchParams\.has\('code'\)\) \{[\s\S]*?return NextResponse\.redirect\(callbackUrl\);\s*\}/
    );
    assert.ok(blockMatch, 'code-forwarding redirect block must exist in proxy.ts');
    const block = blockMatch[0];
    assert.match(block, /new URL\('\/auth\/callback', request\.url\)/);
    assert.match(block, /callbackUrl\.searchParams\.set\('code', searchParams\.get\('code'\)!\)/);
    assert.match(block, /callbackUrl\.searchParams\.set\('next', sanitizeNext\(nextParam\)\)/);
    const setCalls = block.match(/callbackUrl\.searchParams\.set\(/g) || [];
    assert.equal(setCalls.length, 2, 'must only forward code and sanitized next');
  });
});

describe('No Fake Ratings When reviews_count = 0', () => {
  test('ProductPage, ProductSchema, and lib/products never fabricate stars or aggregateRating', () => {
    const pdp = fs.readFileSync(path.join(ROOT, 'app/products/[slug]/page.tsx'), 'utf8');
    const schema = fs.readFileSync(path.join(ROOT, 'components/product/ProductSchema.tsx'), 'utf8');
    const libProds = fs.readFileSync(path.join(ROOT, 'lib/products.ts'), 'utf8');

    assert.equal(pdp.includes('product.rating || 5.0'), false);
    assert.equal(schema.includes('product.rating || 5.0'), false);
    assert.match(pdp, /product\.reviewsCount\s*>\s*0/);
    assert.match(schema, /product\.reviewsCount\s*>\s*0/);
    assert.equal(libProds.includes(': 5.0,'), false);
  });
});

describe('Missing Manufacturer/Marketer & DB-Driven Routes', () => {
  test('mapDbProductToStorefront returns empty strings when manufacturer_details or marketed_by are missing', () => {
    const mapped = mapDbProductToStorefront({
      id: 'prod-1',
      slug: 'db-only-cream',
      name: 'DB Only Cream',
      category: 'skin',
      tagline: null,
      description: null,
      price: 500,
      mrp: 500,
      stock_quantity: 10,
      hsn_code: '3304',
      tax_rate: 18,
      is_active: true,
      deleted_at: null,
      badge: null,
      image_url: null,
      rating: null,
      reviews_count: 0,
      created_at: '2026-12-30T00:00:00Z',
      updated_at: '2026-12-30T00:00:00Z',
      manufacturer_details: null,
      marketed_by: '   ',
      mfg_lic_no: null,
    });

    assert.equal(mapped.manufacturerDetails, '');
    assert.equal(mapped.marketedBy, '');
    assert.equal(mapped.mfgLicNo, undefined);
    assert.equal(mapped.rating, undefined);

    const acc = fs.readFileSync(
      path.join(ROOT, 'components/product/ProductAccordions.tsx'),
      'utf8'
    );
    assert.match(acc, /product\.marketedBy\s*\|\|\s*product\.manufacturerDetails\s*\|\|\s*product\.mfgLicNo/);
    assert.match(acc, /\{product\.marketedBy && \(/);
    assert.match(acc, /\{product\.manufacturerDetails && \(/);
  });

  test('generateStaticParams and sitemap have no hardcoded product slug fallbacks', () => {
    const pdp = fs.readFileSync(path.join(ROOT, 'app/products/[slug]/page.tsx'), 'utf8');
    const sitemap = fs.readFileSync(path.join(ROOT, 'app/sitemap.ts'), 'utf8');

    const paramsMatch = pdp.match(/export async function generateStaticParams\(\) \{[\s\S]*?\n\}/);
    assert.ok(paramsMatch);
    assert.equal(paramsMatch[0].includes('anti-pigmentation-lip-balm'), false);
    assert.equal(paramsMatch[0].includes('spf50-sunscreen'), false);
    assert.match(paramsMatch[0], /isSupabaseConfigured\(\)/);
    assert.match(sitemap, /isSupabaseConfigured\(\)/);
  });
});
