# Calify Pro Phase 4: Cloud Library Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Pro user's imported songs upload to Cloudflare R2 (10 GB), and any of their devices can list and download them; lapsed users keep download access for 30 days, then the files are deleted.

**Architecture:** Audio never passes through Supabase. The app asks the Edge Function `library-sync` for a short-lived signed R2 link (it checks Pro, terms, size, quota and the takedown list), then sends the file straight to R2. Rows in `library_files` are written only by that function. All rules live in a pure shared module (`supabase/functions/_shared/library.js`) so node tests cover them; the Deno shell and the R2 calls stay thin. Songs come back to a device by download only (no streaming from the cloud in this phase). A second function, `library-cleanup`, deletes lapsed, removed and stale files on a schedule and starts in dry-run mode.

**Tech Stack:** React/zustand/Vite, idb-keyval (songs are `File` blobs under `file:<id>`), Supabase Postgres + Edge Functions (Deno), Cloudflare R2 through its S3 API with presigned URLs (`npm:aws4fetch`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-17-calify-pro-design.md` (sections "Cloud sync", "Lapse", "Anti-goals", "Left to the builder"). Phases 1 to 3 are on `master`; this plan assumes `subscriptions.pro_until`, `public.is_pro(uuid)`, `isPro(sub, now)` and `trackKey` from `src/stats.js`.

## Global Constraints

- Each user's cloud copy is playable only by that user. Never serve or reference another user's file; no cross-user deduplication.
- A billing failure must never delete a user's files or lock them out of local playback.
- Quota is 10 GB per user with a usage bar. Over the cap, uploads pause and nothing is deleted.
- Files go straight from the app to R2 through short-lived signed links from an Edge Function that checks plan and quota.
- Library entries (title, artist, size, hash, R2 key) live in Postgres.
- After Pro ends, cloud files are kept for 30 days: still downloadable, no new uploads. Warnings, then deletion after day 30 by a scheduled job.
- Per-file limit 150 MB, duplicates skipped by content hash, Wi-Fi-only upload on Android by default (spec "my suggestions"; ratified here, see Rulings).
- Local playback and importing never depend on the cloud: every cloud failure leaves local songs untouched.
- Android is the owner's own APK; no Play billing.
- Production changes (migration apply, function deploy, secrets, cron, bucket) are NOT done by implementers; they wait for the owner's yes.
- Copy follows `PRODUCT.md` voice: plain, short sentences.
- Tests: `npm test` (`node --test tests/*.test.js`), which must stay green; new pure code imports nothing from React/DOM so node can run it.

## Rulings (decided here; the spec leaves them open)

- **Foreground upload only.** Uploads run while the app is open, one file at a time, resuming on launch, focus and after each import. A native background service on Android (WorkManager) is a follow-up. Cost if wrong: uploads stop when the app is closed.
- **Download, not stream.** A cloud song is restored to the device by download, then plays like any local song. Cost if wrong: you can't tap-to-play a song that is only in the cloud.
- **Removing a song from a device does not delete the cloud copy.** Deleting from the cloud is an explicit action on the Cloud screen. Downloads are manual ("Download" per song, "Download all missing"), never automatic, so a song you removed doesn't come back.
- **Same file = same SHA-256 per user.** `unique (user_id, sha256)`; a second device or a repeat import reuses the existing row. No cross-user dedupe (anti-goal).
- **Android Wi-Fi-only** uses `navigator.connection.type` (no new plugin); if the WebView doesn't report a type, upload is allowed. Cost if wrong: mobile data used on devices that hide the type.
- **Warnings in the app only** (banner and Preferences text with days left). Email warnings need a mail provider and are left to the owner. Cost if wrong: a lapsed user who never opens the app gets no email before deletion.
- **Cleanup ships in dry-run.** `library-cleanup` only lists what it would delete until the owner sets `CLEANUP_LIVE=true`, because a broken billing webhook would look like a lapse. At most 20 users per run.
- **Terms and takedown contact are the owner's.** The plan writes a draft terms text and a takedown procedure; the owner reviews them (ideally with a lawyer) and sets `VITE_TAKEDOWN_EMAIL`. Without it the Library sync section stays hidden.
- **10 GB means 10 x 1024^3 bytes.**
- Account deletion leaves R2 objects orphaned (rows cascade, objects don't). Deferred.

## Review Focus

1. **A client that lies about size or hash:** the signed upload fixes `Content-Length`, and `commit` re-checks the stored object's size; a mismatch deletes the row and the object. Pinned in Task 2 (`commitOk`) and Task 4.
2. **The same song twice** (two devices, or a file imported under two names): one upload, the second reuses the row; a concurrent insert race returns the existing row. Pinned in Task 3 (`nextUploads` dedupes by hash) and Task 1 (unique constraint).
3. **The lapse boundary:** download allowed up to and including day 30, upload refused the moment Pro ends, cleanup only after day 30. Pinned in Task 2 and Task 3 (`lapse`).
4. **Hitting the cap halfway through a queue:** the queue stops, uploaded songs stay, nothing is removed, and a smaller file later does not sneak past the stop. Pinned in Task 3 (`runQueue`).
5. **Path and header tricks in names and keys:** `r2Key` accepts only a UUID and 64 hex characters; file names are cleaned before they reach a download header. Pinned in Task 2.

---

## File Structure

- Create `supabase/migrations/20261220000000_library_sync.sql`: tables, RPCs, cleanup list.
- Create `supabase/functions/_shared/library.js`: pure server rules.
- Create `supabase/functions/library-sync/index.ts`, `supabase/functions/library-cleanup/index.ts`: Deno shells.
- Create `src/librarysync.js`: pure client rules (same constants as the server module).
- Create `src/cloud.js`: network and IndexedDB side (hash, upload, download, list, remove, `runSync`).
- Create `src/views/Cloud.jsx`: the Cloud library screen.
- Modify `src/store.js` (`sync` prefs, `cloud` state), `src/supabase.js` (sync on sign-in and focus), `src/commands.js` (sync after import), `src/views/Preferences.jsx`, `src/views/Misc.jsx` (terms dialog), `src/App.jsx`, `src/parts/Library.jsx`, `src/styles.css`, `.env.example`, `PRODUCT.md`, the spec.
- Create `docs/ops/library-sync.md` (R2 setup, secrets, cron, takedown), `src/terms.js` (draft terms text).
- Tests: `tests/library.test.js` (server rules and constants parity), `tests/librarysync.test.js` (client rules).

---

### Task 1: Database

**Files:**
- Create: `supabase/migrations/20261220000000_library_sync.sql`

**Interfaces:**
- Produces: table `library_files(id uuid pk default gen_random_uuid(), user_id uuid not null references profiles on delete cascade, sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'), size bigint not null check (size between 1 and 157286400), name text not null check (char_length(name) between 1 and 200), title text not null check (char_length(title) <= 200), artist text not null default '' check (<= 200), album text not null default '' check (<= 200), duration int not null default 0 check (between 0 and 86400), r2_key text not null unique, status text not null default 'pending' check (status in ('pending','ready','removed')), created_at timestamptz not null default now(), unique (user_id, sha256))`. Clients get `select` of own rows only, no writes.
- Produces: `library_terms(user_id uuid pk references profiles on delete cascade, accepted_at timestamptz not null default now())`, own-row select; RPC `accept_library_terms() returns void` (authenticated; idempotent `on conflict do nothing`).
- Produces: `blocked_hashes(sha256 text pk, reason text not null default '', created_at timestamptz not null default now())`, no client grants. `takedown_hash(p_sha text) returns int` (security definer; execute revoked from public, anon, authenticated): inserts into `blocked_hashes` (on conflict do nothing), sets matching `library_files.status = 'removed'`, returns the number of rows changed.
- Produces: `library_cleanup_list(p_limit int) returns table (id uuid, user_id uuid, r2_key text, why text)` (security definer, service role only): rows with `status = 'removed'` (why `removed`), rows `pending` and older than 60 minutes (why `stale`), and rows of users whose `subscriptions.pro_until + interval '30 days' < now()` (why `lapsed`), limited to `p_limit` rows from at most 20 distinct users.

- [ ] **Step 1: Write the migration** with the tables, grants (`revoke all ... from anon, authenticated`, then the select grants above), RLS enabled on all three tables with a select policy `user_id = (select auth.uid())` on `library_files` and `library_terms`, the three functions, `revoke execute ... from public, anon` plus `grant execute ... to authenticated` only for `accept_library_terms`, and a header comment listing who can do what (copy the style of `20261219000000_collab_playlists.sql`).
- [ ] **Step 2: Write the rolled-back check** at `supabase/checks/library_sync_check.sql`, a `do $$ ... $$` block ending in `raise exception 'CHECKS PASSED (rolled back)'`, using the pattern of the phase 3 check (impersonate with `request.jwt.claims` and `set local role authenticated`; helper functions in `pg_temp`; `now()` is frozen inside a transaction, so backdate rows by update). It must prove: a user reads only their own `library_files` and `library_terms` rows; a client insert, update or delete on `library_files` fails with 42501; a second row with the same `(user_id, sha256)` fails 23505; `accept_library_terms` twice leaves one row; a client cannot call `takedown_hash` or `library_cleanup_list`; `takedown_hash` marks only that hash's rows `removed` and returns the count; `library_cleanup_list` returns a `removed` row, a `pending` row backdated 2 hours, and a row of a user whose `pro_until` is 31 days ago, and does NOT return a `ready` row of a user whose `pro_until` is 29 days ago, nor of a Pro user; the list never spans more than 20 users.
- [ ] **Step 3: Review only.** The implementer does NOT apply the migration, dry-run the push, or run the check against production. Expected: nothing runs here; the controller applies and checks after the owner says yes.
- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261220000000_library_sync.sql supabase/checks/library_sync_check.sql
git commit -m "feat: library sync tables and cleanup list"
```

---

### Task 2: Shared server rules

**Files:**
- Create: `supabase/functions/_shared/library.js`
- Test: `tests/library.test.js`

**Interfaces:**
- Produces (all plain JS, no imports):
  - `MAX_FILE = 150 * 1024 * 1024`, `QUOTA = 10 * 1024 ** 3`, `GRACE_DAYS = 30`, `PENDING_MINUTES = 60`.
  - `isSha(s: any): boolean` (64 lower-case hex), `isUuid(s: any): boolean`.
  - `r2Key(uid: string, sha: string): string` returns `` `${uid}/${sha}` ``; throws `Error('bad key')` unless `isUuid(uid)` and `isSha(sha)`.
  - `proActive(sub, now: number): boolean`; `inGrace(sub, now): boolean` (true while Pro, and until `pro_until + 30 days` inclusive); `cleanupDue(sub, now): boolean` (the exact negation of `inGrace` for a sub with a valid date; false when there is no sub row, so a user with no subscription is never deleted by date alone).
  - `checkUpload({ sub, terms, size, sha, used, now, blocked }): { ok: true } | { ok: false, reason }` where reason is one of `sha`, `size`, `pro`, `terms`, `blocked`, `cap`, checked in that order. `size` must be an integer from 1 to `MAX_FILE`; `cap` when `used + size > QUOTA`.
  - `commitOk(row: { size }, headSize: number): boolean`.
  - `cleanName(name: any): string`: strips control characters, slashes, backslashes and double quotes, trims, cuts to 200 code points, falls back to `'song'` when empty.

- [ ] **Step 1: Write the failing tests** in `tests/library.test.js`:

```js
test('r2Key only accepts a uuid and a 64-char hex hash', () => {
  const uid = '123e4567-e89b-42d3-a456-426614174000', sha = 'a'.repeat(64)
  assert.equal(r2Key(uid, sha), `${uid}/${sha}`)
  for (const [u, s] of [['../x', sha], [uid, '../' + sha.slice(3)], [uid, sha.toUpperCase()], [uid, sha + 'a'], [undefined, sha]])
    assert.throws(() => r2Key(u, s), /bad key/)
})
test('lapse boundary: upload ends with Pro, download lasts 30 days inclusive, cleanup after', () => {
  const end = Date.parse('2026-12-01T00:00:00Z'), day = 864e5, sub = { pro_until: new Date(end).toISOString() }
  assert.equal(proActive(sub, end - 1), true);  assert.equal(proActive(sub, end), false)
  assert.equal(inGrace(sub, end + 30 * day), true);  assert.equal(inGrace(sub, end + 30 * day + 1), false)
  assert.equal(cleanupDue(sub, end + 30 * day), false);  assert.equal(cleanupDue(sub, end + 30 * day + 1), true)
  assert.equal(cleanupDue(null, end), false);  assert.equal(cleanupDue({ pro_until: 'junk' }, end), false)
})
test('checkUpload reasons in order', () => { /* a table of cases: bad sha -> sha; size 0, 1.5, -1, MAX_FILE + 1, '5' -> size; MAX_FILE ok; expired sub -> pro; no terms -> terms; blocked -> blocked; used QUOTA - size ok, QUOTA - size + 1 -> cap; a request failing two checks reports the earlier one */ })
test('commitOk compares exact sizes', () => { assert.equal(commitOk({ size: 5 }, 5), true); assert.equal(commitOk({ size: 5 }, 4), false); assert.equal(commitOk({ size: 5 }, undefined), false) })
test('cleanName removes path and header characters', () => { assert.equal(cleanName('a/b\\c"d\r\ne.mp3'), 'abcde.mp3'); assert.equal(cleanName('  '), 'song'); assert.equal(Array.from(cleanName('x'.repeat(300))).length, 200) })
```

  Fill the `checkUpload` table body with the cases named in the comment (each as a real `assert.deepEqual`).
- [ ] **Step 2: Run to verify it fails.** Run: `node --test tests/library.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `supabase/functions/_shared/library.js` to the signatures above (dates via `Date.parse`; a `NaN` date is never Pro and never in grace).
- [ ] **Step 4: Run to verify it passes.** Run: `node --test tests/library.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/library.js tests/library.test.js
git commit -m "feat: library sync server rules"
```

