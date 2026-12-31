import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdminApi, requireRecentAuth } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { logAuditEvent } from '@/lib/audit';
import {
  sanitizeProductImageUrl,
  mergePrimaryProductImage,
} from '@/lib/product-media';
import { normalizeGalleryImages } from '@/lib/admin-validators';

const updateProductSchema = z.object({
  name: z.string().min(2).optional(),
  tagline: z.string().optional(),
  description: z.string().optional(),
  price: z.number().int().min(0).optional(),
  mrp: z.number().int().min(0).optional(),
  stock_quantity: z.number().int().min(0).optional(),
  hsn_code: z.string().min(2).optional(),
  tax_rate: z
    .number()
    .refine((val) => [0, 5, 12, 18, 28].includes(val), {
      message: 'GST rate must be 0, 5, 12, 18, or 28',
    })
    .optional(),
  is_active: z.boolean().optional(),
  badge: z.string().optional(),
  image_url: z.string().optional(),
  category: z.enum(['lips', 'skin', 'hair', 'sun']).optional(),
  size: z.string().optional(),
  images: z.array(z.unknown()).optional(),
  badges: z.array(z.string()).optional(),
  key_ingredients: z.array(z.string()).optional(),
  benefits: z.array(z.string()).optional(),
  full_ingredients: z.string().optional(),
  how_to_use: z.string().optional(),
  storage: z.string().optional(),
  caution: z.string().optional(),
  manufacturer_details: z.string().optional(),
  marketed_by: z.string().optional(),
  mfg_lic_no: z.string().optional(),
});

interface RouteParams {
  params: Promise<{
    id: string;
  }>;
}

