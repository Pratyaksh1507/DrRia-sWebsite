import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { requireAdminApi, requireRecentAuth, logAdminAudit } from '@/lib/admin-auth';
import { queryDb } from '@/lib/db';
import { APP_SETTINGS_CACHE_TAG, getAllSettingsForAdmin } from '@/lib/settings';
import { appSettingsUpdateSchema, type AppSettingKey } from '@/lib/admin-part-a';

export async function GET(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.errorResponse.error },
      { status: auth.errorResponse.status }
    );
  }

  const { settings, tableAvailable } = await getAllSettingsForAdmin();
  return NextResponse.json({ settings, tableAvailable });
}

export async function PATCH(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.errorResponse.error },
      { status: auth.errorResponse.status }
    );
  }

  // Settings mutations strictly require MFA verification within the last 15 minutes
  const recentMfa = await requireRecentAuth(15, { userId: auth.user.id });
  if (!recentMfa) {
    return NextResponse.json(
      {
        error: 'Recent MFA verification (within 15 minutes) required to update settings.',
        code: 'mfa_challenge_required',
      },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request payload.' }, { status: 400 });
  }

  const parsed = appSettingsUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message, issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const updates = parsed.data;
  const entries = Object.entries(updates).filter(([, v]) => v !== undefined) as Array<
    [AppSettingKey, number | string]
  >;

  if (entries.length === 0) {
    const { settings } = await getAllSettingsForAdmin();
    return NextResponse.json({ success: true, settings });
  }

  const ip = request.headers.get('x-forwarded-for') || null;

  try {
    const { settings: oldSettings } = await getAllSettingsForAdmin();
    const oldChanged: Record<string, unknown> = {};
    const newChanged: Record<string, unknown> = {};

    for (const [key, value] of entries) {
      oldChanged[key] = oldSettings[key];
      newChanged[key] = value;

      await queryDb(
        `INSERT INTO public.app_settings (key, value, updated_by, updated_at)
         VALUES ($1, $2::jsonb, $3, now())
         ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value,
             updated_by = EXCLUDED.updated_by,
             updated_at = now();`,
        [key, JSON.stringify(value), auth.user.id]
      );
    }

    await logAdminAudit({
      adminId: auth.user.id,
      action: 'app_settings_updated',
      entityType: 'app_settings',
      entityId: entries.map(([k]) => k).join(','),
      oldValue: oldChanged,
      newValue: newChanged,
      ip,
    });

    try {
      revalidateTag(APP_SETTINGS_CACHE_TAG, 'max');
    } catch {}

    const { settings } = await getAllSettingsForAdmin();
    return NextResponse.json({ success: true, settings });
  } catch (err) {
    console.error('[Admin Settings PATCH Error]', err);
    return NextResponse.json(
      {
        error:
          'Unable to save settings. Make sure migration 20261230010000_admin_part_a_schema.sql has been applied.',
      },
      { status: 500 }
    );
  }
}
