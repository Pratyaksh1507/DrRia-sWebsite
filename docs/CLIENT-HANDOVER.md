# 📋 Dr Ria's E-Commerce Platform — Client Handover Guide

Welcome to the **Dr Ria's** e-commerce platform. This document is a plain-language, step-by-step handover guide designed to help you connect your own production service credentials (database, payments, emails, and logins).

---

## ⚡ Quick Start Summary

All external services are connected via environment variables. The codebase is designed to run gracefully even before you connect your keys:
- Unconfigured login methods display an amber **"Not configured yet"** badge instead of breaking.
- Checkout automatically offers the **"Order via WhatsApp"** concierge button as an instant fallback.
- You can check which services are live at any time by visiting:
  👉 **`https://drrias.in/api/health`** (or `http://localhost:3000/api/health`)

---

## 🔑 Complete Environment Variables Reference

Below is the complete, authoritative list of environment variables required for production and preview deployments on Vercel:

| Environment Variable | Required / Optional | Scope | Sensitive in Vercel | Purpose & Value Format |
|---|---|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Optional | Production & Preview | No | Canonical website URL (e.g., `https://drrias.in`). Used for metadata, OpenGraph, sitemap, and auth callbacks. |
| `NEXT_PUBLIC_SUPABASE_URL` | **Required** | Production & Preview | No | Supabase project URL (`https://<project-ref>.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | **Required** | Production & Preview | No | Supabase public API key (starts with `sb_publishable_...` or legacy `eyJ...`). Safe for browser, enforces RLS. |
| `SUPABASE_SECRET_KEY` | **Required** | Production & Preview | **YES** | Supabase service-role secret key (starts with `sb_secret_...` or legacy `eyJ...`). Used strictly server-side for webhooks, audit logs, and admin actions. |
| `DATABASE_URL` | **Required** | Production & Preview | **YES** | Supabase Transaction Pooler connection string (`port 6543`). Direct database connection used only after admin authentication. |
| `ADMIN_COOKIE_SECRET` | **Required** | Production & Preview | **YES** | Random cryptographic HMAC signing secret for admin session cookies. Generate per environment using `openssl rand -base64 48`. |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | **Required** | Production & Preview | No | Razorpay Key ID for customer checkout modal (starts with `rzp_live_` or `rzp_test_`). |
| `RAZORPAY_KEY_ID` | Optional | Production & Preview | **YES** | Server-side Razorpay Key ID fallback (resolved via `getRazorpayKeyId()`). |
| `RAZORPAY_KEY_SECRET` | **Required** | Production & Preview | **YES** | Razorpay API Secret for cryptographic signature verification and server-side payment verification. |
| `RAZORPAY_WEBHOOK_SECRET` | **Required** | Production & Preview | **YES** | Webhook passphrase configured in Razorpay Dashboard for asynchronous order payment confirmations. |
| `RESEND_API_KEY` | Recommended | Production & Preview | **YES** | Resend API key (`re_...`) for automated customer order receipt emails. |
| `EMAIL_FROM` | Optional | Production & Preview | No | Sender address for transaction emails (e.g., `Dr Ria's <orders@drrias.in>`). |
| `GOOGLE_CLIENT_ID` | Optional | Production & Preview | No | Google Cloud OAuth Client ID for one-click customer sign-in. |
| `GOOGLE_CLIENT_SECRET` | Optional | Production & Preview | **YES** | Google Cloud OAuth Client Secret. |
| `SMS_PROVIDER` | Optional | Production & Preview | No | `msg91` or `twilio` (when TRAI DLT registration is complete). |
| `SMS_API_KEY` | Optional | Production & Preview | **YES** | API key from SMS gateway. |
| `SMS_SENDER_ID` | Optional | Production & Preview | No | 6-character approved DLT Header (e.g. `DRRIAS`). |
| `SMS_DLT_TEMPLATE_ID` | Optional | Production & Preview | No | DLT Content Template ID for OTP SMS. |
| `HEALTH_CHECK_SECRET` | Optional | Production & Preview | **YES** | Optional secret bearer token to restrict `/api/health` access. |

---

## 📑 Step-by-Step Configuration Guide

```
[ ] 1. Supabase (Database, Auth, Pooler & Secret Keys)
[ ] 2. Admin Security (ADMIN_COOKIE_SECRET)
[ ] 3. Razorpay (Payment Gateway & Webhook)
[ ] 4. Resend (Order Confirmation Receipts)
[ ] 5. Google OAuth 2.0 (Optional One-Click Login)
[ ] 6. SMS Gateway (Optional TRAI DLT Mobile OTP)
```

---

### Step 1: Supabase (Database, Auth & Pooler)
**Estimated time:** 5 minutes

Supabase provides the encrypted customer account database, saved addresses, order history, server cart persistence, and product catalogue.

1. **Retrieve API credentials:**
   - In your Supabase project dashboard, navigate to **Project Settings** (gear icon) -> **API**.
   - Copy the following values:
     ```env
     NEXT_PUBLIC_SUPABASE_URL=https://xhjkczndewkocqwsebry.supabase.co
     NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
     SUPABASE_SECRET_KEY=sb_secret_...
     ```
   > ⚠️ **Security Alert:** `SUPABASE_SECRET_KEY` is a confidential master key. Mark it as **Sensitive** in Vercel and never expose it in client code.

2. **Retrieve the Transaction Pooler Connection String (`DATABASE_URL`):**
   - In Supabase dashboard, navigate to **Project Settings** -> **Database**.
   - Under **Connection string**, select the **Transaction** pooler mode (port `6543`).
   - Copy the URI string:
     ```env
     DATABASE_URL=postgresql://postgres.xhjkczndewkocqwsebry:[YOUR-PASSWORD]@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?sslmode=require
     ```
   > 💡 **Important:** The transaction pooler is essential for serverless platforms like Vercel to avoid connection pool exhaustion.

3. **TLS / SSL Certificate Verification (`DATABASE_SSL_CA` — Proposed):**
   - `lib/db.ts` keeps TLS certificate verification **strictly enabled** (`rejectUnauthorized: true`) for every non-localhost connection (only `localhost` / `127.0.0.1` skips TLS; `DATABASE_SSL_ALLOW_SELF_SIGNED=true` is an emergency opt-out and should remain unset in production).
   - Because Supabase's pooler uses a Supabase-issued root certificate chain (**Supabase Root 2021 CA** / Prod CA) that may not be present in Node.js's default Mozilla trust bundle, download the **SSL Certificate** (`prod-ca-2021.crt`) from **Supabase Dashboard -> Project Settings -> Database -> SSL Configuration**.
   - Proposed env var to wire into `lib/db.ts` when needed on strict TLS hosts (without disabling `rejectUnauthorized`):
     - `DATABASE_SSL_CA` (Sensitive in Vercel, Production & Preview): full PEM contents (or base64-encoded PEM decoded server-side) passed as `ssl: { rejectUnauthorized: true, ca: decodedCa }`.
     - Alternative runtime option on Node.js without code changes: set `NODE_EXTRA_CA_CERTS` to the mounted CA file path.
   - **Never** set `ssl: { rejectUnauthorized: false }` in production as a permanent workaround.

---

### Step 2: Admin Security (`ADMIN_COOKIE_SECRET`)
**Estimated time:** 1 minute

The admin dashboard uses signed, tamper-proof session cookies to enforce the 30-minute inactivity timeout and 10-minute MFA step-up freshness.

1. **Generate a random secret for each environment:**
   Run this command in your terminal:
   ```bash
   openssl rand -base64 48
   ```
2. **Set in Vercel:**
   - Add `ADMIN_COOKIE_SECRET` to Vercel Environment Variables.
   - Check **Production** and **Preview** scopes (generate a distinct secret for each).
   - Mark as **Sensitive**.
   - ⚠️ **Never reuse `SUPABASE_SECRET_KEY` as this value.**

---

### Step 3: Razorpay (Payment Gateway & Webhooks)
**Estimated time:** 10 minutes

Handles all online checkout transactions (UPI, RuPay, cards, netbanking) with PCI-DSS compliance.

1. **Log in to Razorpay:**
   - Visit [https://dashboard.razorpay.com](https://dashboard.razorpay.com).
   - Ensure your account is in **Live Mode** (or **Test Mode** for testing).
2. **Generate API Keys:**
   - Navigate to **Settings** -> **API Keys** -> click **Generate Key**.
   - Copy the Key ID and Key Secret into Vercel:
     ```env
     NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_live_xxxxxxxx
     RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxx
     ```
3. **Configure Webhook (CRITICAL for background order fulfillment):**
   - In Razorpay Dashboard, go to **Settings** -> **Webhooks** -> **Add New Webhook**.
   - **Webhook URL:** `https://drrias.in/api/webhooks/razorpay`
   - **Secret:** Create a secure passphrase (e.g. generate with `openssl rand -hex 24`) and save it as:
     ```env
     RAZORPAY_WEBHOOK_SECRET=your_generated_webhook_passphrase
     ```
   - **Active Events (Select these 3):**
     - `order.paid`
     - `payment.captured`
     - `payment.failed`
   - Click **Save**.

---

### Step 4: Transactional Email (Resend)
**Estimated time:** 3 minutes

Sends instant HTML order confirmation receipts to customers.

1. Sign up at [https://resend.com](https://resend.com).
2. Add and verify your domain (e.g. `drrias.in`) following the DNS records provided by Resend.
3. In Resend -> **API Keys**, click **Create API Key**.
4. Add to Vercel:
   ```env
   RESEND_API_KEY=re_xxxxxxxxxxxxxxxx
   EMAIL_FROM=Dr Ria's <orders@drrias.in>
   ```

---

### Step 5: Google OAuth 2.0 (Optional One-Click Login)
**Estimated time:** 7 minutes

Allows customers to sign in with their Google account with one tap.

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a project named `Dr Rias Skincare`.
2. Configure **OAuth consent screen** (External, App Name: `Dr Ria's`).
3. Under **Credentials**, create an **OAuth 2.0 Client ID** (Web application).
4. Add **Authorized redirect URI**:
   `https://xhjkczndewkocqwsebry.supabase.co/auth/v1/callback`
5. Paste the Client ID and Client Secret into Supabase Dashboard -> **Authentication** -> **Providers** -> **Google** and toggle it **Enabled**.
6. Set in Vercel:
   ```env
   GOOGLE_CLIENT_ID=your_client_id.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=your_client_secret
   NEXT_PUBLIC_GOOGLE_AUTH_CONFIGURED=true
   ```

---

### Step 6: Indian Mobile OTP (+91) (Optional / TRAI DLT)
**Estimated time:** Variable (depends on telecom DLT approval)

Indian telecom regulations (TRAI) require registered business headers and approved DLT message templates before commercial transactional SMS can be transmitted.

1. Register your business on an approved DLT portal (e.g., Vilpower / Jio DLT / Airtel DLT).
2. Obtain an approved 6-character Header (e.g., `DRRIAS`) and Content Template ID for OTP verification:
   * Sample: `Your Dr Ria's verification code is {#var#}. Valid for 10 minutes.`
3. In Supabase Dashboard -> **Authentication** -> **Providers** -> **Phone**, configure your provider (MSG91 or Twilio).
4. Add to Vercel:
   ```env
   SMS_PROVIDER=msg91
   SMS_API_KEY=your_sms_api_key
   SMS_SENDER_ID=DRRIAS
   SMS_DLT_TEMPLATE_ID=1107xxxxxxxxxxx
   NEXT_PUBLIC_SMS_CONFIGURED=true
   ```

---

## 🔍 How to Verify Services with `/api/health`

Once you deploy your environment variables to Vercel (or `.env.local` locally), verify your setup by opening:

👉 **`https://drrias.in/api/health`**

You will receive an instant diagnostic report:
```json
{
  "status": "healthy",
  "timestamp": "2026-11-06T12:00:00.000Z",
  "environment": "production",
  "services": {
    "supabase": true,
    "supabaseServiceRole": true,
    "googleAuth": true,
    "sms": false,
    "email": true,
    "razorpay": true
  }
}
```
* If any service shows `false`, check that the corresponding environment variable has been entered without typos or trailing whitespace in your Vercel project settings.

---

## 📦 Product Catalogue Data Source

- **Authoritative Database Source**: All product specifications (prices, MRP, stock quantities, descriptions, key ingredients, benefits, how-to-use directions, precautions, and image galleries) are stored directly in Supabase PostgreSQL (`public.products`).
- **Dynamic Updates**: Changes made by the doctor via the Admin Dashboard (`/admin/products`) or SQL Editor take effect immediately on the live storefront.
- **Fail-Closed Protection**: In production with Supabase configured, if the database cannot be reached, the order creation and cart endpoints return HTTP 503 instead of falling back to stale or static prices.
- **Local Development Fallback**: `data/products.ts` is used strictly as an offline fallback when Supabase environment variables are completely absent (empty `.env`). Static data is never merged over database records when Supabase is connected.

---

## 🔒 Security Best Practices

1. **Never commit `.env.local` to Git**: It contains production passwords and secret keys.
2. **Mark Server Secrets as Sensitive in Vercel**: Ensure `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `ADMIN_COOKIE_SECRET`, and `RAZORPAY_KEY_SECRET` are never exposed to client bundles.
3. **Keep `ADMIN_COOKIE_SECRET` distinct**: Use different random secrets for Production and Preview environments.

---

## 🩺 How the Doctor Uses the Admin Dashboard

Sign in at **`https://drrias.in/admin/login`** with your admin email, password, and 6-digit authenticator code (Google Authenticator / Authy / Apple Passwords). For safety, the portal automatically signs out after 30 minutes of inactivity. Sensitive edits (prices, stock, coupons, settings, and signing out all devices) require a recent authenticator check — if prompted, click **Re-verify MFA** and enter your current 6-digit code.

### What Each Screen Does

- **Dashboard (`/admin`)**: Shows live counts of active and draft products, how many products are low on stock, and the 8 most recent admin actions. Orders and Paid Revenue show **“No orders yet”** until real customer orders exist.
- **Products (`/admin/products`)**: Full catalogue editor for names, prices, MRP, category, active/draft visibility, descriptions, ingredients, usage instructions, cautions, storage, manufacturer details, and image galleries.
- **Inventory (`/admin/inventory`)**: Shows current stock units for every product alongside its health status (Healthy, Low stock, or Out of stock). Every adjustment requires a written reason and is recorded in the movement log; stock can never drop below zero.
- **Coupons (`/admin/coupons`)**: Create, edit, activate, deactivate, or delete unused discount codes (percentage 1%–90% or flat ₹ amount, minimum order, max discount cap, total and per-customer caps, product restrictions, start/expiry dates, and first-order-only flag). Redemption counts are shown for each code. *(Note: coupons are managed here now and are not yet applied during storefront checkout.)*
- **Customers (`/admin/customers`)**: Read-only directory of customer accounts showing name, email, masked phone number, joined date, and last sign-in. Click **View** on any row to see saved delivery addresses (also with masked phone numbers). Bulk export is intentionally disabled to protect customer privacy.
- **Settings (`/admin/settings`)**: Manage flat shipping fee, free-shipping threshold (stored in paise with live rupee previews), support WhatsApp number, support email, and the internal low-stock alert threshold. Public-safe settings update the storefront cache automatically; every save records old and new values in the Audit log.
- **Audit log (`/admin/audit`)**: Read-only history of every change made in the admin portal, filterable by action name, entity type, and date range. Expand any entry to inspect old and new values (passwords, tokens, and secrets are automatically redacted).
- **Security (`/admin/security`)**: Displays your MFA enrollment and verification status (`AAL2`), last admin sign-in time, a **Sign out everywhere** button to revoke all active admin sessions across every device, and emergency account/MFA recovery steps.
- **Coming soon**: **Orders**, **Refunds**, and **Analytics** remain labeled *Coming soon* in the sidebar while checkout payment wiring is completed in the next phase.

### Common Day-to-Day Tasks

1. **Change a product price or description**
   - Open **Products**, find the product, and click **Edit**.
   - Update **Price**, **MRP**, text fields, or images, then click **Save Changes**.
   - If asked to re-verify MFA (required after 10 minutes), enter your 6-digit code and save again.
   - The updated price appears immediately on the storefront.

2. **Adjust stock when a new batch arrives (or bottles are damaged)**
   - Open **Inventory** and click **Adjust Stock** next to the product.
   - Enter a positive whole number to add units (e.g. `25`) or a negative whole number to subtract units (e.g. `-3`).
   - Type a short **Mandatory Reason** (e.g. `New batch #2026-12 received` or `Damaged during transit`).
   - Click **Save Adjustment**. The new stock level updates right away and a permanent line appears under **Recent Stock Movements**.

3. **Create, pause, or remove a coupon**
   - Open **Coupons** and click **Create Coupon**.
   - Enter an uppercase code (e.g. `GLOW15`), choose **Percentage (1%–90%)** or **Flat amount (₹)**, set limits and start/expiry dates, and optionally select specific products or **First order only**.
   - Click **Create Coupon**.
   - To stop a coupon temporarily, click **Deactivate** (you can click **Activate** later). Only unused coupons can be deleted — used coupons stay for record-keeping and can be deactivated instead.

4. **Update shipping rules, support contact, or low-stock alerts**
   - Open **Settings**.
   - Remember that shipping amounts are entered in **paise** (`100` paise = `₹1`, so `9900` = `₹99.00`; `0` = free shipping). Check the live rupee preview below each field before saving.
   - Update **Support WhatsApp Number**, **Support Email**, or **Low-Stock Threshold (units)** as needed.
   - Click **Save Settings**. If your last authenticator check was more than 15 minutes ago, complete the quick MFA check and save again.
