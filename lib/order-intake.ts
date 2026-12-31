import {
  rupeesToPaise,
  paiseToWholeRupees,
  multiplyUnitPaise,
  computeShippingPaise,
} from './money.ts';
import type { PaymentMethod } from './payment-methods.ts';

export interface OrderAddressInput {
  name: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
}

export interface OrderItemInput {
  slug: string;
  quantity: number;
}

export interface CatalogueProductRecord {
  id?: string;
  slug: string;
  name: string;
  price: number; // products.price stays in whole rupees; converted at boundary via rupeesToPaise()
  mrp?: number; // products.mrp stays in whole rupees; converted at boundary via rupeesToPaise()
  hsnCode?: string;
  isActive?: boolean;
  inStock: boolean;
  stockQuantity?: number;
}

export interface ExistingOrderRecord {
  id: string;
  razorpay_order_id: string | null;
  total: number;
  total_paise?: number | null;
}

export interface OrderInsertRecord {
  id: string;
  user_id: string;
  // Legacy synced fields (deprecated in Phase 3A)
  status: 'pending';
  subtotal: number;
  shipping: number;
  total: number;
  // Phase 3A authoritative paise & 3-axis status columns
  subtotal_paise: number;
  discount_paise: number;
  shipping_paise: number;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  payment_status: 'pending';
  approval_status: 'pending';
  fulfilment_status: 'not_started';
  coupon_snapshot: null;
  place_of_supply_state: string;
  address_snapshot: OrderAddressInput;
  razorpay_order_id: string | null;
  idempotency_key: string | null;
}

export interface OrderItemInsertRecord {
  order_id: string;
  product_id?: string | null;
  product_slug: string;
  product_name: string;
  quantity: number;
  hsn_code: string | null;
  gst_rate_at_purchase: null; // TODO (Phase 3B): populate only after tax_verified = true
  // Legacy synced fields (deprecated in Phase 3A)
  unit_price: number;
  tax_rate: null;
  taxable_amount: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  // Phase 3A authoritative paise snapshot columns
  mrp_paise: number;
  unit_price_paise: number;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  line_total_paise: number;
}

export interface ShippingSettings {
  shipping_flat_paise: number;
  free_shipping_threshold_paise: number;
}

export interface OrderIntakeDeps {
  isProduction: boolean;
  /** True only when NODE_ENV === 'development' && !process.env.VERCEL */
  allowDevMockGateway?: boolean;
  /** Driven by PAYMENT_METHODS env config (defaults to false — online only) */
  codEnabled?: boolean;
  /** Shipping rules read server-side from public.app_settings */
  shippingSettings?: ShippingSettings;
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  catalogue: {
    getProductBySlug(slug: string): Promise<CatalogueProductRecord | undefined>;
  };
  orders: {
    findByIdempotencyKey(key: string, userId: string): Promise<ExistingOrderRecord | null>;
    insertOrder(record: OrderInsertRecord): Promise<{ error: unknown | null }>;
    insertOrderItems(records: OrderItemInsertRecord[]): Promise<{ error: unknown | null }>;
  };
  payments: {
    createGatewayOrder(input: {
      amountPaise: number;
      currency: 'INR';
      receipt: string;
    }): Promise<{ ok: true; id: string } | { ok: false; error: string }>;
  };
  stock: {
    decrementStock(items: Array<{ slug: string; quantity: number }>): Promise<void>;
  };
  mailer: {
    sendOrderConfirmation(payload: {
      toEmail: string;
      orderId: string;
      customerName: string;
      items: Array<{ name: string; quantity: number; price: number }>;
      total: number;
      address: OrderAddressInput;
    }): Promise<void>;
  };
}

export interface CreateOrderInput {
  userId: string;
  userEmail?: string | null;
  items: OrderItemInput[];
  address: OrderAddressInput;
  paymentMethod: PaymentMethod;
  idempotencyKey?: string;
}

export interface CreateOrderSuccessData {
  orderId: string;
  razorpayOrderId: string | null;
  amount: number; // integer paise
  currency: 'INR';
  subtotalPaise?: number;
  shippingPaise?: number;
  totalPaise?: number;
  subtotal?: number; // legacy rupee convenience
  discount?: number;
  total?: number;
  keyId?: string;
  isCod: boolean;
}

export type CreateOrderResult =
  | { ok: true; status: 200; data: CreateOrderSuccessData }
  | { ok: false; status: 400 | 409 | 500 | 503; error: string };

/**
 * Deep Order Intake module (Phase 3A).
 * - Prices, active flag, HSN, MRP, and stock come strictly from the database.
 * - Shipping is computed server-side from app_settings in integer paise.
 * - GST and coupons are deliberately NOT computed/stored yet (left 0 / null — TODO Phase 3B).
 * - COD is refused unless PAYMENT_METHODS explicitly includes "cod".
 * - Missing Razorpay credentials return 503 with zero DB order created (mock path allowed
 *   ONLY when NODE_ENV === 'development' && !process.env.VERCEL).
 */
