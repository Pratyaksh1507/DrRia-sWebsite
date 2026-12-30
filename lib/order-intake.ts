import { calculateGstBreakdown } from './gst.ts';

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
  slug: string;
  name: string;
  price: number;
  isActive?: boolean;
  inStock: boolean;
  stockQuantity?: number;
}

export interface CouponRecord {
  id: string;
  code: string;
  discount_type: 'percentage' | 'flat';
  discount_value: number;
  min_order_value: number;
  max_discount: number | null;
  usage_limit: number | null;
  times_used: number;
  is_active: boolean;
  starts_at: string;
  expires_at: string | null;
}

export interface ExistingOrderRecord {
  id: string;
  razorpay_order_id: string | null;
  total: number;
}

export interface OrderInsertRecord {
  id: string;
  user_id: string;
  status: 'pending';
  subtotal: number;
  shipping: number;
  total: number;
  address_snapshot: OrderAddressInput;
  razorpay_order_id: string | null;
  idempotency_key: string | null;
}

export interface OrderItemInsertRecord {
  order_id: string;
  product_slug: string;
  product_name: string;
  unit_price: number;
  quantity: number;
  tax_rate: number;
  hsn_code: string;
  taxable_amount: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
}

export interface OrderIntakeDeps {
  isProduction: boolean;
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  catalogue: {
    getProductBySlug(slug: string): Promise<CatalogueProductRecord | undefined>;
  };
  orders: {
    findByIdempotencyKey(key: string, userId: string): Promise<ExistingOrderRecord | null>;
    insertOrder(record: OrderInsertRecord): Promise<{ error: unknown | null }>;
    insertOrderItems(records: OrderItemInsertRecord[]): Promise<{ error: unknown | null }>;
    findActiveCoupon(code: string): Promise<CouponRecord | null>;
    hasUserRedeemedCoupon(couponId: string, userId: string): Promise<boolean>;
    recordCouponRedemption(input: {
      couponId: string;
      orderId: string;
      userId: string;
      discountAmount: number;
      currentTimesUsed: number;
    }): Promise<void>;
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
  paymentMethod: 'online' | 'cod';
  idempotencyKey?: string;
  couponCode?: string;
}

export interface CreateOrderSuccessData {
  orderId: string;
  razorpayOrderId: string | null;
  amount: number;
  currency: 'INR';
  subtotal?: number;
  discount?: number;
  total?: number;
  keyId?: string;
  isCod: boolean;
}

export type CreateOrderResult =
  | { ok: true; status: 200; data: CreateOrderSuccessData }
  | { ok: false; status: 400 | 409 | 500 | 503; error: string };

/**
 * Deep Order Intake module.
 * Enforces authoritative pricing, aggregate stock checks, production fail-closed
 * payment gateway handling, durable persistence before side effects, and
 * non-exhaustion of coupons on pending unpaid online orders.
 */
export async function createOrder(
  input: CreateOrderInput,
  deps: OrderIntakeDeps
): Promise<CreateOrderResult> {
  const { userId, userEmail, items, address, paymentMethod, idempotencyKey, couponCode } = input;
  const rzpKey = deps.razorpayKeyId;
  const rzpSecret = deps.razorpayKeySecret;
  const hasValidRzpCreds = Boolean(
    rzpKey &&
      rzpSecret &&
      !rzpKey.includes('placeholder') &&
      !rzpSecret.includes('placeholder')
  );

  // 1. Idempotency replay derives payment mode from stored order state
  if (idempotencyKey) {
    const existingOrder = await deps.orders.findByIdempotencyKey(idempotencyKey, userId);
    if (existingOrder) {
      const existingIsCod = !existingOrder.razorpay_order_id;
      if (!existingIsCod && deps.isProduction && (!rzpKey || rzpKey.includes('placeholder'))) {
        return {
          ok: false,
          status: 503,
          error: 'Payment gateway configuration is temporarily unavailable.',
        };
      }
      return {
        ok: true,
        status: 200,
        data: {
          orderId: existingOrder.id,
          razorpayOrderId: existingOrder.razorpay_order_id,
          amount: existingOrder.total * 100,
          currency: 'INR',
          keyId: existingIsCod ? undefined : rzpKey || 'rzp_test_placeholder',
          isCod: existingIsCod,
        },
      };
    }
  }

  // 2. Authoritative server-side pricing and aggregate stock validation
  let subtotal = 0;
  const requestedQtyBySlug = new Map<string, number>();
  const productCache = new Map<string, CatalogueProductRecord>();
  const validatedItems: Array<{
    slug: string;
    name: string;
    unitPrice: number;
    quantity: number;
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

    subtotal += product.price * item.quantity;
    validatedItems.push({
      slug: product.slug,
      name: product.name,
      unitPrice: product.price,
      quantity: item.quantity,
    });
  }

  // 3. Authoritative coupon validation (discount computed here; unpaid online orders do NOT consume usage)
  let discountAmount = 0;
  let appliedCoupon: CouponRecord | null = null;

  if (couponCode && couponCode.trim()) {
    try {
      const coupon = await deps.orders.findActiveCoupon(couponCode.trim());
      const now = new Date();
      if (
        coupon &&
        (!coupon.starts_at || new Date(coupon.starts_at) <= now) &&
        (!coupon.expires_at || new Date(coupon.expires_at) >= now) &&
        (!coupon.usage_limit || coupon.times_used < coupon.usage_limit) &&
        (!coupon.min_order_value || subtotal >= coupon.min_order_value)
      ) {
        const alreadyUsed = await deps.orders.hasUserRedeemedCoupon(coupon.id, userId);
        if (!alreadyUsed) {
          if (coupon.discount_type === 'percentage') {
            discountAmount = Math.round((subtotal * coupon.discount_value) / 100);
            if (coupon.max_discount && discountAmount > coupon.max_discount) {
              discountAmount = coupon.max_discount;
            }
          } else {
            discountAmount = Math.min(coupon.discount_value, subtotal);
          }
          appliedCoupon = coupon;
        }
      }
    } catch (couponErr) {
      console.warn('[Order Intake] Coupon validation warning:', couponErr);
    }
  }

  const shipping = 0;
  const total = Math.max(0, subtotal - discountAmount + shipping);
  const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  const orderId = `DRRIA-${Date.now().toString(36).toUpperCase()}-${randomSuffix}`;

  // 4. Gateway order creation (fail closed in production)
  let razorpayOrderId: string | null = null;
  if (paymentMethod === 'online') {
    if (!hasValidRzpCreds) {
      if (deps.isProduction) {
        return {
          ok: false,
          status: 503,
          error: 'Online payments are temporarily unavailable. Please try again later.',
        };
      }
      razorpayOrderId = `order_${Math.random().toString(36).substring(2, 12)}`;
    } else {
      const gatewayResult = await deps.payments.createGatewayOrder({
        amountPaise: total * 100,
        currency: 'INR',
        receipt: orderId,
      });

      if (!gatewayResult.ok) {
        if (deps.isProduction) {
          return {
            ok: false,
            status: 503,
            error: 'Could not initialize payment with our payment gateway. Please try again.',
          };
        }
        razorpayOrderId = `order_${Math.random().toString(36).substring(2, 12)}`;
      } else {
        razorpayOrderId = gatewayResult.id;
      }
    }
  }

  // 5. Persist order and items before ANY side effects (fail closed on DB errors)
  const { error: orderError } = await deps.orders.insertOrder({
    id: orderId,
    user_id: userId,
    status: 'pending',
    subtotal,
    shipping,
    total,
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

  const itemsToInsert: OrderItemInsertRecord[] = validatedItems.map((item) => {
    const itemGross = item.unitPrice * item.quantity;
    const gst = calculateGstBreakdown(itemGross, address.state);
    return {
      order_id: orderId,
      product_slug: item.slug,
      product_name: item.name,
      unit_price: item.unitPrice,
      quantity: item.quantity,
      tax_rate: gst.ratePercent,
      hsn_code: gst.hsnCode,
      taxable_amount: Math.round(gst.taxableAmount),
      tax_amount: Math.round(gst.totalTax),
      discount_amount: 0,
      total_amount: itemGross,
    };
  });

  const { error: itemsError } = await deps.orders.insertOrderItems(itemsToInsert);
  if (itemsError) {
    console.error('[Order Intake] Database order items insert failed:', itemsError);
    return {
      ok: false,
      status: 500,
      error: 'Unable to save your order items right now. Please try again.',
    };
  }

  // 6. Side effects only after durable persistence.
  // Pending online orders must NOT consume coupon limits before payment verification/capture.
  if (paymentMethod === 'cod') {
    if (appliedCoupon && discountAmount > 0) {
      try {
        await deps.orders.recordCouponRedemption({
          couponId: appliedCoupon.id,
          orderId,
          userId,
          discountAmount,
          currentTimesUsed: appliedCoupon.times_used || 0,
        });
      } catch (redemptionErr) {
        console.warn('[Order Intake] COD coupon redemption warning:', redemptionErr);
      }
    }

    try {
      await deps.stock.decrementStock(
        validatedItems.map((i) => ({ slug: i.slug, quantity: i.quantity }))
      );
    } catch (stockErr) {
      console.warn('[Order Intake] COD stock decrement warning:', stockErr);
    }

    if (userEmail) {
      deps.mailer
        .sendOrderConfirmation({
          toEmail: userEmail,
          orderId,
          customerName: address.name,
          items: validatedItems.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            price: i.unitPrice,
          })),
          total,
          address,
        })
        .catch((err) => console.error('[Order Intake] COD email dispatch error:', err));
    }
  }

  return {
    ok: true,
    status: 200,
    data: {
      orderId,
      razorpayOrderId,
      amount: total * 100,
      currency: 'INR',
      subtotal,
      discount: discountAmount,
      total,
      keyId: paymentMethod === 'cod' ? undefined : rzpKey || 'rzp_test_placeholder',
      isCod: paymentMethod === 'cod',
    },
  };
}
