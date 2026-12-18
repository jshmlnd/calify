# Calify Pro, Phase 2: Listening Stats Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record every real listen for signed-in users and show Pro users private top tracks, artists and albums plus total listening time, for the last week, month, year or all time.

**Architecture:** The app counts seconds actually heard (seeking and pausing don't count) and logs one row per listen to a `plays` table, through a small offline queue so plays on a plane aren't lost. Nobody can read `plays` directly: a Pro-only RPC `my_stats(range)` returns the top lists, so a Free or lapsed user's stats stay hidden on the server while their plays keep being recorded.

**Tech Stack:** Supabase (Postgres, RLS, RPC), React and zustand (`src/`), `node --test` (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-17-calify-pro-design.md`. Phase 1 plan: `docs/superpowers/plans/2026-12-17-calify-pro-phase-1.md` (already merged: `src/plan.js` has `isPro`, `src/billing.js` has `openCheckout`, the DB has `public.is_pro(uuid)`).

## Global Constraints

- Stats are Pro only and private: only you can see them, there is no public sharing. (Spec: "Stats are private to you by default.")
- Top lists (tracks, artists, albums) plus total hours, for week, month, year and all time. No listening-by-hour charts, streaks or yearly recap. (Spec non-goals.)
- A listen counts after 30 seconds heard or half the track, whichever is shorter. (Spec: "my call", confirmed by the plan being approved.)
- Plays keep being recorded when the user is not Pro (so upgrading or resubscribing shows history); only reading is gated. (Spec: lapsed users' stats "keep being recorded but are hidden".)
- Nothing is logged in a Private Session, when signed out, or when Supabase isn't configured.
- Local music only: titles and artists are logged, never audio. No dependencies are added. Tests use `node:test` in `tests/*.test.js`.
- Copy follows `PRODUCT.md`'s voice: plain, short, friendly.

## My calls (not in the spec)

- Ranges are rolling windows (last 7, 30 and 365 days), not calendar weeks and months.
- Every signed-in user's plays are recorded, not only Pro users', so a new subscriber sees their history straight away.
- A song is "the same song" when its lower-cased title and artist match, so the same track on two devices counts once together.
- Top lists show 10 rows each.
- Offline plays go into a small persisted queue (500 entries) and upload later; a play older than 60 days or dated in the future is clamped by the database instead of rejected, so one bad row can never block the queue.
- Listening gaps up to 3 seconds between `timeupdate` events count as playing; anything larger is a seek and doesn't count. Android with the screen off can fire events slowly, so a very sparse phone may undercount slightly (known limit).

## Review Focus

- Dragging the progress bar to the end of a long song does not count as a listen; pausing for an hour doesn't either. Tested in Task 1.
- Songs shorter than a minute count after half their length; a song with unknown duration counts after 30 seconds. Tested in Task 1.
- Private Session, signed-out and offline plays: private and signed-out log nothing; offline plays upload once later and only for the account that played them (a second account signing in on the same device must not receive them). Tested in Tasks 1 and 3.
- A Free or lapsed user's `my_stats` call is refused by the database, while their `plays` rows are still being added. Checked in Task 2.
- Retrying an upload never duplicates a play. Checked in Task 2 (unique key) and Task 3.

---

### Task 1: Listen counting rules

**Files:**
- Create: `src/stats.js`, `tests/stats.test.js`

**Interfaces:**
- Produces: `MAX_GAP = 3`, `MAX_PENDING = 500`, `PENDING_DAYS = 55`;
  `listenThreshold(duration: number) -> number` (seconds needed to count: `min(30, duration / 2)` when `duration` is a positive finite number, else 30);
  `newListen() -> { last: number | null, secs: number, done: boolean, fired: boolean }`;
  `listenStep(s, t: number, duration: number) -> s'` (adds `t - last` to `secs` only when it is greater than 0 and at most `MAX_GAP`; always moves `last` to `t`; sets `done` and `fired: true` on the call where `secs` first reaches the threshold, and `fired: false` on every other call);
  `trackKey(track) -> string` (lower-cased, trimmed `title` and `artist` joined by `\u0000`);
  `playRow(track, secs: number, at: number, uid: string) -> { uid, track_key, title, artist, album, secs, played_at }` (strings cut to 200 characters, `secs` rounded and clamped to 1 to 86400, `played_at` an ISO string of `at`);
  `pendingFor(queue, uid: string, now: number) -> { mine: row[], rest: row[] }` (`mine` are this account's rows no older than `PENDING_DAYS`; rows older than that are dropped from both lists);
  `capPending(queue) -> row[]` (keeps the newest `MAX_PENDING`).

- [ ] **Step 1: Write the failing tests** in `tests/stats.test.js`:
  - `listenThreshold`: `200 -> 30`, `40 -> 20`, `0 -> 30`, `NaN -> 30`, `Infinity -> 30`, `undefined -> 30`.
  - Walking `listenStep` forward in 0.25 s ticks on a 200 s song: `fired` is true exactly once, at the tick where `secs` reaches 30, and `done` stays true after.
  - A seek: ticks 0, 0.25, then jump to 150, then 150.25: `secs` is 0.5 (the jump adds nothing). A jump backwards adds nothing either. A pause (no ticks) adds nothing.
  - A 40 s song fires after 20 s of ticks; a song with `duration` 0 fires after 30 s.
  - `trackKey({ title: ' Hello ', artist: 'ADELE' })` equals `trackKey({ title: 'hello', artist: 'Adele' })`, and differs when the artist differs.
  - `playRow` cuts a 500-character title to 200, rounds `secs` 29.6 to 30, clamps `secs` 0 to 1 and 999999 to 86400, and tolerates a missing album (empty string).
  - `pendingFor`: returns only the given uid's rows in `mine` and the other account's in `rest`; a row older than 55 days appears in neither.
  - `capPending` keeps the newest 500 of 501 entries (the oldest is gone).
- [ ] **Step 2: Run `npm test`.** Expected: FAIL (module missing).
- [ ] **Step 3: Implement `src/stats.js`** to the signatures above. It imports nothing, so node can test it.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `src/stats.js tests/stats.test.js`, message `feat: listen counting rules`.

### Task 2: Database: plays and my_stats

**Files:**
- Create: `supabase/migrations/20261218000000_stats.sql`

**Interfaces:**
- Produces: table `public.plays (id bigint generated always as identity primary key, user_id uuid not null default auth.uid() references public.profiles on delete cascade, track_key text not null, title text not null, artist text not null default '', album text not null default '', secs int not null, played_at timestamptz not null default now(), unique (user_id, track_key, played_at))`, with length checks (`title`, `artist`, `album` at most 200 characters) and `secs between 1 and 86400`; function `public.my_stats(p_range text) -> jsonb`.
- `my_stats` returns `{ plays: int, secs: int, tracks: [{ title, artist, plays, secs }], artists: [{ artist, plays, secs }], albums: [{ album, artist, plays, secs }] }`, each list at most 10 entries ordered by `plays` then `secs`, both descending. `p_range` is `'week'` (7 days), `'month'` (30), `'year'` (365) or `'all'`.

- [ ] **Step 1: Write the migration** in the style of the existing ones:
  - `plays`: RLS on, `revoke all` from `anon, authenticated`, `grant insert` to `authenticated`, and one policy: insert only with `user_id = (select auth.uid())`. There is no select, update or delete policy, so nobody reads `plays` directly.
  - A `before insert` trigger `plays_clamp_time` (security definer, `set search_path = ''`, execute revoked from `public, anon, authenticated`) that sets `played_at` to `least(greatest(new.played_at, now() - interval '60 days'), now())`.
  - `my_stats(p_range)`: `security definer`, `set search_path = ''`, `stable`. If `not public.is_pro(auth.uid())` raise `'Calify Pro is needed for stats'` with `errcode = 'P0001'` and `hint = 'pro'`; an unknown `p_range` raises `'Unknown range'`. Group tracks by `track_key`, artists by `lower(artist)`, albums by `lower(album), lower(artist)` (skipping empty albums), using `max(title)` and similar for display text. Revoke execute from `public, anon`; grant to `authenticated`.
- [ ] **Step 2: Apply to production** with `npx supabase db push --remote`, **only after the user says yes** (it changes the live project). Expected: the migration applies with no error.
- [ ] **Step 3: Verify the Review Focus items** with a rolled-back write check like the one used in phase 1 (a `do $$` block that ends with `raise exception 'CHECKS PASSED (rolled back)'`, run with `npx supabase db query --remote --yes -f <file>`, which needs the user's go-ahead for production writes). It must prove, for a real profile id `<uid>`: as `authenticated`, inserting two plays succeeds; inserting the same `(track_key, played_at)` twice fails on the unique key; a play dated tomorrow comes back clamped to now; `select` on `plays` is denied; `my_stats('week')` raises the Pro error for a Free user; after giving the user a future `pro_until` it returns `plays = 2`, a `tracks` list with the right counts, and an unknown range raises `Unknown range`. Then confirm with a read-only query that the table holds zero test rows.
- [ ] **Step 4: Commit** the migration, message `feat: plays table and my_stats`.

### Task 3: Recording listens in the app

**Files:**
- Create: `src/listens.js`
- Modify: `src/player.js` (`load` and the first `timeupdate` listener), `src/store.js` (add `pendingPlays: []`, persisted), `src/supabase.js` (flush after sign-in and when the browser comes online)

**Interfaces:**
- Consumes: Task 1's `newListen`, `listenStep`, `playRow`, `pendingFor`, `capPending`.
- Produces: `startListen(track) -> void` (called when a track is loaded), `tickListen(t: number, duration: number) -> void` (called on `timeupdate`), `flushPlays() -> Promise<void>`.

- [ ] **Step 1: Implement `src/listens.js`.** `startListen` resets the listen state and remembers the track. `tickListen` calls `listenStep`; on `fired`, and only when signed in with Supabase configured and not in a Private Session, it appends `playRow(track, state.secs, Date.now(), user.id)` to `store.pendingPlays` (through `capPending`) and calls `flushPlays()`. `flushPlays` takes `pendingFor(queue, user.id, Date.now())`, does nothing when offline or when `mine` is empty, otherwise inserts `mine` (without `uid`) with `supabase.from('plays').upsert(rows, { onConflict: 'user_id,track_key,played_at', ignoreDuplicates: true })`. On success it sets the queue to `rest` (so the other account's rows stay, and stale rows are gone); on failure it leaves the queue alone. It never throws.
- [ ] **Step 2: Wire it in.** In `src/player.js` call `startListen(track)` in `load` beside `setLastPlayed`, and `tickListen(audio.currentTime, audio.duration)` in the `timeupdate` listener at line 162. Check how repeat-one loops: if `next(true)` replays the same song without calling `load`, call `startListen` there too so each loop counts once. In `src/supabase.js` call `flushPlays()` at the end of `setUser` and on the window's `online` event. Add `pendingPlays` to the store's persisted state.
- [ ] **Step 3: Verify.** `npm test` passes and `npx vite build` succeeds. By hand in the running app (`npm run dev`) with a signed-in account: play a short song past its threshold and confirm one row in `plays` with a read-only query (`select title, secs from public.plays order by id desc limit 3`, via `npx supabase db query --remote --read-only`); turn on Private Session and confirm no new row; go offline, play past the threshold, go online, and confirm exactly one row arrives. State which of these you could not do.
- [ ] **Step 4: Commit** the touched files, message `feat: record listens`.

### Task 4: Stats screen

**Files:**
- Create: `src/views/Stats.jsx`
- Modify: `src/App.jsx` (route `stats`), `src/parts/TopBar.jsx` (menu entries), `docs/superpowers/specs/2026-12-17-calify-pro-design.md` (record the calls above)

**Interfaces:**
- Consumes: `isPro` (`src/plan.js`), `openCheckout` (`src/billing.js`), `supabase.rpc('my_stats', { p_range })`, the same `useAsync` helper `src/views/Profile.jsx` uses, Task 2's return shape.

- [ ] **Step 1: Build `Stats`.** Four range chips (This week, This month, This year, All time) in the `chip on` style used in Preferences, defaulting to month. A summary line with total listening time (minutes under one hour, otherwise hours with one decimal) and play count, then three lists (Top songs, Top artists, Top albums) of numbered rows showing the name, the artist for songs and albums, and "N plays". Empty state: "Play some music and your stats will show up here." A Free or lapsed user (`!isPro(planSub)`) doesn't call the RPC: they see one short card, "Stats are part of Calify Pro. Your listening is still being counted, so they'll be waiting when you upgrade.", with the same Upgrade button and `$4 a month` line as the Preferences section. Stats are for the signed-in user only; signed out shows "Sign in to see your stats." A failed request shows a retry line, not a blank page.
- [ ] **Step 2: Route and menu.** Add `case 'stats': return <Stats />` to `View` in `src/App.jsx`. Add `{ label: 'Listening stats', onClick: () => useStore.getState().go({ name: 'stats' }) }` to `avatarMenu` (signed-in only, beside Preferences) and to `mobileAvatarMenu`.
- [ ] **Step 3: Verify.** `npm test` and `npx vite build` pass. By hand: as a Free account the card shows and no RPC call goes out (check the network tab); after giving the account a future `pro_until`, the lists show the plays from Task 3 and switching ranges reloads them. State which of these you could not do.
- [ ] **Step 4: Update the spec** with the calls in "My calls" (rolling ranges, record for everyone, track identity, top 10, offline queue).
- [ ] **Step 5: Commit** the touched files, message `feat: listening stats screen`.

---

## Self-review

- **Spec coverage:** top lists plus total hours for week, month, year and all time (Tasks 2 and 4); private by default (no direct read policy, own-only RPC); Pro only (server-side in `my_stats`, UI card in Task 4); keeps recording after a lapse (Task 3 records for every signed-in user); the 30-second or half-the-song rule (Task 1).
- **Known limits:** plays on a signed-out device are not recorded (nothing to attribute them to). A client could insert fake plays for itself, which only affects its own stats. Sparse `timeupdate` events on Android with the screen off may undercount slightly.
