# Calify Pro Phase 5: Polar Billing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Lemon Squeezy with Polar for Calify Pro checkout, portal and webhooks.

**Architecture:** The app calls a new Edge Function `billing-link` that creates Polar checkout and customer-portal sessions for the verified user. The existing `billing-webhook` verifies Polar's Standard Webhooks signature and writes `subscriptions.pro_until` from `data.customer.external_id`. The table and screens stay.

**Tech Stack:** Supabase Edge Functions (Deno), plain-JS shared module, React and zustand app, `node --test` (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-19-calify-pro-polar-billing-design.md` (read it; it fixes the secrets, reasons and status mapping).

## Global Constraints

- The user id comes only from the token verified at `/auth/v1/user` (same pattern as `supabase/functions/library-sync/index.ts`) or from `data.customer.external_id` in a signature-verified webhook. Never from a request body or URL.
- Implementers and reviewers never apply migrations, deploy functions, set secrets or call Polar. No migration is needed in this phase.
- Pure logic lives in `supabase/functions/_shared/billing.js` (plain JS, importable by Deno and node tests). Edge Functions are `.ts` and must pass `deno check --no-lock --node-modules-dir=none <file>`.
- Webhook failures: bad signature 403; unparsable body 400; unattributable or non-subscription event 200 `{ ignored: true }`; FK 409 acknowledged; other save failure 500 (provider retries).
- Reasons `billing-link` returns in JSON `{ reason }`: `auth` (401), `pro` (409), `billing` (502), `bad` (400, unknown action).
- Polar API base: `Deno.env.get('POLAR_API') ?? 'https://api.polar.sh/v1'`. Product: `POLAR_PRODUCT_ID`. Token: `POLAR_ACCESS_TOKEN`. Webhook secret: `POLAR_WEBHOOK_SECRET`.
- Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

- A forged or replayed webhook (wrong secret, old timestamp, body altered by one byte, missing headers) never changes a row.
- A webhook for a customer with no `external_id`, a non-uuid one, or a non-subscription event type changes nothing.
- An already-Pro user cannot open a second checkout.
- A Polar outage or error shows a readable message in the app, never a raw error or a blank new tab.
- Out-of-order events (an old `active` after `canceled`) are last-write-wins by arrival; accepted, noted in the ops doc.

---

### Task 1: Standard Webhooks verification and Polar event reader

**Files:**
- Modify: `supabase/functions/_shared/billing.js`
- Modify: `tests/billing.test.js`

**Interfaces:**
- Produces: `verifySignature(rawBody: string, headers: { id, timestamp, signature }, secret: string, nowSec?: number): Promise<boolean>` and `proFromEvent(event): { userId, pro_until } | null`. `portal_url` is gone from the result.

- [ ] **Step 1: Rewrite the tests** in `tests/billing.test.js` (replace the Lemon Squeezy ones). A `sign(body, secret, id, ts, legacy)` helper builds `v1,<base64 HMAC-SHA256 of "id.ts.body">` with the key being the base64-decoded part after `whsec_` (new secrets) or the UTF-8 bytes of the whole secret string (`legacy`). Tests: new-style and legacy signatures verify; a signature list `"v1,bad v1,good"` verifies if any entry matches; wrong secret, altered body, empty secret, missing or empty headers, timestamp more than 300 s old or in the future, and a non-numeric timestamp all return false. For `proFromEvent`, an `ev(status, extra)` helper builds `{ type: 'subscription.updated', data: { status, current_period_end: '2027-01-17T00:00:00Z', ends_at: null, customer: { external_id: UID }, ...extra } }`. Assert: `active`, `trialing`, `past_due` give `pro_until` equal to `current_period_end`; `canceled` gives `ends_at`, and null when `ends_at` is missing; `unpaid`, `incomplete`, `incomplete_expired`, `paused`, `trial_ended` give null; unknown status, a type not starting with `subscription.`, a missing, empty or non-uuid `external_id`, and `null` input return `null`.
- [ ] **Step 2: Run** `npm test` and see the billing tests fail.
- [ ] **Step 3: Implement** both functions as specified. Verification builds the signed string `` `${id}.${timestamp}.${rawBody}` ``, tries each `v1,` entry of the space-separated signature header against both keys using `crypto.subtle.verify` (constant time), and rejects first if the secret is empty, a header is missing, or `|nowSec - timestamp| > 300` (`nowSec` defaults to the current time). Remove the old hex signature code and update the file's header comment.
- [ ] **Step 4: Run** `npm test`; all pass.
- [ ] **Step 5: Commit** `feat: polar webhook verification and event reader`.

### Task 2: billing-webhook uses Polar

**Files:**
- Modify: `supabase/functions/billing-webhook/index.ts`

**Interfaces:**
- Consumes: Task 1's `verifySignature` and `proFromEvent`.

- [ ] **Step 1: Change the function**: read `webhook-id`, `webhook-timestamp`, `webhook-signature`, secret `POLAR_WEBHOOK_SECRET`; bad signature returns `403 Bad signature`; the saved row is `{ user_id, pro_until, updated_at }` only (no `portal_url`). Keep the other behaviors listed in Global Constraints. Update the header comment.
- [ ] **Step 2: Run** `deno check --no-lock --node-modules-dir=none supabase/functions/billing-webhook/index.ts`; clean.
- [ ] **Step 3: Commit** `feat: billing webhook reads polar events`.

### Task 3: billing-link function

**Files:**
- Create: `supabase/functions/billing-link/index.ts`
- Modify: `supabase/functions/_shared/billing.js` (add `proActive(sub, nowMs): boolean`, true when `sub?.pro_until` parses and is after `nowMs`)
- Modify: `tests/billing.test.js` (tests for `proActive`: future true, past false, null/missing/garbage false)

**Interfaces:**
- Produces: HTTP `POST billing-link` with body `{ action: 'checkout' | 'portal' }`, answering `{ url }` or `{ reason }` per Global Constraints. Deployed with JWT verification on.

- [ ] **Step 1: Write the `proActive` tests**, watch them fail, implement, watch them pass.
- [ ] **Step 2: Write the function.** Verify the bearer token against `${SUPABASE_URL}/auth/v1/user` (copy the pattern and CORS headers from `library-sync`); no user gives 401 `auth`. `checkout`: read the user's `subscriptions` row with the service-role key (`/rest/v1/subscriptions?user_id=eq.<id>&select=pro_until`); if `proActive`, 409 `pro`; else POST `${POLAR_API}/checkouts/` with `Authorization: Bearer POLAR_ACCESS_TOKEN` and JSON `{ products: [POLAR_PRODUCT_ID], external_customer_id: <id> }`, return `{ url }` from the response. `portal`: POST `${POLAR_API}/customer-sessions/` with the `Polar-Version: 2026-10` header and `{ external_customer_id: <id> }`, return `{ url: customer_portal_url }`. Any non-OK Polar answer, a missing `url`, a missing secret or a fetch error gives 502 `billing`; never echo Polar's body. Only `https://` urls are returned. Unknown action gives 400 `bad`.
- [ ] **Step 3: Run** `deno check --no-lock --node-modules-dir=none supabase/functions/billing-link/index.ts` and `npm test`; clean.
- [ ] **Step 4: Commit** `feat: billing-link function for polar checkout and portal`.

### Task 4: Client uses billing-link

**Files:**
- Modify: `src/billing.js`, `src/plan.js`, `src/views/Preferences.jsx`, `.env.example`, `README.md`
- Modify: `tests/plan.test.js` (remove the two `checkoutUrl` tests and its import)

**Interfaces:**
- Consumes: `billing-link` from Task 3. `supabase.functions.invoke` pattern as in `cloudCall` in `src/cloud.js` (failed Response in `error.context`, reason in its JSON).
- Produces: `CHECKOUT` stays exported from `src/billing.js` as a boolean (`!!import.meta.env.VITE_BILLING`) so the other views are untouched; `openCheckout()` and `openPortal()` become async and open the url from `billing-link`.

- [ ] **Step 1: Change `src/billing.js`.** `refreshPlan` selects only `pro_until`. A helper `billingUrl(action)` invokes the function and returns the url or throws `Error` with text by reason (`pro`: "You already have Calify Pro.", `billing`: "Billing isn't available right now. Try again soon.", anything else: "Couldn't reach billing. Check your connection."). `openCheckout` and `openPortal` call it, open the url with the existing `open`, and show failures with `useStore.getState().toastMsg(err.message)`. Remove the `checkoutUrl` import; delete `checkoutUrl` from `src/plan.js` and its tests.
- [ ] **Step 2: Preferences.** Show the Manage button for every Pro user (drop the `planSub.portal_url` condition). Read the section first; touch nothing else.
- [ ] **Step 3: Docs and env.** `.env.example` and `README.md`: `VITE_CHECKOUT_URL` becomes `VITE_BILLING=on` (README's sentence on the Pro section being hidden stays true), `LS_WEBHOOK_SECRET` becomes the three Polar secrets plus the optional `POLAR_API`, and the `billing-link` deploy line (`npx supabase functions deploy billing-link`, JWT on) joins the `billing-webhook` one.
- [ ] **Step 4: Run** `npm test` and `npx vite build`; both pass. With no `VITE_BILLING`, the signed-out app shows no Pro section (check in the browser preview).
- [ ] **Step 5: Commit** `feat: app opens polar checkout and portal through billing-link`.

### Task 5: Ops doc and deploy checklist

**Files:**
- Create: `docs/ops/polar-billing.md`
- Modify: `docs/ops/phase-4-deploy-checklist.md` (billing section)

- [ ] **Step 1: Write `docs/ops/polar-billing.md`**: Polar organisation and the $4 monthly product (copy the product id), a sandbox pass first (sandbox dashboard `https://sandbox.polar.sh`, `POLAR_API=https://sandbox-api.polar.sh/v1`, test card 4242 4242 4242 4242), an access token, a webhook endpoint `https://<project-ref>.supabase.co/functions/v1/billing-webhook` subscribed to the subscription events, how to read which signing scheme the endpoint uses, the `supabase secrets set` and deploy commands (`billing-webhook --no-verify-jwt`, `billing-link` with JWT), a test script (buy as a test user, the row appears with `pro_until`, Manage opens the portal, cancel and see `pro_until` stay until period end, a second Upgrade click is refused), then repeating with production values, the fee note, out-of-order events are last-write-wins, and "retire `LS_WEBHOOK_SECRET`".
- [ ] **Step 2: Update the checklist's billing section** to point at that doc with the Polar steps; remove Lemon Squeezy wording.
- [ ] **Step 3: Commit** `docs: polar billing ops and checklist`.
