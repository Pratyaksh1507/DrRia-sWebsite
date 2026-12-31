# Glossary

Canonical terms for Dr Ria's e-commerce platform.

- **Published Product**: A row in `public.products` with `is_active = true` and `deleted_at IS NULL`. Visible on the storefront, eligible for cart and order intake.
- **Draft Product**: A row in `public.products` with `is_active = false` and `deleted_at IS NULL` (e.g., `gel-moisturizer` while populated with placeholder data). Visible only in Admin (`/admin/products`) or via `includeUnpublished: true`; never purchasable on the storefront.
- **Order**: A server-priced purchase record in `public.orders` with immutable GST snapshots in `public.order_items`. Created as `pending` during checkout; transitions to `paid` strictly via verified payment signature or webhook.
- **Order Intake**: The module that validates cart items, stock, authoritative catalogue prices, optional coupons, creates the `pending` order and gateway order, and returns checkout parameters. Fails closed if the catalogue, gateway, or order store fails.
- **Verified Buyer**: A customer who has an order for a given product in status `paid`, `processing`, `shipped`, or `delivered`. Marked with `verified_buyer = true` on their product review.
- **Customer Review**: A review record in `public.product_reviews` (one per user per product, scanned against CDSCO cosmetic compliance keywords). Non-buyers are currently permitted to submit reviews (`verified_buyer = false`), pending moderation if flagged.
- **Admin AAL2**: The single authorized admin user (`public.admin_users`) with Supabase Authenticator Assurance Level 2 verified from the Supabase session/JWT claim.
- **Recent MFA**: A server-verified, HMAC-signed cookie proving the admin completed an MFA challenge within the last 10 minutes; required for sensitive admin mutations.
