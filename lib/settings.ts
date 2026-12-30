import 'server-only';
import { cacheTag } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  DEFAULT_APP_SETTINGS,
  PUBLIC_SAFE_SETTING_KEYS,
  type AppSettingKey,
  type AppSettingsMap,
} from '@/lib/admin-part-a';

export const APP_SETTINGS_CACHE_TAG = 'app-settings';

export type PublicAppSettings = Pick<
  AppSettingsMap,
  'shipping_flat_paise' | 'free_shipping_threshold_paise' | 'support_whatsapp' | 'support_email'
>;

/**
 * Storefront server helper: reads ONLY public-safe keys from public.app_settings,
 * cached with Next.js cacheTag('app-settings'). Invalidated via revalidateTag('app-settings', 'max').
 * Falls back to safe defaults if the table migration hasn't been applied yet.
 */
export async function getPublicSettings(): Promise<PublicAppSettings> {
  'use cache';
  cacheTag(APP_SETTINGS_CACHE_TAG);

  const defaults: PublicAppSettings = {
    shipping_flat_paise: DEFAULT_APP_SETTINGS.shipping_flat_paise,
    free_shipping_threshold_paise: DEFAULT_APP_SETTINGS.free_shipping_threshold_paise,
    support_whatsapp: DEFAULT_APP_SETTINGS.support_whatsapp,
    support_email: DEFAULT_APP_SETTINGS.support_email,
  };

  try {
    const adminSupabase = createAdminClient();
    const { data, error } = await adminSupabase
      .from('app_settings')
      .select('key, value')
      .in('key', [...PUBLIC_SAFE_SETTING_KEYS]);

    if (error || !data) {
      return defaults;
    }

    const result: PublicAppSettings = { ...defaults };
    for (const row of data as Array<{ key: AppSettingKey; value: unknown }>) {
      if (row.key === 'shipping_flat_paise' && typeof row.value === 'number') {
        result.shipping_flat_paise = row.value;
      } else if (row.key === 'free_shipping_threshold_paise' && typeof row.value === 'number') {
        result.free_shipping_threshold_paise = row.value;
      } else if (row.key === 'support_whatsapp' && typeof row.value === 'string') {
        result.support_whatsapp = row.value;
      } else if (row.key === 'support_email' && typeof row.value === 'string') {
        result.support_email = row.value;
      }
    }
    return result;
  } catch {
    return defaults;
  }
}

/**
 * Admin helper: reads all app settings from Postgres (never cached).
 */
export async function getAllSettingsForAdmin(): Promise<{
  settings: AppSettingsMap;
  tableAvailable: boolean;
}> {
  const settings: AppSettingsMap = { ...DEFAULT_APP_SETTINGS };
  try {
    const adminSupabase = createAdminClient();
    const { data, error } = await adminSupabase.from('app_settings').select('key, value');
    if (error) {
      return { settings, tableAvailable: false };
    }
    for (const row of (data || []) as Array<{ key: string; value: unknown }>) {
      if (row.key === 'shipping_flat_paise' && typeof row.value === 'number') {
        settings.shipping_flat_paise = row.value;
      } else if (row.key === 'free_shipping_threshold_paise' && typeof row.value === 'number') {
        settings.free_shipping_threshold_paise = row.value;
      } else if (row.key === 'support_whatsapp' && typeof row.value === 'string') {
        settings.support_whatsapp = row.value;
      } else if (row.key === 'support_email' && typeof row.value === 'string') {
        settings.support_email = row.value;
      } else if (row.key === 'low_stock_threshold' && typeof row.value === 'number') {
        settings.low_stock_threshold = row.value;
      }
    }
    return { settings, tableAvailable: true };
  } catch {
    return { settings, tableAvailable: false };
  }
}
