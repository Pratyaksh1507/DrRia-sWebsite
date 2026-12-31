export const RAZORPAY_UNAVAILABLE_MESSAGE = 'Online payment is not available right now';

export interface RazorpayOptions {
  amount: number; // in INR
  orderId?: string;
  name: string;
  email: string;
  contact: string;
  description: string;
  onSuccess: (response: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }) => void;
  onFailure: (error: unknown) => void;
}

/**
 * Resolves the public Razorpay Key ID without ever falling back to a placeholder.
 * Throws a clear error when missing, empty, or set to a placeholder string.
 */
export function resolvePublicRazorpayKeyId(
  rawKeyId: string | undefined = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID
): string {
  const trimmed = rawKeyId?.trim();
  if (!trimmed || trimmed === 'rzp_test_placeholder' || trimmed.includes('placeholder')) {
    throw new Error(RAZORPAY_UNAVAILABLE_MESSAGE);
  }
  return trimmed;
}

// Load script ONLY when called (strictly on user Pay click)
export function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if ((window as unknown as { Razorpay?: unknown }).Razorpay) return resolve(true);

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export async function processRazorpayPayment({
  amount,
  orderId,
  name,
  email,
  contact,
  description,
  onSuccess,
  onFailure,
}: RazorpayOptions) {
  // Validate key BEFORE loading the SDK or opening Razorpay
  const keyId = resolvePublicRazorpayKeyId();

  const isLoaded = await loadRazorpayScript();
  if (!isLoaded) {
    onFailure(new Error('Failed to load Razorpay checkout SDK. Please try WhatsApp checkout or reload.'));
    return;
  }

  const options: Record<string, unknown> = {
    key: keyId,
    amount: Math.round(amount * 100), // paise
    currency: 'INR',
    name: "Dr Ria's",
    description,
    image: '/brand/dr-rias-logo.png',
    prefill: {
      name,
      email,
      contact,
    },
    theme: {
      color: '#5C3D1E',
    },
    handler: onSuccess,
    modal: {
      ondismiss: () => {
        onFailure(new Error('Payment window closed.'));
      },
    },
  };

  if (orderId) {
    options.order_id = orderId;
  }

  const RazorpayCtor = (window as unknown as {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
  }).Razorpay;
  if (!RazorpayCtor) {
    throw new Error(RAZORPAY_UNAVAILABLE_MESSAGE);
  }

  const rzp = new RazorpayCtor(options);
  rzp.open();
}