---

### Task 3: Client rules

**Files:**
- Create: `src/librarysync.js`
- Test: `tests/librarysync.test.js`; extend `tests/library.test.js` with the parity test.

**Interfaces:**
- Consumes: `trackKey(t: { title, artist }): string` from `./stats.js`.
- Produces:
  - `MAX_FILE`, `QUOTA`, `GRACE_DAYS` (same values as the server module).
  - `fmtBytes(n: number): string`: `0 B`, `512 B`, `12 KB`, `320 MB`, `1.5 GB` (1024 base, one decimal only at GB, whole numbers below).
  - `usedBytes(rows: {size, status}[]): number` (sums `ready` and `pending`).
  - `lapse(sub, now): { state: 'pro' | 'grace' | 'gone' | 'none', daysLeft: number }` (`none` when there is no sub row; `daysLeft` is whole days, rounded up, until deletion while in grace, else 0).
  - `uploadAllowed(conn: { type?: string } | undefined, wifiOnly: boolean): boolean` (false only when `wifiOnly` and a known `type` other than `wifi` or `ethernet`).
  - `nextUploads(tracks: {id}[], shaById: Map<string, string>, cloudShas: Set<string>): { id }[]`: tracks with no known hash first, then tracks whose hash is not in `cloudShas`, with only the first track per hash kept, original order inside each group.
  - `missingFromDevice(rows: {title, artist}[], local: {title, artist}[]): rows[]` (cloud rows whose `trackKey` matches no local track).
  - `errorText(reason: string): string` for `pro`, `terms`, `size`, `cap`, `blocked`, `sha`, `gone`, and any other value (generic "Couldn't reach your cloud library. Check your connection.").
  - `runQueue(items: any[], step: (item) => Promise<'done' | 'skip'>, shouldStop: () => boolean): Promise<{ done: number, skipped: number, stopped: string | null }>`: runs sequentially; `step` may throw an error with `.reason`; reasons `pro`, `terms`, `cap` stop the queue with `stopped = reason`; `size`, `blocked`, `sha` skip that item and continue; any other error stops with `stopped = 'net'`; `shouldStop()` is checked before each item (`stopped = 'paused'`).

