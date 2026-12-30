/**
 * Order Confirmation Email Delivery (Resend adapter)
 * HTML generation and escaping live in lib/email-template.ts.
 */
import { renderOrderConfirmationEmail, type OrderEmailPayload } from './email-template';

export async function sendOrderConfirmationEmail(params: OrderEmailPayload) {
  const { toEmail, orderId } = params;
  const resendApiKey = process.env.RESEND_API_KEY || process.env.EMAIL_PROVIDER_API_KEY;
  const { subject, html } = renderOrderConfirmationEmail(params);

  if (!resendApiKey || resendApiKey.includes('placeholder')) {
    console.log(`[Email Mock] Order confirmation email prepared for: ${toEmail} (Order #${orderId})`);
    return { success: true, simulated: true };
  }

  try {
    const fromAddress = process.env.EMAIL_FROM || 'orders@drrias.in';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({
        from: `Dr Ria's <${fromAddress}>`,
        to: [toEmail],
        subject,
        html,
      }),
    });

    if (!res.ok) {
      const err = await res.json();
      console.error('[Resend Error]', err);
      return { success: false, error: err };
    }

    const data = await res.json();
    return { success: true, id: data.id };
  } catch (error) {
    console.error('[Email Send Error]', error);
    return { success: false, error };
  }
}
