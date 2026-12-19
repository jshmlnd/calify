# Calify Pro billing on Polar (phase 5): design

Supersedes the merchant-of-record choice in `2026-12-17-calify-pro-design.md` (Lemon Squeezy or Paddle). Everything else in that design stands.

## Why
Phase 1 built billing for Lemon Squeezy and nothing is live. The owner wants Polar.sh as merchant of record (it handles sales tax and VAT). Polar's permanent checkout links cannot carry the app's user id safely: the only per-visit value is `reference_id`, which anyone can edit in the URL, and last-write-wins events would let one person's subscription overwrite another user's Pro row. Polar's checkout session API ties a checkout to a customer id the server sets.

## Goals / non-goals
- Goal: Upgrade and Manage work through Polar, the `subscriptions` table stays the single source of truth, nobody can attach a payment to another user.
- Non-goals: other providers, trials, discounts, annual plans, email receipts of our own, refunding from the app. Polar's fee (5% + 50 cents on the free plan, about 17.5% of a $4 payment) is the owner's business decision.

## Approaches (owner picked 2)
1. Checkout link plus `reference_id`: no server code, forgeable. Rejected.
2. **Edge Function `billing-link` creating checkout sessions and portal sessions. Chosen.**
3. Checkout via function, Manage via Polar's public portal page: saves an action but the payer's email may not match the Google email. Rejected.

## Design
- **`billing-link`** (new Edge Function, JWT on, also verifies the token against `/auth/v1/user` like `library-sync`). Body `{ action: 'checkout' | 'portal' }`. The user id comes only from the verified token.
  - `checkout`: refuses with `reason: 'pro'` if the user's `subscriptions.pro_until` is in the future (a second subscription would double-charge). Otherwise POST `{POLAR_API}/checkouts/` with `products: [POLAR_PRODUCT_ID]`, `external_customer_id: <user id>`; returns `{ url }`.
  - `portal`: POST `{POLAR_API}/customer-sessions/` with `external_customer_id` and header `Polar-Version: 2026-10`; returns `{ url: customer_portal_url }` (links last one hour, so never stored).
  - Polar failure gives `reason: 'billing'` (502). Reasons the client maps to text: `pro`, `billing`, `net`.
- **`billing-webhook`** (existing, `--no-verify-jwt`): verifies Standard Webhooks (`webhook-id`, `webhook-timestamp`, `webhook-signature` `v1,<base64 HMAC-SHA256 of "id.timestamp.body">`, 5 minute tolerance, 403 on failure). Secrets made before 8 Sept 2026 sign with the UTF-8 bytes of the whole `whsec_...` string, newer ones with the base64-decoded part after `whsec_`; the function accepts a signature that matches either key. The user id is `data.customer.external_id` (must be a uuid). Status mapping: `active`, `trialing`, `past_due` give `pro_until = current_period_end`; `canceled` gives `ends_at` (null if missing); `unpaid`, `incomplete`, `incomplete_expired`, `paused`, `trial_ended` give null; unknown statuses are ignored. Only subscription events are read; others are acknowledged and ignored. Last write wins, as before.
- **Client:** `openCheckout` and `openPortal` call `billing-link` and open the returned url (system browser on Electron and Android, as now). A `pro` refusal toasts "You already have Calify Pro." The Manage button shows for every Pro user; `portal_url` is no longer written or read (the column stays, unused). `checkoutUrl` and its test are removed. The on-switch env var `VITE_CHECKOUT_URL` becomes `VITE_BILLING=on`, because there is no static checkout URL any more.
- **Secrets:** `POLAR_ACCESS_TOKEN`, `POLAR_PRODUCT_ID`, `POLAR_WEBHOOK_SECRET`, optional `POLAR_API` (default `https://api.polar.sh/v1`; set `https://sandbox-api.polar.sh/v1` for sandbox). `LS_WEBHOOK_SECRET` is retired.

## Calls I made
- Duplicate-subscription guard is in the function, not Polar's settings.
- No `success_url`: access comes from the webhook, and the app's focus listener already refreshes the plan.
- Webhook events are not deduplicated on `webhook-id`; writes are idempotent.

## Left to the owner
Polar organisation and product ($4 a month), sandbox test first, the secrets, deploying both functions, setting `VITE_BILLING=on`, the rest of the deploy checklist.