- [ ] **Step 1: Write the failing tests** in `tests/librarysync.test.js`:

```js
test('fmtBytes', () => { assert.deepEqual([0, 512, 12288, 335544320, 1610612736].map(fmtBytes), ['0 B', '512 B', '12 KB', '320 MB', '1.5 GB']) })
test('usedBytes counts ready and pending only', () => { assert.equal(usedBytes([{ size: 5, status: 'ready' }, { size: 3, status: 'pending' }, { size: 9, status: 'removed' }]), 8) })
test('lapse states and days left', () => {
  const end = Date.parse('2026-12-01T00:00:00Z'), day = 864e5, at = () => ({ pro_until: new Date(end).toISOString() })
  assert.deepEqual(lapse(at(), end - 1), { state: 'pro', daysLeft: 0 })
  assert.deepEqual(lapse(at(), end + 1), { state: 'grace', daysLeft: 30 })
  assert.deepEqual(lapse(at(), end + 29.5 * day), { state: 'grace', daysLeft: 1 })
  assert.equal(lapse(at(), end + 30 * day + 1).state, 'gone');  assert.equal(lapse(null, end).state, 'none')
})
test('uploadAllowed', () => { assert.equal(uploadAllowed({ type: 'cellular' }, true), false); assert.equal(uploadAllowed({ type: 'wifi' }, true), true); assert.equal(uploadAllowed({}, true), true); assert.equal(uploadAllowed(undefined, true), true); assert.equal(uploadAllowed({ type: 'cellular' }, false), true) })
test('nextUploads dedupes by hash and orders unhashed first', () => {
  const tracks = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
  const sha = new Map([['a', 'h1'], ['b', 'h1'], ['c', 'h2']])   // d has no hash yet; h2 is already in the cloud
  assert.deepEqual(nextUploads(tracks, sha, new Set(['h2'])).map(t => t.id), ['d', 'a'])
})
test('missingFromDevice matches on title and artist like collaborative playlists', () => {
  const rows = [{ title: 'Song', artist: 'Art' }, { title: 'Other', artist: 'Art' }]
  assert.deepEqual(missingFromDevice(rows, [{ title: ' SONG ', artist: 'art' }]), [rows[1]])
})
test('runQueue stops on cap and keeps what was done', async () => { /* items 1..4; step throws {reason:'cap'} on 3 -> { done: 2, skipped: 0, stopped: 'cap' } and item 4 never runs */ })
test('runQueue skips oversize and blocked files but stops on pro, terms and unknown errors', async () => { /* one case per reason; 'size' on item 2 of 3 -> done 2, skipped 1, stopped null; plain Error -> stopped 'net' */ })
test('runQueue honours shouldStop', async () => { /* shouldStop true from the second item -> done 1, stopped 'paused' */ })
test('client and server constants agree', async () => { /* import both modules; assert MAX_FILE, QUOTA, GRACE_DAYS equal */ })
```

  Write the three commented bodies as real code with the assertions stated in their comments.
