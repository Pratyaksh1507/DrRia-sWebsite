import { z } from 'zod';

// -----------------------------------------------------------------------------
// 1. Inventory Stock Adjustment
// -----------------------------------------------------------------------------
export const stockAdjustmentSchema = z
  .object({
    product_id: z.string().uuid('Valid product ID is required'),
    delta: z
      .number()
      .int('Stock adjustment must be a whole number')
      .refine((v) => v !== 0, 'Adjustment delta cannot be 0')
      .refine((v) => Math.abs(v) <= 100000, 'Adjustment exceeds allowed single-step limit'),
    reason: z
      .string()
      .trim()
      .min(3, 'Please provide a reason (at least 3 characters)')
      .max(300, 'Reason cannot exceed 300 characters'),
  })
  .strict();

export function computeNextStock(
  currentStock: number,
  delta: number
): { valid: true; nextStock: number } | { valid: false; error: string } {
  const safeCurrent = Number.isInteger(currentStock) ? currentStock : 0;
  const nextStock = safeCurrent + delta;
  if (nextStock < 0) {
    return {
      valid: false,
      error: `Cannot reduce stock below 0 (current: ${safeCurrent}, adjustment: ${delta}).`,
    };
  }
  return { valid: true, nextStock };
}

// -----------------------------------------------------------------------------
// 2. Coupons Validation (Uses existing DB discount_type: 'percentage' | 'flat')
// -----------------------------------------------------------------------------
const couponBaseObject = z
  .object({
    code: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine(
        (v) => /^[A-Z0-9_-]{3,32}$/.test(v),
        'Coupon code must be 3-32 uppercase letters, digits, hyphens, or underscores'
      ),
    discount_type: z.enum(['percentage', 'flat']),
    discount_value: z.number().int('Discount value must be a whole number').positive('Discount value must be greater than 0'),
    min_order_value: z.number().int('Minimum order value must be a whole number').min(0).default(0),
    max_discount: z.number().int().positive('Max discount must be greater than 0').nullable().optional(),
    usage_limit: z.number().int().positive('Total usage limit must be at least 1').nullable().optional(),
    per_customer_limit: z.number().int().positive('Per-customer limit must be at least 1').nullable().optional(),
    applicable_product_ids: z.array(z.string().uuid()).nullable().optional(),
    first_order_only: z.boolean().default(false),
    is_active: z.boolean().default(true),
    starts_at: z.string().datetime({ offset: true }).or(z.string().min(10)),
    expires_at: z.string().datetime({ offset: true }).or(z.string().min(10)).nullable().optional(),
  })
  .strict();

function validateCouponBusinessRules(
  data: {
    discount_type?: 'percentage' | 'flat';
    discount_value?: number;
    starts_at?: string;
    expires_at?: string | null;
  },
  ctx: z.RefinementCtx
) {
  if (data.discount_type === 'percentage' && data.discount_value !== undefined) {
    if (data.discount_value < 1 || data.discount_value > 90) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discount_value'],
        message: 'Percentage discount must be between 1 and 90.',
      });
    }
  }
  if (data.discount_type === 'flat' && data.discount_value !== undefined) {
    if (data.discount_value <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discount_value'],
        message: 'Flat discount must be greater than 0.',
      });
    }
  }
  if (data.starts_at) {
    const startMs = Date.parse(data.starts_at);
    if (Number.isNaN(startMs)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['starts_at'],
        message: 'Invalid start date.',
      });
    }
    if (data.expires_at) {
      const endMs = Date.parse(data.expires_at);
      if (Number.isNaN(endMs)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['expires_at'],
          message: 'Invalid expiry date.',
        });
      } else if (!Number.isNaN(startMs) && endMs <= startMs) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['expires_at'],
          message: 'Expiry date must be after start date.',
        });
      }
    }
  }
}

export const createCouponSchema = couponBaseObject.superRefine(validateCouponBusinessRules);

