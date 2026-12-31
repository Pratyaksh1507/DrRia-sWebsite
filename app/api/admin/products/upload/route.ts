import { NextResponse } from 'next/server';
import { requireAdminApi, requireRecentAuth } from '@/lib/admin-auth';
import { createClient } from '@/lib/supabase/server';
import { logAuditEvent } from '@/lib/audit';
import { detectImageMimeFromMagicBytes } from '@/lib/admin-validators';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

export async function POST(request: Request) {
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

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl || supabaseUrl.includes('placeholder')) {
    return NextResponse.json(
      { error: 'Storage service is not configured.' },
      { status: 503 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file');

    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ error: 'Valid image file is required' }, { status: 400 });
    }

    if (file.size === 0) {
      return NextResponse.json({ error: 'Uploaded image file is empty' }, { status: 400 });
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'File size exceeds 5MB limit' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Verify actual file content via magic bytes (never trust browser file.type alone)
    const detectedMime = detectImageMimeFromMagicBytes(buffer);
    if (!detectedMime) {
      return NextResponse.json(
        { error: 'Only valid WebP, JPEG, and PNG images are permitted (SVG and disguised files are rejected).' },
        { status: 400 }
      );
    }

    const ext = detectedMime === 'image/webp' ? 'webp' : detectedMime === 'image/png' ? 'png' : 'jpg';
    const filename = `product-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${ext}`;

    const supabase = await createClient();
    const { error: uploadError } = await supabase.storage
      .from('product-images')
      .upload(filename, buffer, {
        contentType: detectedMime,
        upsert: false,
      });

    if (uploadError) {
      console.error('[Storage Upload Error]', uploadError);
      return NextResponse.json(
        { error: 'Unable to upload image right now.' },
        { status: 500 }
      );
    }

    const baseUrl = supabaseUrl.replace(/\/+$/, '');
    const publicUrl = `${baseUrl}/storage/v1/object/public/product-images/${filename}`;

    const ip = request.headers.get('x-forwarded-for') || null;
    await logAuditEvent({
      adminId: auth.user.id,
      action: 'product_image_uploaded',
      entityType: 'storage.objects',
      entityId: filename,
      newValue: { filename, size: file.size, contentType: detectedMime, url: publicUrl },
      ip,
    });

    return NextResponse.json({ success: true, url: publicUrl, filename });
  } catch (err: unknown) {
    console.error('[Admin Upload Exception]', err);
    return NextResponse.json(
      { error: 'Upload processing failed.' },
      { status: 500 }
    );
  }
}
