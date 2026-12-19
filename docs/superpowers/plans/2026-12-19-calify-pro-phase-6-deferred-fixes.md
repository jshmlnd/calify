# Calify Pro Phase 6: Deferred Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close four deferred issues: quota race, orphaned R2 objects on account deletion, undo for removed songs, billing leftovers.

**Architecture:** Small changes to the existing `library-sync` and `library-cleanup` Edge Functions, one new migration (orphan table and trigger), the Cloud screen, and `src/billing.js`.

**Tech Stack:** Supabase (Postgres, Edge Functions on Deno), React and zustand, `node --test` (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-19-calify-pro-phase-6-deferred-fixes-design.md`

## Global Constraints

- Implementers never apply migrations, deploy functions, set secrets or call R2/Polar. The controller applies the migration after the owner's yes.
- Pure rules live in `supabase/functions/_shared/library.js` (Deno and node) or `src/plan.js`; functions are `.ts` and must pass `deno check --no-lock --node-modules-dir=none <file>`.
- All writes to `library_files` stay service-role only; clients never gain a write grant. The user id comes only from the verified token.
- Existing reasons stay (`cap`, `notfound`, `busy` ...); `restore` reuses `notfound`.
- Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

- A user at 9.9 GB starting two 150 MB uploads at once never ends up over 10 GB of counted rows (both may be refused; a refused upload leaves no row behind).
- Deleting an account while it has `ready` and `pending` files makes cleanup delete exactly those objects, and nobody else's; `deleted`/`removed` rows (no object) add nothing harmful.
- `restore` on someone else's row, a `ready` row, or a random uuid changes nothing and answers `notfound`.
- After "Add back", the song uploads again on the next sync only if it is on the device; the tombstone is gone either way.

---

### Task 1: Quota recheck after insert

**Files:** Modify `supabase/functions/_shared/library.js`, `supabase/functions/library-sync/index.ts`, `tests/library.test.js`.

**Interfaces:** Produces `overCap(usedAfter: number): boolean` in `library.js`, true when `usedAfter > QUOTA` or not a finite number (fail closed).

- [ ] **Step 1:** Add tests: `overCap(QUOTA)` false, `overCap(QUOTA + 1)` true, `overCap(NaN)`, `overCap(undefined)` true, `overCap(0)` false. Run `npm test`, see them fail.
- [ ] **Step 2:** Implement `overCap`. In `upload`, only on the path where this request inserted a new row (`ins.ok`, not the 409 re-select), call `sumUsed(uid)` again; if `overCap` of it, `dropRow(row.id)` and return `json({ reason: 'cap' }, 403)`. A `sumUsed` error propagates (500) after trying `dropRow` in a `finally`-style guard so no pending row is left behind.
- [ ] **Step 3:** `npm test` passes; `deno check` on `library-sync/index.ts` clean.
- [ ] **Step 4:** Commit `fix: recheck quota after insert so concurrent uploads cannot overshoot`.

### Task 2: Undo for removed songs

**Files:** Modify `supabase/functions/library-sync/index.ts`, `src/cloud.js`, `src/store.js`, `src/views/Cloud.jsx`, `src/librarysync.js`, `tests/librarysync.test.js`.

**Interfaces:** Produces HTTP action `restore { id }` answering `{ ok: true }` or `{ reason: 'notfound' }` (404). Client: `restoreRow(row)` in `src/cloud.js`; `cloud.deleted` (array of tombstone rows `{ id, sha256, title, artist }`) added to `CLOUD0` next to `deletedShas`, both filled by `refreshCloud`.

- [ ] **Step 1:** Server: `restore` handler. The row must be the caller's (`mine(uid, id)`), status `deleted`; delete it with `DELETE library_files?id=eq.<id>&user_id=eq.<uid>&status=eq.deleted`. Anything else is `notfound`. Route it with the other id actions (non-uuid id gives `notfound`).
- [ ] **Step 2:** Client: `refreshCloud` fills `cloud.deleted` from the same query result; `restoreRow` calls `cloudCall('restore', { id })` then `refreshCloud()`. Cloud screen: a "Removed from cloud" section under the song list, shown only when `cloud.deleted` is non-empty, each row title and artist plus an "Add back" button (disabled while busy), toast "Added back. It will sync again if the song is on this device." Reuse the existing row, button and toast styles of that file.
- [ ] **Step 3:** Test in `tests/librarysync.test.js` if a pure helper is added (for example sorting tombstones by title); otherwise none. `npm test`, `npx vite build`, `deno check` all pass.
- [ ] **Step 4:** Commit `feat: add back a song removed from the cloud`.

### Task 3: Orphaned objects on account deletion

**Files:** Create `supabase/migrations/20261221000000_library_orphans.sql`, `supabase/checks/library_orphans_check.sql`. Modify `supabase/functions/library-cleanup/index.ts`, `docs/ops/library-sync.md`.

**Interfaces:** Produces table `public.library_orphans (r2_key text primary key, created_at timestamptz not null default now())` and a `BEFORE DELETE` trigger on `public.profiles`.

- [ ] **Step 1:** Migration: create the table; enable RLS; `revoke all ... from anon, authenticated`; `grant select, delete on public.library_orphans to service_role`. Trigger function `public.library_orphan_keys()` (security definer, `set search_path = ''`) inserting `r2_key` of `ready` and `pending` rows of `old.id` with `on conflict do nothing`, returning `old`; `create trigger ... before delete on public.profiles for each row`. Revoke execute on the function from `public, anon, authenticated`. Header comment in the style of the library sync migration.
- [ ] **Step 2:** Check script in the style of `supabase/checks/library_sync_check.sql` (a `do $$` block with the same `pg_temp` helpers, ending in `raise exception 'CHECKS PASSED (rolled back)'`): create a user with profile, one `ready`, one `pending`, one `deleted` and one `removed` row; delete the profile; assert exactly the `ready` and `pending` keys are in `library_orphans` and another user's keys are not; assert a client role cannot select or delete from `library_orphans` and cannot execute the trigger function. Read the existing check first and copy how it creates users and rows, and its 42501 handling.
- [ ] **Step 3:** `library-cleanup`: after the existing list, read up to 200 rows from `library_orphans` (PostgREST). Dry-run adds them to `would` as `{ r2_key, why: 'orphan' }`. Live: for each, delete the R2 object (404 counts as done), then delete the row by `r2_key`; count them in `deleted`. One failure must not stop the run, as before.
- [ ] **Step 4:** Ops doc: one paragraph under the cleanup section describing orphans and the `why: "orphan"` entries; remove "account deletion leaves R2 objects orphaned" from the "Needs the owner's own review" list.
- [ ] **Step 5:** `deno check` on `library-cleanup/index.ts` clean; `npm test` passes. Do not apply the migration. Commit `feat: clean up R2 objects of deleted accounts`.

### Task 4: Billing leftovers

**Files:** Modify `src/plan.js`, `src/billing.js`, `tests/plan.test.js`, `docs/ops/polar-billing.md`, `docs/ops/phase-5-deploy-checklist.md`.

**Interfaces:** Produces `billingText(reason: string | undefined, status: number | undefined): string` in `src/plan.js`.

- [ ] **Step 1:** Tests in `tests/plan.test.js`: `billingText('pro')` is "You already have Calify Pro."; `billingText('billing')` is "Billing isn't available right now. Try again soon."; `billingText('auth', 401)`, `billingText(undefined, 401)` and `billingText('auth')` are "Sign in again to manage billing."; `billingText(undefined, undefined)` and an unknown reason are "Couldn't reach billing. Check your connection." Run, see them fail, implement, see them pass.
- [ ] **Step 2:** `src/billing.js`: use `billingText(reason, error.context?.status)`; `CHECKOUT = import.meta.env.VITE_BILLING === 'on'`; in the browser build only (read how Electron is detected elsewhere in `src/`, for example the exposed preload object, and skip on it), a `window.open` that returns null toasts "Your browser blocked the checkout window. Allow popups and try again." Drop `noopener` from the feature string and set `w.opener = null` instead so the return value is usable; keep Capacitor on `Browser.open`.
- [ ] **Step 3:** Docs: `polar-billing.md` Notes gains the Polar one-subscription setting and the "manually granted Pro has no Polar customer, so Manage fails" note; `phase-5-deploy-checklist.md` removes the two fixed known gaps.
- [ ] **Step 4:** `npm test` and `npx vite build` pass. Commit `fix: clearer billing errors, strict billing switch, popup-blocked toast`.
