import type { ProductImage } from '../data/products.ts';
import { sanitizeProductImageUrl } from './product-media.ts';

/**
 * Validates optional courier tracking URLs for orders.
 * Allows empty/null (clears field) or explicit http(s):// URLs only.
 */
export function sanitizeTrackingUrl(
  raw: string | null | undefined
): { valid: true; value: string | null } | { valid: false; error: string } {
  if (raw === null || raw === undefined) {
    return { valid: true, value: null };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, value: null };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return { valid: true, value: parsed.toString() };
    }
  } catch {
    // fall through
  }

  return {
    valid: false,
    error: 'Tracking URL must start with https:// or http://.',
  };
}

export type VerifiedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

/**
 * Verifies image file type from magic bytes rather than trusting browser-supplied MIME headers.
 */
export function detectImageMimeFromMagicBytes(bytes: Uint8Array): VerifiedImageMime | null {
  if (bytes.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" ???? "WEBP"
  const isRiff =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46;
  const isWebp =
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  if (isRiff && isWebp) {
    return 'image/webp';
  }

  return null;
}

/**
 * Splits a newline- or comma-separated textarea string into a clean trimmed array.
 */
export function parseListInput(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/**
 * Normalizes and sanitizes a product gallery images array from admin forms.
 * Drops entries whose src fails sanitizeProductImageUrl.
 */
export function normalizeGalleryImages(
  rawImages: unknown,
  fallbackAlt: string
): { valid: true; images: ProductImage[] } | { valid: false; error: string } {
  if (!Array.isArray(rawImages)) {
    return { valid: false, error: 'Images must be an array.' };
  }

  const normalized: ProductImage[] = [];
  for (const entry of rawImages) {
    if (!entry || typeof entry !== 'object') {
      return { valid: false, error: 'Each gallery image must be an object with a valid src.' };
    }
    const obj = entry as Partial<ProductImage>;
    const safeSrc = sanitizeProductImageUrl(typeof obj.src === 'string' ? obj.src : '');
    if (!safeSrc) {
      return {
        valid: false,
        error: 'All gallery image URLs must start with https:// or /images/.',
      };
    }

    const width =
      typeof obj.width === 'number' && Number.isFinite(obj.width) && obj.width > 0
        ? Math.round(obj.width)
        : 768;
    const height =
      typeof obj.height === 'number' && Number.isFinite(obj.height) && obj.height > 0
        ? Math.round(obj.height)
        : 768;

    normalized.push({
      src: safeSrc,
      webpSrcSet:
        typeof obj.webpSrcSet === 'string' && obj.webpSrcSet.trim()
          ? obj.webpSrcSet.trim()
          : `${safeSrc} ${width}w`,
      avifSrcSet:
        typeof obj.avifSrcSet === 'string' && obj.avifSrcSet.trim()
          ? obj.avifSrcSet.trim()
          : `${safeSrc} ${width}w`,
      alt:
        typeof obj.alt === 'string' && obj.alt.trim()
          ? obj.alt.trim().slice(0, 240)
          : fallbackAlt,
      width,
      height,
      blurDataURL:
        typeof obj.blurDataURL === 'string' &&
        (obj.blurDataURL === '' || obj.blurDataURL.startsWith('data:image/'))
          ? obj.blurDataURL
          : '',
    });
  }

  return { valid: true, images: normalized };
}
