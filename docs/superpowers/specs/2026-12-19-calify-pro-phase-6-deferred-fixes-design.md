# Calify Pro phase 6: deferred fixes (design)

Scope agreed with the owner: four fixes from the open minors of phases 4 and 5. Everything else in the Pro design stands.

## Goals / non-goals
- Goals: the 10 GB quota cannot be overshot by concurrent uploads; deleting an account no longer leaves audio in R2; a user can undo "Remove from cloud"; the small billing leftovers are closed.
- Non-goals: R2-side SHA-256 verification (needs a live bucket to test, a follow-up after the first real upload); a Polar one-subscription limit in code (a Polar setting, documented instead); per-account sync setting; cross-user dedupe.

## Approaches
- Quota: (a) reserve in SQL with a locking function, (b) insert the pending row, add usage up again, undo if over. Chosen (b): no migration; two simultaneous uploads near the limit may both be refused, which is safe.
- Orphans: (a) a trigger on `library_files` delete, (b) a trigger on `profiles` delete. Chosen (b): the normal flows already delete the object before the row, and only an account deletion drops rows whose objects still exist.
- Undo: (a) a client delete policy, (b) a `restore` action on `library-sync` (service role). Chosen (b), like every other write to that table.

## Design
- **Quota.** After a new pending row is inserted in `upload`, the function sums used bytes again (ready plus pending, now including the new row). If that is over `QUOTA` it deletes the new row and answers `cap` (403). Pure rule `overCap(usedAfter)` in `_shared/library.js`.
- **Orphans.** New migration `20261221000000_library_orphans.sql`: table `library_orphans (r2_key text primary key, created_at)` (service role only, no client access); `BEFORE DELETE` trigger on `public.profiles` (security definer) inserting the r2 keys of that user's `ready` and `pending` rows. `library-cleanup` also handles orphans: in dry-run they are listed as `{ why: 'orphan', r2_key }`, live it deletes the object (404 counts as done) then the row, at most 200 per run, sharing the run's existing live switch.
- **Undo.** `library-sync` action `restore { id }`: the caller's own `deleted` row is deleted (so a later sync uploads the song again if it is on the device); anything else is `notfound`. The Cloud screen gets a "Removed from cloud" section listing the user's tombstones (title, artist) with an "Add back" button. `refreshCloud` keeps the tombstone rows, not only their hashes.
- **Billing.** `billingText(reason, status)` (pure, in `src/plan.js`): 401 or `auth` gives "Sign in again to manage billing."; `pro` and `billing` as now; anything else the connection text. `CHECKOUT` is true only when `VITE_BILLING === 'on'`. In the browser build, a blocked checkout window toasts "Your browser blocked the checkout window. Allow popups and try again." (not on Electron, where the window-open handler always returns null). `polar-billing.md` documents the one-subscription Polar setting and that a manually granted Pro row has no Polar customer, so Manage will not work for it.

## Constraints
No migration is applied, no function deployed, no secret set by the build. The migration is applied by the controller after the owner's yes, with a fresh rolled-back check.