export const updateCouponSchema = couponBaseObject
  .partial()
  .strict()
  .superRefine(validateCouponBusinessRules);

export function validateCouponDatesAndValue(params: {
  discount_type: 'percentage' | 'flat';
  discount_value: number;
  starts_at: string;
  expires_at: string | null;
}): { valid: true } | { valid: false; error: string } {
  if (params.discount_type === 'percentage') {
    if (!Number.isInteger(params.discount_value) || params.discount_value < 1 || params.discount_value > 90) {
      return { valid: false, error: 'Percentage discount must be between 1 and 90.' };
    }
  } else if (!Number.isInteger(params.discount_value) || params.discount_value <= 0) {
    return { valid: false, error: 'Flat discount must be greater than 0.' };
  }

  const startMs = Date.parse(params.starts_at);
  if (Number.isNaN(startMs)) {
    return { valid: false, error: 'Invalid start date.' };
  }
  if (params.expires_at) {
    const endMs = Date.parse(params.expires_at);
    if (Number.isNaN(endMs) || endMs <= startMs) {
      return { valid: false, error: 'Expiry date must be after start date.' };
    }
  }
  return { valid: true };
}

// -----------------------------------------------------------------------------
// 3. App Settings
// -----------------------------------------------------------------------------
export const APP_SETTING_KEYS = [
  'shipping_flat_paise',
  'free_shipping_threshold_paise',
  'support_whatsapp',
  'support_email',
  'low_stock_threshold',
] as const;

export type AppSettingKey = (typeof APP_SETTING_KEYS)[number];

export const PUBLIC_SAFE_SETTING_KEYS: readonly AppSettingKey[] = [
  'shipping_flat_paise',
  'free_shipping_threshold_paise',
  'support_whatsapp',
  'support_email',
];

export interface AppSettingsMap {
  shipping_flat_paise: number;
  free_shipping_threshold_paise: number;
  support_whatsapp: string;
  support_email: string;
  low_stock_threshold: number;
}

export const DEFAULT_APP_SETTINGS: AppSettingsMap = {
  shipping_flat_paise: 0,
  free_shipping_threshold_paise: 0,
  support_whatsapp: '+91-9469088317',
  support_email: 'drrias.official@gmail.com',
  low_stock_threshold: 10,
};

export const appSettingsUpdateSchema = z
  .object({
    shipping_flat_paise: z.number().int().min(0).max(500000).optional(),
    free_shipping_threshold_paise: z.number().int().min(0).max(10000000).optional(),
    support_whatsapp: z
      .string()
      .trim()
      .regex(/^\+?[0-9\-\s]{8,20}$/, 'Enter a valid WhatsApp phone number')
      .optional(),
    support_email: z.string().trim().email('Enter a valid support email address').optional(),
    low_stock_threshold: z.number().int().min(0).max(10000).optional(),
  })
  .strict();

// -----------------------------------------------------------------------------
// 4. Privacy & Masking Helpers
// -----------------------------------------------------------------------------
export function maskPhoneNumber(raw: string | null | undefined): string {
  if (!raw) return '—';
  const cleaned = raw.trim();
  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly.length < 6) {
    return '****';
  }
  const visibleStart = digitsOnly.length > 10 ? digitsOnly.length - 8 : 2;
  const start = digitsOnly.slice(0, visibleStart);
  const end = digitsOnly.slice(-4);
  const maskedLen = Math.max(4, digitsOnly.length - visibleStart - 4);
  const prefix = cleaned.startsWith('+') ? '+' : '';
  return `${prefix}${start}${'*'.repeat(maskedLen)}${end}`;
}

const SENSITIVE_KEY_PATTERN =
  /password|passwd|secret|token|cookie|api_?key|authorization|signature|credential/i;

export function maskSensitiveAuditValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => maskSensitiveAuditValue(item));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = maskSensitiveAuditValue(v);
      }
    }
    return out;
  }
  return value;
}