export async function createOrder(
  input: CreateOrderInput,
  deps: OrderIntakeDeps
): Promise<CreateOrderResult> {
  const { userId, userEmail, items, address, paymentMethod, idempotencyKey } = input;

  // 0. Enforce PAYMENT_METHODS config on server
  if (paymentMethod === 'cod' && !deps.codEnabled) {
    return {
      ok: false,
      status: 400,
      error: 'Cash on Delivery is not available right now. Please pay online.',
    };
  }

  const rzpKey = deps.razorpayKeyId?.trim();
  const rzpSecret = deps.razorpayKeySecret?.trim();
  const hasValidRzpCreds = Boolean(
    rzpKey &&
      rzpSecret &&
      !rzpKey.includes('placeholder') &&
      !rzpSecret.includes('placeholder')
  );
  const canMockGateway = Boolean(deps.allowDevMockGateway && !deps.isProduction);

  // 1. Idempotency replay derives payment mode from stored order state
  if (idempotencyKey) {
    const existingOrder = await deps.orders.findByIdempotencyKey(idempotencyKey, userId);
    if (existingOrder) {
      const existingIsCod = !existingOrder.razorpay_order_id;
      if (!existingIsCod && !hasValidRzpCreds && !canMockGateway) {
        return {
          ok: false,
          status: 503,
          error: 'Online payments are temporarily unavailable. Please try again later.',
        };
      }
      const existingPaise =
        typeof existingOrder.total_paise === 'number' && existingOrder.total_paise > 0
          ? existingOrder.total_paise
          : rupeesToPaise(existingOrder.total);

      return {
        ok: true,
        status: 200,
        data: {
          orderId: existingOrder.id,
          razorpayOrderId: existingOrder.razorpay_order_id,
          amount: existingPaise,
          totalPaise: existingPaise,
          currency: 'INR',
          keyId: existingIsCod ? undefined : rzpKey,
          isCod: existingIsCod,
        },
      };
    }
  }

  // 2. Fail closed BEFORE creating any DB order when online gateway keys are absent
  if (paymentMethod === 'online' && !hasValidRzpCreds && !canMockGateway) {
    return {
      ok: false,
      status: 503,
      error: 'Online payments are temporarily unavailable. Please try again later.',
    };
  }

  // 3. Authoritative server-side pricing (converted rupee -> integer paise at boundary) & stock check
  let subtotalPaise = 0;
  const requestedQtyBySlug = new Map<string, number>();
  const productCache = new Map<string, CatalogueProductRecord>();
  const validatedItems: Array<{
    productId: string | null;
    slug: string;
    name: string;
    unitPricePaise: number;
    mrpPaise: number;
    hsnCode: string | null;
    quantity: number;
    lineTotalPaise: number;
  }> = [];

  for (const item of items) {
    let product = productCache.get(item.slug);
    if (!product) {
      product = await deps.catalogue.getProductBySlug(item.slug);
      if (!product || product.isActive === false || !product.inStock) {
        return {
          ok: false,
          status: 400,
          error: `Product not available for purchase: ${item.slug}`,
        };
      }
      productCache.set(item.slug, product);
    }

    const totalRequested = (requestedQtyBySlug.get(product.slug) ?? 0) + item.quantity;
    if (product.stockQuantity !== undefined && totalRequested > product.stockQuantity) {
      return {
        ok: false,
        status: 409,
        error: `Only ${product.stockQuantity} unit${product.stockQuantity === 1 ? '' : 's'} left in stock for ${product.name}.`,
      };
    }
    requestedQtyBySlug.set(product.slug, totalRequested);

    // Boundary conversion: products.price & mrp are stored in whole rupees for now
    const unitPricePaise = rupeesToPaise(product.price);
    const mrpPaise = rupeesToPaise(product.mrp != null ? product.mrp : product.price);
    const lineTotalPaise = multiplyUnitPaise(unitPricePaise, item.quantity);

    subtotalPaise += lineTotalPaise;
    validatedItems.push({
      productId: product.id ?? null,
      slug: product.slug,
      name: product.name,
      unitPricePaise,
      mrpPaise,
      hsnCode: product.hsnCode?.trim() || null,
      quantity: item.quantity,
      lineTotalPaise,
    });
  }

  // 4. Server-side shipping from app_settings.
  // TODO (Phase 3B): Compute GST (CGST/SGST/IGST) only after tax_verified = true and apply coupons.
  const shippingSettings = deps.shippingSettings ?? {
    shipping_flat_paise: 0,
    free_shipping_threshold_paise: 0,
  };
  const shippingPaise = computeShippingPaise(subtotalPaise, shippingSettings);
  const discountPaise = 0; // TODO (Phase 3B): coupon discount
  const totalPaise = Math.max(0, subtotalPaise - discountPaise + shippingPaise);

  const legacySubtotal = paiseToWholeRupees(subtotalPaise);
  const legacyShipping = paiseToWholeRupees(shippingPaise);
  const legacyTotal = paiseToWholeRupees(totalPaise);

  const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  const orderId = `DRRIA-${Date.now().toString(36).toUpperCase()}-${randomSuffix}`;

  // 5. Gateway order creation (fail closed unless explicitly in local non-Vercel dev mock mode)
  let razorpayOrderId: string | null = null;
  if (paymentMethod === 'online') {
    if (!hasValidRzpCreds) {
      // Only reachable when canMockGateway === true (NODE_ENV === 'development' && !VERCEL)
      razorpayOrderId = `order_dev_${Math.random().toString(36).substring(2, 12)}`;
    } else {
      const gatewayResult = await deps.payments.createGatewayOrder({
        amountPaise: totalPaise,
        currency: 'INR',
        receipt: orderId,
      });

      if (!gatewayResult.ok) {
        return {
          ok: false,
          status: 503,
          error: 'Could not initialize payment with our payment gateway. Please try again.',
        };
      }
      razorpayOrderId = gatewayResult.id;
    }
  }

  // 6. Persist order and item snapshots before ANY side effects (fail closed on DB errors)
  const { error: orderError } = await deps.orders.insertOrder({
    id: orderId,
    user_id: userId,
    status: 'pending',
    subtotal: legacySubtotal,
    shipping: legacyShipping,
    total: legacyTotal,
    subtotal_paise: subtotalPaise,
    discount_paise: 0,
    shipping_paise: shippingPaise,
    taxable_paise: 0, // TODO (Phase 3B)
    cgst_paise: 0, // TODO (Phase 3B)
    sgst_paise: 0, // TODO (Phase 3B)
    igst_paise: 0, // TODO (Phase 3B)
    total_paise: totalPaise,
    payment_status: 'pending',
    approval_status: 'pending',
    fulfilment_status: 'not_started',
    coupon_snapshot: null, // TODO (Phase 3B)
    place_of_supply_state: address.state.trim(),
    address_snapshot: address,
    razorpay_order_id: razorpayOrderId,
    idempotency_key: idempotencyKey || null,
  });

  if (orderError) {
    console.error('[Order Intake] Database order insert failed:', orderError);
    return {
      ok: false,
      status: 500,
      error: 'Unable to save your order right now. Please try again.',
    };
  }

  const itemsToInsert: OrderItemInsertRecord[] = validatedItems.map((item) => ({
    order_id: orderId,
    product_id: item.productId,
    product_slug: item.slug,
    product_name: item.name,
    quantity: item.quantity,
    hsn_code: item.hsnCode,
    gst_rate_at_purchase: null, // TODO (Phase 3B): populate only after tax verification
    // Legacy rupee snapshot columns (deprecated)
    unit_price: paiseToWholeRupees(item.unitPricePaise),
    tax_rate: null,
    taxable_amount: 0,
    tax_amount: 0,
    discount_amount: 0,
    total_amount: paiseToWholeRupees(item.lineTotalPaise),
    // Authoritative integer-paise snapshot columns
    mrp_paise: item.mrpPaise,
    unit_price_paise: item.unitPricePaise,
    taxable_paise: 0, // TODO (Phase 3B)
    cgst_paise: 0, // TODO (Phase 3B)
    sgst_paise: 0, // TODO (Phase 3B)
    igst_paise: 0, // TODO (Phase 3B)
    line_total_paise: item.lineTotalPaise,
  }));

  const { error: itemsError } = await deps.orders.insertOrderItems(itemsToInsert);
  if (itemsError) {
    console.error('[Order Intake] Database order items insert failed:', itemsError);
    return {
      ok: false,
      status: 500,
      error: 'Unable to save your order items right now. Please try again.',
    };
  }

  // 7. COD immediate side effects (only reachable when PAYMENT_METHODS includes "cod")
  // TODO (pending client decision): confirm COD approval workflow and RTO/refund policy.
  if (paymentMethod === 'cod') {
    try {
      await deps.stock.decrementStock(
        validatedItems.map((i) => ({ slug: i.slug, quantity: i.quantity }))
      );
    } catch (stockErr) {
      console.warn('[Order Intake] COD stock decrement warning:', stockErr);
    }

    if (userEmail) {
      try {
        await deps.mailer.sendOrderConfirmation({
          toEmail: userEmail,
          orderId,
          customerName: address.name,
          items: validatedItems.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            price: paiseToWholeRupees(i.unitPricePaise),
          })),
          total: legacyTotal,
          address,
        });
      } catch (err) {
        console.error('[Order Intake] COD email dispatch error:', err);
      }
    }
  }

  return {
    ok: true,
    status: 200,
    data: {
      orderId,
      razorpayOrderId,
      amount: totalPaise,
      currency: 'INR',
      subtotalPaise,
      shippingPaise,
      totalPaise,
      subtotal: legacySubtotal,
      discount: 0,
      total: legacyTotal,
      keyId: paymentMethod === 'cod' ? undefined : rzpKey,
      isCod: paymentMethod === 'cod',
    },
  };
}
