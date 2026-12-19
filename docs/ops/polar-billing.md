# Calify Pro billing on Polar: operations

Owner steps. Polar is the merchant of record: it collects and remits sales tax and VAT. Do everything in the sandbox first, then repeat with production values. Fee on Polar's free plan: 5% + 50 cents per payment (about 37% of $1.55), plus 1.5% for cards issued outside the US and $15 per dispute.

How it works: the app calls the `billing-link` function, which asks Polar for a checkout or customer-portal link for the signed-in user (their id travels as Polar's `external_customer_id`, set by the server). Polar then calls `billing-webhook`, which writes `subscriptions.pro_until`.

## 1. Polar setup

1. Create an organisation at `https://sandbox.polar.sh` (production: `https://polar.sh`) and a product: recurring monthly, ₱99 ($1.55). The app's price text is `PRICE` in `src/plan.js`; keep the two the same. Copy the product id.
2. Create an organisation access token (Settings, Developers). It needs permission to create checkouts and customer sessions.
3. Webhooks, add an endpoint `https://<project-ref>.supabase.co/functions/v1/billing-webhook`, format raw, subscribed to the `subscription.*` events. Copy the secret. The endpoint page shows whether it uses Standard Webhooks (secrets created from 8 Sept 2026) or Polar's older scheme; the function accepts both.

## 2. Secrets and deploy

```bash
npx supabase secrets set POLAR_ACCESS_TOKEN=<token> POLAR_PRODUCT_ID=<product id> POLAR_WEBHOOK_SECRET=<webhook secret>
npx supabase secrets set POLAR_API=https://sandbox-api.polar.sh/v1   # sandbox only; delete the secret for production
npx supabase functions deploy billing-webhook --no-verify-jwt
npx supabase functions deploy billing-link
```

`billing-webhook` has no Supabase JWT; the webhook signature (5 minute tolerance) is the authentication. `billing-link` keeps JWT on and also checks the token. `LS_WEBHOOK_SECRET` is no longer used: run `npx supabase secrets unset LS_WEBHOOK_SECRET` if it was ever set.

## 3. Test (sandbox, then production)

Build the app with `VITE_BILLING=on`, sign in as a test user:

1. Preferences, Upgrade: the browser opens a Polar checkout. Pay with test card 4242 4242 4242 4242.
2. Within a minute the `subscriptions` row for that user has `pro_until` about a month ahead, and the app shows "You're on Pro" after a refocus.
3. Manage opens the customer portal. Cancel there: `pro_until` stays, Pro continues to the period end.
4. While Pro, the Upgrade button is gone; calling `billing-link` with `checkout` anyway answers `pro` (409).
5. A webhook with a wrong secret or an old timestamp answers 403 and changes nothing.

Production needs a real card (refund it afterwards in the Polar dashboard). Clean up test rows: `delete from public.subscriptions where user_id = '<id>';`.

## Notes

- Events can arrive out of order; the last one to arrive wins and the next renewal event corrects it.
- Polar's checkout sessions expire after 24 hours and portal links after one hour, which is why the app asks for a fresh link on every click.
- The old `subscriptions.portal_url` column is unused and stays.
- Polar lets you limit a customer to one subscription in the organisation settings (look for it); turn it on, because a second checkout while the first webhook is still pending would otherwise create a second subscription, and with one row per user the last event wins.
- A Pro row granted by hand (a comp, test data) has no Polar customer, so Manage answers "Billing isn't available right now" for it.
