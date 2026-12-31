import type { ProductImage } from '../data/products.ts';

/**
 * Accepts only same-origin /images/... paths or explicit https:// URLs.
 * Rejects javascript:, data:, http://, protocol-relative //, and whitespace-padded schemes.
 */
export function sanitizeProductImageUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/images/') && !trimmed.startsWith('//') && !trimmed.includes('..')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Keeps products.images[0] synchronized when an admin updates products.image_url,
 * preserving secondary gallery entries (benefits infographics, back labels, etc.).
 */
export function mergePrimaryProductImage(
  existingImages: unknown,
  newImageUrl: string,
  productName: string
): ProductImage[] {
  const safeImages: ProductImage[] = Array.isArray(existingImages)
    ? (existingImages as ProductImage[])
    : [];

  const nextPrimary: ProductImage = {
    src: newImageUrl,
    webpSrcSet: `${newImageUrl} 768w`,
    avifSrcSet: `${newImageUrl} 768w`,
    alt: productName,
    width: 768,
    height: 768,
    blurDataURL: '',
  };

  if (safeImages.length === 0) {
    return [nextPrimary];
  }

  return [nextPrimary, ...safeImages.slice(1)];
}
