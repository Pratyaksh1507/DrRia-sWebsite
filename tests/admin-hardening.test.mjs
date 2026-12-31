import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeTrackingUrl,
  detectImageMimeFromMagicBytes,
  parseListInput,
  normalizeGalleryImages,
} from '../lib/admin-validators.ts';

describe('Admin Validators & Security Guards', () => {
  test('sanitizeTrackingUrl accepts http(s) and empty values, rejects unsafe schemes', () => {
    assert.deepEqual(sanitizeTrackingUrl(null), { valid: true, value: null });
    assert.deepEqual(sanitizeTrackingUrl('   '), { valid: true, value: null });
    assert.deepEqual(sanitizeTrackingUrl('https://track.delhivery.com/123'), {
      valid: true,
      value: 'https://track.delhivery.com/123',
    });
    assert.deepEqual(sanitizeTrackingUrl('http://tracking.example.com/ab'), {
      valid: true,
      value: 'http://tracking.example.com/ab',
    });

    assert.equal(sanitizeTrackingUrl('javascript:alert(1)').valid, false);
    assert.equal(sanitizeTrackingUrl('data:text/html,<script>alert(1)</script>').valid, false);
    assert.equal(sanitizeTrackingUrl('//evil.example.com/track').valid, false);
    assert.equal(sanitizeTrackingUrl('not-a-url').valid, false);
  });

  test('detectImageMimeFromMagicBytes validates real JPEG, PNG, and WebP signatures', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x12, 0x34, 0x56, 0x78, 0x57, 0x45, 0x42, 0x50,
    ]);
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const shortBuf = new Uint8Array([0xff, 0xd8, 0xff]);

    assert.equal(detectImageMimeFromMagicBytes(jpeg), 'image/jpeg');
    assert.equal(detectImageMimeFromMagicBytes(png), 'image/png');
    assert.equal(detectImageMimeFromMagicBytes(webp), 'image/webp');
    assert.equal(detectImageMimeFromMagicBytes(svg), null);
    assert.equal(detectImageMimeFromMagicBytes(shortBuf), null);
  });

  test('parseListInput trims lines and drops empty rows', () => {
    assert.deepEqual(
      parseListInput('  Niacinamide \n\n Hyaluronic Acid \r\n  Ceramides  '),
      ['Niacinamide', 'Hyaluronic Acid', 'Ceramides']
    );
  });

  test('normalizeGalleryImages sanitizes src URLs and fills safe defaults', () => {
    const ok = normalizeGalleryImages(
      [
        { src: '/images/gel-1.webp', alt: 'Front view' },
        { src: 'https://cdn.example.com/gel-2.webp' },
      ],
      'Gel Moisturizer'
    );
    assert.equal(ok.valid, true);
    if (ok.valid) {
      assert.equal(ok.images.length, 2);
      assert.equal(ok.images[0].alt, 'Front view');
      assert.equal(ok.images[1].alt, 'Gel Moisturizer');
      assert.equal(ok.images[1].webpSrcSet, 'https://cdn.example.com/gel-2.webp 768w');
    }

    const bad = normalizeGalleryImages([{ src: 'javascript:alert(1)' }], 'Gel Moisturizer');
    assert.equal(bad.valid, false);
  });
});
