# Calify Pro, Phase 1: Plans and Billing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Free users host rooms of 2, Pro users ($4/month) host rooms of 5, and a merchant-of-record checkout plus webhook turns a payment into Pro.

**Architecture:** One server-side `subscriptions` table (`pro_until`) is written only by a webhook Edge Function using the service role. Everything derives "is Pro" from `pro_until > now()`, so a missed cancel webhook still expires on time. A `sessions.max_members` column, set by a database trigger from the host's plan, replaces the hard-coded cap of 4 listeners; the app reads it back for the join decision.

**Tech Stack:** Supabase (Postgres, RLS, Edge Functions on Deno), React and zustand app (`src/`), `node --test` for tests (`npm test`), Lemon Squeezy as the merchant of record (my call; see Task 4).

**Spec:** `docs/superpowers/specs/2026-12-17-calify-pro-design.md`. This plan deviates from it in two places, both simplifications: one `subscriptions` table with a single `pro_until` column instead of `plan` and `plan_until` on `profiles` (profiles are readable by every signed-in user and `saveProfile` upserts that table, so keeping billing off it avoids leaking who is Pro and avoids column-grant risk), and the room cap is already enforced in the database by `session_members_cap` (so the spec's "client-only enforcement" caveat no longer applies; update the spec in Task 6).

## Global Constraints

- Free room size is 2 people including the host; Pro is 5. Anyone can join any room; only the host's plan sets the size.
- Price is $4 per month. The Free limit applies immediately to everyone, with no grace period.
- Local playback, lyrics, playlists and profiles stay free and unchanged.
- Plan state is never writable by a signed-in client. Only the webhook (service role) writes `subscriptions`.
- "Pro" means `pro_until` is in the future. Cancelling keeps Pro until the end of the paid period.
- Checkout opens on the web (external browser or the in-app browser plugin), never an in-app purchase.
- No dependencies are added. Tests use `node:test` and `node:assert/strict`, in `tests/*.test.js`.
- Copy follows `PRODUCT.md`'s voice: plain, short, friendly.

## Review Focus

- A `pro_until` date in the past is Free everywhere (app and database), even if no cancel webhook ever arrived. Tested in Tasks 1 and 2.
- A webhook with a missing or wrong signature changes nothing and returns 401. Tested in Task 4.
- A signed-in user cannot give themselves Pro: writing `subscriptions`, or inserting a `sessions` row with `max_members: 5`, must not work. Checked in Task 2.
- A cancelled subscription stays Pro until its end date, then lapses. Tested in Task 4.
- A webhook for an unknown or missing user id returns 200 and writes nothing, so the provider does not retry forever. Tested in Task 4.

---

### Task 1: Room cap rules

**Files:**
- Create: `src/plan.js`, `tests/plan.test.js`
- Modify: `src/together/rules.js`, `src/together/state.js`, `tests/together.test.js`

**Interfaces:**
- Produces (`src/plan.js`): `FREE_ROOM = 2`, `PRO_ROOM = 5`, `isPro(sub, now = Date.now()) -> boolean`, `roomCap(sub, now = Date.now()) -> 2 | 5`. `sub` is a `subscriptions` row `{ pro_until: string | null } | null | undefined`.
- Produces (`rules.js`): `admit(memberCount, max = FREE_ROOM) -> 'ok' | 'full'`. `MAX_MEMBERS` is removed.
- Produces (`state.js`): `joinDecision(members, id, max = FREE_ROOM)`.

- [ ] **Step 1: Write the failing tests.** In `tests/plan.test.js`: `isPro` is false for `null`, `undefined`, `{}`, `{ pro_until: null }`, a past date, `'not a date'`, and exactly `now`; true for a date after `now`. `roomCap` returns 2 and 5 accordingly. In `tests/together.test.js` replace the `admit` and `joinDecision` assertions: `admit(1, 2) === 'ok'`, `admit(2, 2) === 'full'`, `admit(4, 5) === 'ok'`, `admit(5, 5) === 'full'`, `admit(2) === 'full'` (the default is Free); `joinDecision(m(1), 'x', 2) === 'ask'`, `joinDecision(m(2), 'x', 2) === 'full'`, `joinDecision(m(2), 'm1', 2) === 'member'` (a rejoin still works when full), `joinDecision(m(4), 'x', 5) === 'ask'`.
- [ ] **Step 2: Run `npm test`.** Expected: the new tests FAIL (missing module, changed signatures).
- [ ] **Step 3: Implement** `src/plan.js` as above (compare with `Date.parse`; unparseable means false). Change `admit` and `joinDecision` to take the cap, defaulting to `FREE_ROOM` so a missing value fails closed to 2. Remove `MAX_MEMBERS`.
- [ ] **Step 4: Run `npm test`.** Expected: all PASS.
- [ ] **Step 5: Commit** `src/plan.js src/together/rules.js src/together/state.js tests/plan.test.js tests/together.test.js` with message `feat: plan rules and room cap`.

### Task 2: Database: subscriptions and room size

**Files:**
- Create: `supabase/migrations/20261217000000_pro_plan.sql`

**Interfaces:**
- Produces: table `public.subscriptions (user_id uuid primary key references public.profiles on delete cascade, pro_until timestamptz, portal_url text, updated_at timestamptz not null default now())`; function `public.is_pro(uid uuid) -> boolean`; column `sessions.max_members int not null default 2 check (max_members in (2, 5))`.

- [ ] **Step 1: Write the migration**, in the style of the existing ones (header comment, RLS on, functions `security definer set search_path = ''`):
  - `subscriptions` with RLS on, `revoke all` from `anon` and `authenticated`, then `grant select to authenticated` and one policy: select only your own row (`user_id = (select auth.uid())`). No insert, update or delete policies, so only the service role writes.
  - `is_pro(uid)`: `coalesce((select pro_until > now() from public.subscriptions where user_id = uid), false)`. Revoke execute from `public, anon, authenticated`.
  - `sessions.max_members` as above, plus a `before insert` trigger `sessions_set_cap` that always overwrites `new.max_members` with 5 if `is_pro(new.host)` else 2, ignoring what the client sent. Revoke execute on it from `public, anon, authenticated`. Clients already cannot update this column (migration `20261118000003` limits updates to `ended_at`).
  - Replace `session_members_cap()` (`create or replace`): lock the session row as today, read its `max_members`, and raise `'Session is full'` with `hint = 'full'` when the member count is `>= max_members - 1`.
  - Existing active rooms get the default of 2 on migrate (immediate cut, as decided).
- [ ] **Step 2: Apply** with `npx supabase db push`. Expected: the migration applies with no error.
- [ ] **Step 3: Verify the Review Focus items** with `npx supabase db query`, using a real profile id `<uid>` and a transaction that is rolled back:
  ```sql
  begin; set local role authenticated;
  select set_config('request.jwt.claims', '{"sub":"<uid>"}', true);
  insert into public.sessions (code, max_members) values ('CALI-0001', 5) returning max_members;  -- expect 2
  insert into public.subscriptions (user_id, pro_until) values ('<uid>', now() + interval '30 days');  -- expect permission denied
  rollback;
  ```
  Then as the service role insert `pro_until = now() + interval '1 day'` for `<uid>`, repeat the sessions insert (expect 5), set `pro_until` to yesterday (expect 2), and clean up the test rows.
- [ ] **Step 4: Commit** the migration, message `feat: subscriptions table and per-room member cap`.

### Task 3: Use the cap in the app

**Files:**
- Modify: `src/together/session.js` (`startSession`, `lobbyOn['join-req']`, the `together` state shape), `src/parts/Together.jsx` (`Idle` copy), `src/store.js` (add `sub: null`, not persisted; add it to the exclusion list in `partialize`)

**Interfaces:**
- Consumes: `roomCap(sub)` from Task 1; `sessions.max_members` from Task 2.
- Produces: `useStore().sub` (the signed-in user's `subscriptions` row or `null`) and `together.max` (room size for this session).

- [ ] **Step 1:** In `startSession`, request `'id, code, max_members'` from the insert and put `max: row.max_members` in the `together` state. In `lobbyOn['join-req']`, call `joinDecision(members, p.from, T().max)`.
- [ ] **Step 2:** In `Idle`, replace "Listen with up to 4 friends" with a sentence built from `roomCap(sub) - 1`, for example "Listen with up to 1 friend." (singular for 1). For Free users add one line: "Calify Pro makes rooms of 5." with no link yet (Task 5 adds it).
- [ ] **Step 3: Verify.** `npm test` passes. Run the app (`npm run dev`), sign in on a Free account, start a session, and confirm a third person asking to join gets "Session is full" while the host sees nobody pending. Expected: full at 2 members. State this check was done by hand.
- [ ] **Step 4: Commit** the touched files, message `feat: room size follows the host's plan`.

### Task 4: Billing webhook

**Files:**
- Create: `supabase/functions/_shared/billing.js`, `supabase/functions/billing-webhook/index.ts`, `tests/billing.test.js`

**Interfaces:**
- Produces (`billing.js`, plain JS so both Deno and node tests import it): `verifySignature(rawBody: string, signature: string, secret: string) -> Promise<boolean>` (HMAC-SHA256 hex, constant-time compare); `proFromEvent(event: object) -> { userId: string, pro_until: string | null, portal_url: string | null } | null`.

My call: Lemon Squeezy as the merchant of record. Before Step 1, check its current docs and that it pays out to your country. If you pick Paddle instead, only `billing.js` and the checkout URL change; the table, function shell and app do not.

- [ ] **Step 1: Write the failing tests** in `tests/billing.test.js`, using a sample event shaped like Lemon Squeezy's `subscription_*` webhooks (`meta.custom_data.user_id`, `data.attributes.status`, `renews_at`, `ends_at`, `urls.customer_portal`):
  - `verifySignature` is true for a body signed with the secret, false for a wrong secret, a tampered body, an empty signature and a non-hex signature.
  - `proFromEvent`: status `active`, `on_trial` or `past_due` gives `pro_until = renews_at`; `cancelled` gives `pro_until = ends_at` (still Pro until the paid period ends); `expired`, `unpaid` or `paused` gives `pro_until = null`; a missing `user_id`, a non-UUID `user_id` or a missing `attributes` gives `null`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL (module missing).
- [ ] **Step 3: Implement `billing.js`** with Web Crypto (`crypto.subtle`, available in Deno and Node 20+). Then `index.ts`: read the raw body, verify `X-Signature` against `LS_WEBHOOK_SECRET`, return 401 on failure with no database access; run `proFromEvent`; for `null` return 200 `{ ignored: true }`; otherwise upsert into `subscriptions` through the REST API with the service role key (`SUPABASE_SERVICE_ROLE_KEY`) and return 200. A database failure returns 500 so the provider retries. Last write wins; events can arrive out of order, and the next renewal event corrects it (known limit).
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Deploy and wire up.** `npx supabase secrets set LS_WEBHOOK_SECRET=<secret>`, then `npx supabase functions deploy billing-webhook --no-verify-jwt` (the provider has no Supabase JWT; the signature is the authentication). In the provider dashboard create the $4 monthly product and point its webhook at `https://<project-ref>.supabase.co/functions/v1/billing-webhook` for the subscription events. Verify with the provider's test mode: a test purchase with `checkout[custom][user_id]=<uid>` creates a `subscriptions` row. Expected: `pro_until` is about a month away.
- [ ] **Step 6: Commit** the function, shared module and test, message `feat: billing webhook`.

### Task 5: Pro in the app

**Files:**
- Create: `src/billing.js`, `tests/billing-url.test.js`
- Modify: `src/supabase.js` (`setUser`), `src/views/Preferences.jsx`, `src/parts/Together.jsx`, `.env.example` or the README env list if one exists

**Interfaces:**
- Consumes: `isPro`, `roomCap` (Task 1); `useStore().sub` (Task 3).
- Produces: `checkoutUrl(base: string, userId: string) -> string`; `openCheckout()`; `refreshSub()`.

- [ ] **Step 1: Write the failing test.** `checkoutUrl('https://shop.example/buy/abc', 'u1')` returns the base with `?checkout[custom][user_id]=u1` (URL-encoded), keeps an existing query with `&`, and never includes an email or name.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** `src/billing.js`: `checkoutUrl`; `openCheckout()` builds the URL from `import.meta.env.VITE_CHECKOUT_URL` and the signed-in user id, and opens it with `Browser.open` on native and `window.open(url, '_blank', 'noopener')` otherwise (Electron's window-open handler already sends it to the system browser); `refreshSub()` selects the user's `subscriptions` row into `store.sub`. Call `refreshSub()` from `setUser` beside the profile load, clear `sub` on sign-out, and call it again on window focus so a finished purchase shows up without a restart.
- [ ] **Step 4:** Add a "Calify Pro" section to `Preferences`, shown only when signed in and `VITE_CHECKOUT_URL` is set. Free: the list of what Pro includes, "$4 a month", and an Upgrade button calling `openCheckout`. Pro: "Pro until <date>" and a Manage button opening `sub.portal_url`. List all five plan features, marking the three not yet built as "coming soon". In `Together.jsx`'s Free line, make "Calify Pro" open the same flow.
- [ ] **Step 5: Run `npm test`.** Expected: PASS. Then verify by hand in the running app: a Free account sees Upgrade; after a test-mode purchase and refocusing the window the section shows Pro, and a new session allows 5. State this check was done by hand.
- [ ] **Step 6: Commit** the touched files, message `feat: Calify Pro section and checkout`.

### Task 6: Docs

**Files:**
- Modify: `PRODUCT.md`, `README.md`, `docs/superpowers/specs/2026-12-17-calify-pro-design.md`

- [ ] **Step 1:** In `PRODUCT.md` change "for free, with no subscription" so playback stays free and Pro is optional, and update the principle that says nothing depends on a subscription to say nothing about *playing your music* does.
- [ ] **Step 2:** In `README.md` add the `billing-webhook` deploy line and the `LS_WEBHOOK_SECRET` and `VITE_CHECKOUT_URL` settings next to the existing `turn-credentials` notes.
- [ ] **Step 3:** In the spec, replace the Constraints note about client-only room enforcement with the server-side cap, and record the single-table `pro_until` change.
- [ ] **Step 4: Commit**, message `docs: Calify Pro`.

---

## Self-review

- **Spec coverage:** room caps 2 and 5 (Tasks 1 to 3), $4 checkout and webhook (4, 5), cancel-until-end (4), Pro screen (5), `PRODUCT.md` wording (6), immediate cut for existing users (2). Lapse handling for files, playlists and stats belongs to later phases because those features do not exist yet; hosting size on lapse is covered by `is_pro` at session start.
- **Known limits:** the cap is fixed when a room starts, so a plan that lapses mid-session keeps its room until it ends. Out-of-order webhooks self-heal on the next event.
