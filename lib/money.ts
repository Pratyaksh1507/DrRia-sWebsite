/**
 * Integer-paise money helpers for Phase 3A.
 *
 * Rounding Rule:
 * - All persisted and compared monetary amounts use safe non-negative integers in paise (1 INR = 100 paise).
 * - Whenever a fractional paise or rupee value must be rounded to an integer, we apply
 *   HALF-UP rounding: Math.floor(x + 0.5) for non-negative values (e.g. 10.5 -> 11, 10.4 -> 10).
 * - Note: public.products.price and public.products.mrp remain in whole rupees for now;
 *   convert strictly at the domain boundary via rupeesToPaise().
 */

export function assertNonNegativeSafePaise(value: number, label = 'amount'): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`Invalid ${label}: expected non-negative safe integer paise, got ${value}`);
  }
  return value;
}

/**
 * Half-up rounding for non-negative values (0.5 rounds up to 1).
 */
export function roundHalfUpNonNegative(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`Expected finite non-negative number to round, got ${value}`);
  }
  // Tiny epsilon counters IEEE-754 representation artifacts like 1.005 * 100 = 100.49999999999999
  return Math.floor(value + 0.5 + 1e-9);
}

/**
 * Boundary conversion: rupee input (from products.price/mrp) -> integer paise.
 */
export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees) || rupees < 0) {
    throw new RangeError(`Expected finite non-negative rupee amount, got ${rupees}`);
  }
  return assertNonNegativeSafePaise(roundHalfUpNonNegative(rupees * 100), 'rupeesToPaise');
}

/**
 * Boundary conversion for legacy whole-rupee columns (half-up rounding).
 */
export function paiseToWholeRupees(paise: number): number {
  assertNonNegativeSafePaise(paise, 'paise');
  return roundHalfUpNonNegative(paise / 100);
}

/**
 * Multiplies an integer-paise unit price by a positive integer quantity.
 */
export function multiplyUnitPaise(unitPricePaise: number, quantity: number): number {
  assertNonNegativeSafePaise(unitPricePaise, 'unitPricePaise');
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new RangeError(`Invalid quantity: expected non-negative integer, got ${quantity}`);
  }
  return assertNonNegativeSafePaise(unitPricePaise * quantity, 'lineTotalPaise');
}

/**
 * Server-side shipping fee calculation driven strictly by app_settings.
 * Rules:
 * - If shipping_flat_paise <= 0 -> free shipping (0).
 * - If free_shipping_threshold_paise > 0 && subtotalPaise >= free_shipping_threshold_paise -> 0.
 * - Otherwise -> shipping_flat_paise.
 */
export function computeShippingPaise(
  subtotalPaise: number,
  settings: {
    shipping_flat_paise: number;
    free_shipping_threshold_paise: number;
  }
): number {
  assertNonNegativeSafePaise(subtotalPaise, 'subtotalPaise');
  const flat = Math.max(0, Math.trunc(settings.shipping_flat_paise || 0));
  const threshold = Math.max(0, Math.trunc(settings.free_shipping_threshold_paise || 0));

  if (flat === 0) return 0;
  if (threshold > 0 && subtotalPaise >= threshold) return 0;
  return assertNonNegativeSafePaise(flat, 'shippingPaise');
}

/**
 * Formats integer paise for INR display without floating-point accumulation bugs.
 * Whole-rupee totals render cleanly without trailing ".00" by default.
 */
export function formatPaiseINR(
  paise: number,
  options?: { alwaysShowDecimals?: boolean }
): string {
  assertNonNegativeSafePaise(paise, 'paise');
  const wholeRupees = Math.floor(paise / 100);
  const remPaise = paise % 100;
  const formattedWhole = wholeRupees.toLocaleString('en-IN');

  if (remPaise === 0 && !options?.alwaysShowDecimals) {
    return `₹${formattedWhole}`;
  }
  return `₹${formattedWhole}.${String(remPaise).padStart(2, '0')}`;
}
