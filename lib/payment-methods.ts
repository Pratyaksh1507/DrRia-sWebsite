/**
 * Payment method feature configuration.
 *
 * Defaults strictly to ["online"].
 * TODO (pending client decision): COD approval workflow, RTO handling, and COD refund rules
 * are not finalized yet. Do NOT enable "cod" in production PAYMENT_METHODS until signed off.
 */

export type PaymentMethod = 'online' | 'cod';

export function getEnabledPaymentMethods(
  rawConfig: string | undefined = process.env.PAYMENT_METHODS
): PaymentMethod[] {
  const source = (rawConfig ?? 'online').toLowerCase();
  const tokens = source
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const enabled = new Set<PaymentMethod>();
  for (const token of tokens) {
    if (token === 'online' || token === 'cod') {
      enabled.add(token);
    }
  }

  if (enabled.size === 0) {
    enabled.add('online');
  }
  return [...enabled];
}

export function isPaymentMethodEnabled(
  method: PaymentMethod,
  rawConfig: string | undefined = process.env.PAYMENT_METHODS
): boolean {
  return getEnabledPaymentMethods(rawConfig).includes(method);
}