export async function PATCH(request: Request, { params }: RouteParams) {
  const auth = await requireAdminApi(request);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.errorResponse.error },
      { status: auth.errorResponse.status }
    );
  }

  const recentMfa = await requireRecentAuth(10, { userId: auth.user.id });
  if (!recentMfa) {
    return NextResponse.json(
      {
        error: 'Recent MFA verification required. Please complete authentication challenge.',
        code: 'mfa_challenge_required',
      },
      { status: 403 }
    );
  }

  const { id } = await params;
  if (!id) {
    return NextResponse.json({ error: 'Product ID required' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request payload' }, { status: 400 });
  }

  const parsed = updateProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message, issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const updates = parsed.data;
  const ip = request.headers.get('x-forwarded-for') || null;

  try {
    // 1. Fetch current product record
    const currentRes = await queryDb(
      `SELECT * FROM public.products WHERE id = $1 LIMIT 1;`,
      [id]
    );

    if (currentRes.rows.length === 0) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const current = currentRes.rows[0];

    // 2. Validate price vs MRP constraint
    const finalPrice = updates.price !== undefined ? updates.price : current.price;
    const finalMrp = updates.mrp !== undefined ? updates.mrp : current.mrp;

    if (finalMrp < finalPrice) {
      return NextResponse.json(
        { error: `MRP (₹${finalMrp}) cannot be less than selling price (₹${finalPrice})` },
        { status: 400 }
      );
    }

    // 3. Build dynamic UPDATE SQL (keeping image_url and images[] synchronized)
    const setClauses: string[] = [];
    const values: unknown[] = [];
    let idx = 1;
    const jsonColumns = new Set(['images', 'badges', 'key_ingredients', 'benefits']);

    const normalizedUpdates: Record<string, unknown> = { ...updates };
    const effectiveName =
      typeof updates.name === 'string' && updates.name.trim()
        ? updates.name.trim()
        : current.name;

    if (updates.images !== undefined) {
      const normalizedGallery = normalizeGalleryImages(updates.images, effectiveName);
      if (!normalizedGallery.valid) {
        return NextResponse.json({ error: normalizedGallery.error }, { status: 400 });
      }
      normalizedUpdates.images = JSON.stringify(normalizedGallery.images);
      normalizedUpdates.image_url =
        normalizedGallery.images.length > 0 ? normalizedGallery.images[0].src : null;
    } else if (updates.image_url !== undefined) {
      const safeImageUrl = sanitizeProductImageUrl(updates.image_url);
      if (!safeImageUrl) {
        return NextResponse.json(
          { error: 'Image URL must be an https:// URL or a relative /images/ path.' },
          { status: 400 }
        );
      }
      normalizedUpdates.image_url = safeImageUrl;
      const mergedImages = mergePrimaryProductImage(
        current.images,
        safeImageUrl,
        effectiveName
      );
      normalizedUpdates.images = JSON.stringify(mergedImages);
    }

    for (const key of ['badges', 'key_ingredients', 'benefits'] as const) {
      if (updates[key] !== undefined) {
        normalizedUpdates[key] = JSON.stringify(updates[key]);
      }
    }

    for (const key of [
      'size',
      'full_ingredients',
      'how_to_use',
      'storage',
      'caution',
      'manufacturer_details',
      'marketed_by',
      'mfg_lic_no',
      'badge',
      'tagline',
      'description',
    ] as const) {
      if (updates[key] !== undefined) {
        const trimmed = updates[key]!.trim();
        normalizedUpdates[key] = trimmed === '' ? null : trimmed;
      }
    }

    for (const [key, value] of Object.entries(normalizedUpdates)) {
      if (value !== undefined) {
        setClauses.push(jsonColumns.has(key) ? `"${key}" = $${idx}::jsonb` : `"${key}" = $${idx}`);
        values.push(value);
        idx++;
      }
    }

    if (setClauses.length === 0) {
      return NextResponse.json({ success: true, product: current });
    }

    setClauses.push(`updated_at = now()`);
    values.push(id);

    const updateSql = `
      UPDATE public.products
      SET ${setClauses.join(', ')}
      WHERE id = $${idx}
      RETURNING *;
    `;

    const updatedRes = await queryDb(updateSql, values);
    const updated = updatedRes.rows[0];

    // 4. Audit sensitive changes
    // Price / MRP change audit
    if (
      (updates.price !== undefined && updates.price !== current.price) ||
      (updates.mrp !== undefined && updates.mrp !== current.mrp)
    ) {
      await logAuditEvent({
        adminId: auth.user.id,
        action: 'product_price_updated',
        entityType: 'products',
        entityId: id,
        oldValue: { price: current.price, mrp: current.mrp },
        newValue: { price: updated.price, mrp: updated.mrp },
        ip,
      });
    }

    // Inventory stock change audit
    if (
      updates.stock_quantity !== undefined &&
      updates.stock_quantity !== current.stock_quantity
    ) {
      await logAuditEvent({
        adminId: auth.user.id,
        action: 'product_inventory_updated',
        entityType: 'products',
        entityId: id,
        oldValue: { stock_quantity: current.stock_quantity },
        newValue: { stock_quantity: updated.stock_quantity },
        ip,
      });
    }

    // Tax rate / HSN code change audit
    if (
      (updates.tax_rate !== undefined && Number(updates.tax_rate) !== Number(current.tax_rate)) ||
      (updates.hsn_code !== undefined && updates.hsn_code !== current.hsn_code)
    ) {
      await logAuditEvent({
        adminId: auth.user.id,
        action: 'product_tax_updated',
        entityType: 'products',
        entityId: id,
        oldValue: { tax_rate: current.tax_rate, hsn_code: current.hsn_code },
        newValue: { tax_rate: updated.tax_rate, hsn_code: updated.hsn_code },
        ip,
      });
    }

    // Status (published / unpublished) change audit
    if (updates.is_active !== undefined && updates.is_active !== current.is_active) {
      await logAuditEvent({
        adminId: auth.user.id,
        action: 'product_status_updated',
        entityType: 'products',
        entityId: id,
        oldValue: { is_active: current.is_active },
        newValue: { is_active: updated.is_active },
        ip,
      });
    }

    // General update audit if only descriptions or names changed
    if (
      updates.name !== undefined ||
      updates.description !== undefined ||
      updates.tagline !== undefined ||
      updates.image_url !== undefined
    ) {
      await logAuditEvent({
        adminId: auth.user.id,
        action: 'product_updated',
        entityType: 'products',
        entityId: id,
        oldValue: { name: current.name, tagline: current.tagline, image_url: current.image_url },
        newValue: { name: updated.name, tagline: updated.tagline, image_url: updated.image_url },
        ip,
      });
    }

    // 5. Purge Next.js static / SSR caches immediately
    try {
      revalidatePath('/', 'layout');
      revalidatePath('/shop');
      revalidatePath(`/products/${updated.slug}`);
    } catch {}

    return NextResponse.json({ success: true, product: updated });
  } catch (err: unknown) {
    console.error('[Admin Product Update Error]', err);
    return NextResponse.json(
      { error: 'Unable to update product right now.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request, { params }: RouteParams) {
  const auth = await requireAdminApi(request);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.errorResponse.error },
      { status: auth.errorResponse.status }
    );
  }

  const recentMfa = await requireRecentAuth(10, { userId: auth.user.id });
  if (!recentMfa) {
    return NextResponse.json(
      {
        error: 'Recent MFA verification required. Please complete authentication challenge.',
        code: 'mfa_challenge_required',
      },
      { status: 403 }
    );
  }

  const { id } = await params;
  if (!id) {
    return NextResponse.json({ error: 'Product ID required' }, { status: 400 });
  }

  const ip = request.headers.get('x-forwarded-for') || null;

  try {
    const currentRes = await queryDb(
      `SELECT * FROM public.products WHERE id = $1 AND deleted_at IS NULL LIMIT 1;`,
      [id]
    );

    if (currentRes.rows.length === 0) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const current = currentRes.rows[0];

    // Soft delete to preserve foreign-key integrity in orders
    await queryDb(
      `UPDATE public.products SET deleted_at = NOW(), is_active = false WHERE id = $1;`,
      [id]
    );

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'product_deleted',
      entityType: 'products',
      entityId: id,
      oldValue: { name: current.name, slug: current.slug, is_active: current.is_active },
      newValue: { deleted_at: new Date().toISOString(), is_active: false },
      ip,
    });

    try {
      revalidatePath('/', 'layout');
      revalidatePath('/shop');
      revalidatePath(`/products/${current.slug}`);
    } catch {}

    return NextResponse.json({ success: true, message: 'Product deleted successfully' });
  } catch (err: unknown) {
    console.error('[Admin Product Delete Error]', err);
    return NextResponse.json(
      { error: 'Unable to delete product right now.' },
      { status: 500 }
    );
  }
}