- [ ] **Step 2: Run to verify it fails.** Run: `node --test tests/librarysync.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `src/librarysync.js` to the signatures above.
- [ ] **Step 4: Run to verify it passes.** Run: `npm test`. Expected: all tests pass.
- [ ] **Step 5: Commit**

```bash
git add src/librarysync.js tests/librarysync.test.js tests/library.test.js
git commit -m "feat: library sync client rules"
```

---

### Task 4: Edge Functions

**Files:**
- Create: `supabase/functions/library-sync/index.ts`, `supabase/functions/library-cleanup/index.ts`

**Interfaces:**
- Consumes: everything exported by `_shared/library.js` (Task 2); tables and RPCs from Task 1.
- Env (Deno secrets, set by the owner): `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `CLEANUP_SECRET`, `CLEANUP_LIVE` (optional, `'true'` to delete), plus the built-in `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- Produces: `POST library-sync` (JWT required; the caller is identified by calling `${SUPABASE_URL}/auth/v1/user` with their token). JSON body `{ action, ... }`:
  - `upload { sha256, size, name, title, artist, album, duration }` returns `{ exists: true, id }` when the caller already has a `ready` row for that hash; otherwise first deletes the caller's stale `pending` rows (and their R2 objects), runs `checkUpload` (blocked = hash in `blocked_hashes`; terms = a `library_terms` row; used = sum of the caller's `ready` and `pending` sizes), inserts a `pending` row (a unique violation on `(user_id, sha256)` returns the existing row's state instead of failing), and returns `{ id, url, headers: { 'Content-Length': '<size>' } }`, a presigned PUT valid 15 minutes with `content-length` signed. A refusal is HTTP 403 `{ reason }`.
  - `commit { id }`: loads the caller's `pending` row, HEADs the R2 object; if `commitOk` the row becomes `ready` and the reply is `{ ok: true }`; otherwise the row and the object are deleted and the reply is 409 `{ reason: 'size' }`.
  - `download { id }`: the caller's own `ready` row only, and only while `inGrace(sub, now)`; otherwise 403 `{ reason: 'gone' }`. Returns `{ url, name }`, a presigned GET valid 10 minutes with `response-content-disposition` set to an attachment named `cleanName(name)`.
  - `remove { id }`: the caller's own row; deletes the R2 object, then the row; `{ ok: true }`.
  - Any other action: 400. Errors never include secrets or SQL text.
- Produces: `POST library-cleanup` with header `Authorization: Bearer <CLEANUP_SECRET>` (deployed with `--no-verify-jwt`; wrong secret is 401). Calls `library_cleanup_list(200)`. Dry run (default) returns `{ dry: true, would: [{ id, user_id, why }] }` and deletes nothing. When `CLEANUP_LIVE === 'true'` it deletes each R2 object, and only after a successful delete (or a 404) deletes the row; returns `{ dry: false, deleted: n }`.

- [ ] **Step 1: Implement `library-sync/index.ts`.** Presign with `AwsClient` from `npm:aws4fetch` (region `auto`, service `s3`, endpoint `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com/<R2_BUCKET>/<key>`); set `X-Amz-Expires` on the URL before signing with `signQuery: true`; for PUT sign the `Content-Length` header. Read rows with the service role over PostgREST like `billing-webhook/index.ts` does. Keep every decision in the shared module; the file only moves data.
- [ ] **Step 2: Implement `library-cleanup/index.ts`** as specified; compare the secret in constant time (reuse the approach of `verifySignature`'s `subtle` compare, or compare equal-length digests).
- [ ] **Step 3: Check what can be checked.** Run: `deno check supabase/functions/library-sync/index.ts supabase/functions/library-cleanup/index.ts` if `deno` is installed. Expected: no errors. If `deno` is not installed, say so in the report; the files then get a careful read only. Do NOT deploy and do NOT set secrets.
- [ ] **Step 4: Commit**

```bash
git add supabase/functions/library-sync supabase/functions/library-cleanup
git commit -m "feat: library sync and cleanup functions"
```

---

### Task 5: Client data layer

**Files:**
- Create: `src/cloud.js`
- Modify: `src/store.js`, `src/supabase.js`, `src/commands.js`, `src/local.js`
- Test: `tests/librarysync.test.js` (add `sha256Hex` test; `src/cloud.js` itself imports the browser store, so only `sha256Hex` is split into the pure `src/librarysync.js`)

**Interfaces:**
- Consumes: Task 3 rules; `supabase` from `./supabase`; `importFiles`, `localFile`, `loadLocal` from `./local`; idb-keyval `get`/`set`.
- Produces in `src/librarysync.js`: `sha256Hex(blob: Blob): Promise<string>` (SubtleCrypto over `await blob.arrayBuffer()`; lower-case hex).
- Store: persisted `sync: { on: false, wifiOnly: true }` (device preferences); not persisted `cloud: { rows: [], terms: undefined, busy: false, stopped: null, done: 0, total: 0 }` (add `'cloud'` to the `partialize` exclusion list; `terms`: `undefined` = not loaded, `false`, `true`).
- Produces in `src/cloud.js`:
  - `cloudCall(action: string, body?: object): Promise<any>`: `supabase.functions.invoke('library-sync', { body: { action, ...body } })`; on an error response reads the JSON body and throws `Object.assign(new Error(errorText(reason)), { reason })`; any other failure throws with `reason: 'net'`.
  - `refreshCloud(): Promise<void>`: selects the caller's `library_files` rows where `status = 'ready'` (explicit columns) and their `library_terms` row, and sets `cloud.rows` and `cloud.terms`; does nothing when signed out; ignores a stale response (sequence counter, as `refreshCollabs` does).
  - `acceptTerms(): Promise<void>`: `rpc('accept_library_terms')`, then `refreshCloud()`.
  - `uploadTrack(track): Promise<'done' | 'skip'>`: reads `localFile(track.id)`; skips (`'skip'`) when the file is missing; hashes it (cached in idb under `sha:<id>` together with the file's size, reused only when the size still matches); calls `upload`; when `exists` returns `'done'`; otherwise `PUT`s the file to the signed URL with the returned headers, then `commit`; a PUT that fails or `commit` that returns `size` throws with that reason.
  - `downloadRow(row): Promise<void>`: `download` for a link, fetch it into a `File` named `row.name`, `importFiles([file])`, then update `state.local` and `state.localArt` the way `pickLocalFiles` in `src/commands.js` does; caches `sha:<id>` for the new local track.
  - `removeRow(row): Promise<void>`: `remove`, then `refreshCloud()`.
  - `runSync(): Promise<void>`: no-op unless signed in, `isPro(planSub)`, `sync.on`, `cloud.terms === true`, `uploadAllowed(navigator.connection, sync.wifiOnly)` and not already `busy`; builds the queue with `nextUploads(local, shaById, cloudShas)` (hashing unhashed tracks first), runs `runQueue` with `uploadTrack`, writes progress to `cloud` (`done`, `total`, `stopped`), then `refreshCloud()`. A stop reason of `net` is retried at the next trigger, never in a loop.
- Triggers: `setUser` and the existing focus listener in `src/supabase.js` call `refreshCloud()` then `runSync()`; `pickLocalFiles` in `src/commands.js` calls `runSync()` after an import; sign-out resets `cloud` and `sync` stays. The `online` window event calls `runSync()`.

- [ ] **Step 1: Write the failing test** `sha256Hex` in `tests/librarysync.test.js`:

```js
test('sha256Hex of a known blob', async () => {
  assert.equal(await sha256Hex(new Blob(['abc'])), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})
```

- [ ] **Step 2: Run to verify it fails.** Run: `node --test tests/librarysync.test.js`. Expected: FAIL (`sha256Hex` not exported).
- [ ] **Step 3: Implement `sha256Hex`, the store fields, and `src/cloud.js`** to the signatures above. Importing a song must stay exactly as fast and as reliable as today: a thrown error anywhere in sync is caught in `runSync` and never reaches the import flow.
- [ ] **Step 4: Run tests and build.** Run: `npm test` then `npx vite build`. Expected: all tests pass; build succeeds.
- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "feat: cloud library data layer"
```

---

### Task 6: Preferences, terms and lapse notice

**Files:**
- Modify: `src/views/Preferences.jsx`, `src/views/Misc.jsx`, `src/App.jsx`, `src/styles.css`, `.env.example`
- Create: `src/terms.js`

**Interfaces:**
- Consumes: store `sync`, `cloud`, `planSub`; `acceptTerms`, `refreshCloud`, `runSync`; `lapse`, `usedBytes`, `fmtBytes`, `QUOTA`, `errorText`.
- Produces: `TAKEDOWN_EMAIL = import.meta.env.VITE_TAKEDOWN_EMAIL` and `TERMS` (an array of short paragraphs, labelled in a comment as a draft for the owner to review) in `src/terms.js`; `.env.example` gains `VITE_TAKEDOWN_EMAIL=`.

- [ ] **Step 1: Add a "Library sync" section to Preferences**, shown only when signed in, `TAKEDOWN_EMAIL` is set and the user is Pro or `lapse(...).state === 'grace'`. Rows: a `Toggle` "Sync my library" (turning it on without accepted terms opens the terms dialog first, and the toggle stays off until accepted); a usage bar with `fmtBytes(used) of 10 GB`; on Android a "Wi-Fi only" toggle (default on); the status line from `cloud` (`Uploading 3 of 12`, `Up to date`, or the `errorText` of `stopped`); and a link "Open cloud library" to the screen from Task 7. In grace, show "Your Pro ended. Your cloud files stay for N more days, then they're deleted." and hide the sync toggle (no uploads).
- [ ] **Step 2: Add `dialog: { terms: true }` to `Misc.jsx`:** the `TERMS` paragraphs, the takedown email as a plain `mailto:` link, a Cancel button and an "I agree" button that calls `acceptTerms()` then turns `sync.on` on and calls `runSync()`.
- [ ] **Step 3: Add the lapse notice** in `src/App.jsx`: while in grace and the user has at least one cloud file, a dismissible-per-session banner using the same markup as the shared-playlist lapsed banner in `src/views/Collab.jsx`, with the days left.
- [ ] **Step 4: Update `PRO_PERKS`** in `src/views/Preferences.jsx` to `['Listen together rooms of 5', 'Your music library synced across your devices', 'Collaborative playlists', 'Listening stats']`.
- [ ] **Step 5: Check.** Run: `npm test` and `npx vite build`. Expected: pass. With `npm run dev` signed out and `VITE_TAKEDOWN_EMAIL` unset, Preferences must show no Library sync section and no console errors; report what could not be checked signed in.
- [ ] **Step 6: Commit**

```bash
git add src .env.example
git commit -m "feat: library sync settings, terms and lapse notice"
```

---

### Task 7: Cloud library screen

**Files:**
- Create: `src/views/Cloud.jsx`
- Modify: `src/App.jsx` (route `{ name: 'cloud' }`), `src/parts/Library.jsx` (an entry "Cloud library" under the same condition as the Preferences section), `src/styles.css`

**Interfaces:**
- Consumes: store `cloud.rows`, `local`; `missingFromDevice`, `fmtBytes`, `errorText`; `downloadRow`, `removeRow`, `refreshCloud`.

- [ ] **Step 1: Build the screen:** header with the usage bar; "Download all missing (N)" button (runs `downloadRow` for each `missingFromDevice` row sequentially and stops at the first error with its `errorText`); a list of rows (title, artist, `fmtBytes(size)`, "On this device" when matched, else a "Download" button); a row menu with "Remove from cloud" and a confirm that says the copy on other devices is not deleted. Refresh on open and on window focus. In grace the Download buttons work and nothing offers upload.
- [ ] **Step 2: Wire the route and the Library entry.** Use the existing row and screen markup (`Collab.jsx` is the closest model); no new component library.
- [ ] **Step 3: Check.** Run: `npm test` and `npx vite build`. Expected: pass. State what was not exercised (anything signed in).
- [ ] **Step 4: Commit**

```bash
git add src
git commit -m "feat: cloud library screen"
```

---

### Task 8: Docs and operations

**Files:**
- Create: `docs/ops/library-sync.md`
- Modify: `PRODUCT.md`, `docs/superpowers/specs/2026-12-17-calify-pro-design.md`, `src/terms.js` (final draft text)

- [ ] **Step 1: Write `docs/ops/library-sync.md`:** (1) creating the R2 bucket (private, no public access, a CORS rule allowing `PUT` and `GET` from the app's origins with `Content-Length` and `Content-Type` headers) and an API token scoped to that bucket; (2) the secrets to set with `npx supabase secrets set`; (3) deploy commands (`library-sync` with JWT verification on, `library-cleanup` with `--no-verify-jwt`); (4) scheduling the cleanup with `pg_cron` and `pg_net` (SQL given, secret from Vault), starting dry-run and how to review `would[]` before setting `CLEANUP_LIVE=true`; (5) the takedown procedure: `select public.takedown_hash('<sha256>')`, then run the cleanup, and how to find the hash from a reported song (`select user_id, sha256 from library_files where title ilike ...`); (6) the release order below.
- [ ] **Step 2: Reword `PRODUCT.md`** so Pro includes a synced library (files stored only for the owner, never shared), and add a "Phase 4 cloud library sync decisions" section to the spec containing the Rulings above.
- [ ] **Step 3: Finalize the draft terms text in `src/terms.js`:** you own what you upload and may only upload music you have the right to keep; your files are private to you and never shared with other users; files are deleted 30 days after Pro ends; Calify may remove files after a valid rights-holder complaint; where to send one (`TAKEDOWN_EMAIL`). Mark the file's header comment "Draft: have this reviewed before launch."
- [ ] **Step 4: Check.** Run: `npm test` and `npx vite build`. Expected: pass.
- [ ] **Step 5: Commit**

```bash
git add docs PRODUCT.md src/terms.js
git commit -m "docs: library sync operations, terms draft and product wording"
```

---

## Release order (owner, after the final review)

1. R2 bucket and token; `supabase secrets set` for the R2 values and `CLEANUP_SECRET`.
2. Apply the migration and run the rolled-back check (the controller does this after a yes).
3. Deploy both functions; try one upload and one download with a Pro test account.
4. Review the terms text; set `VITE_TAKEDOWN_EMAIL`; ship the client.
5. Schedule cleanup in dry-run; read a few days of `would[]`; only then set `CLEANUP_LIVE=true`.

The client section stays hidden until `VITE_TAKEDOWN_EMAIL` is set, so shipping a build before steps 1 to 3 is safe but useless.
