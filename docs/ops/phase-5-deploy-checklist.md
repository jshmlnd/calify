# Phase 5 deploy checklist (Polar billing)

Details for each step are in [polar-billing.md](polar-billing.md). Do the whole list in the Polar sandbox first, then repeat steps 2 to 5 with production values. This replaces the billing section of the phase 4 checklist.

## Already done

- [x] Code merged to master and pushed (ceb922a). No migration in this phase.

## 1. Polar sandbox

- [ ] Create an organisation at `https://sandbox.polar.sh`.
- [ ] Create the product: recurring monthly, $4. Copy its id.
- [ ] Create an organisation access token that can create checkouts and customer sessions.
- [ ] Look in Polar's organisation settings for a way to limit a customer to one subscription. If there is one, turn it on.

## 2. Secrets

- [ ] `npx supabase secrets set POLAR_ACCESS_TOKEN=... POLAR_PRODUCT_ID=...`
- [ ] `npx supabase secrets set POLAR_API=https://sandbox-api.polar.sh/v1` (sandbox only)
- [ ] `POLAR_WEBHOOK_SECRET` comes in step 3, once the endpoint exists.

## 3. Deploy and webhook

- [ ] `npx supabase functions deploy billing-link` (JWT on)
- [ ] `npx supabase functions deploy billing-webhook --no-verify-jwt`
- [ ] In Polar, add the endpoint `https://<project-ref>.supabase.co/functions/v1/billing-webhook`, raw format, subscribed to the `subscription.*` events.
- [ ] `npx supabase secrets set POLAR_WEBHOOK_SECRET=...` with the secret Polar shows.
- [ ] Optional: `npx supabase secrets unset LS_WEBHOOK_SECRET`.

## 4. Sandbox test

Build the app with `VITE_BILLING=on` and sign in as a test user.

- [ ] Upgrade opens a Polar checkout. Pay with 4242 4242 4242 4242.
- [ ] Within a minute `select * from public.subscriptions where user_id = '<id>'` shows `pro_until` about a month ahead. The app shows "You're on Pro" after a refocus.
- [ ] Manage opens the customer portal.
- [ ] Cancel in the portal: `pro_until` stays and Pro continues to the period end.
- [ ] Revoke the subscription early in the Polar dashboard: `pro_until` drops to the revoke time.
- [ ] While Pro, Upgrade is gone. Double-clicking Upgrade on a Free user opens one checkout.
- [ ] A forged request answers 403 and changes nothing: `curl -i -X POST -d '{}' https://<project-ref>.supabase.co/functions/v1/billing-webhook`.
- [ ] Check what Polar does if a second test user checks out with the first user's email. If it credits the wrong account, stop and tell me.
- [ ] Confirm the `Polar-Version: 2026-10` header does not break Manage.
- [ ] Clean up: `delete from public.subscriptions where user_id = '<id>';`

## 5. Production

- [ ] Repeat steps 1 to 3 on `https://polar.sh`. Delete the `POLAR_API` secret (`npx supabase secrets unset POLAR_API`) so it points at production.
- [ ] Make one real $4 purchase on a test account, check the row, then refund it in the Polar dashboard and delete the row.
- [ ] Ship the client built with `VITE_BILLING=on`.
- [ ] Only now turn on `CLEANUP_LIVE=true` (phase 4 checklist section 6): a broken webhook would look like lapsed users to cleanup.

## Known gaps (not blockers)

- An expired sign-in shows "Couldn't reach billing. Check your connection."
- The web build can have its popup blocked after the async call. Electron and Android are fine.
- A second checkout can still start while the first webhook is pending, and one row per user means the second subscription's events overwrite the first.
- `VITE_BILLING=off` or `false` still turns billing on; leave it unset to hide it.
- Manage on a Pro row with no Polar customer (a manual comp) shows a generic error.
- Events can arrive out of order; the last one wins and the next renewal corrects it.
- Polar's fee on the free plan is about 17.5% of a $4 payment.
