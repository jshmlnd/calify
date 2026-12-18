# Calify Pro, Phase 3: Collaborative Playlists Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pro users can create a playlist that friends join with an invite code. Everyone adds and removes songs, and each person's app plays the songs they own and marks the rest "not in your library".

**Architecture:** The shared list lives on the server as metadata only (title, artist, album, duration; never audio). Each member's app fetches it and matches every row to their own local files by lower-cased title and artist (the same key as stats). All mutations that change membership go through database functions; adding and removing songs use row-level security. "Pro" is checked in the database at the moment of every write, so a lapsed member keeps read-only access.

**Tech Stack:** Supabase (Postgres, RLS, RPC), React and zustand (`src/`), `node --test` (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-17-calify-pro-design.md`. Earlier phases are merged: `src/plan.js` (`isPro`, `roomCap`), `src/billing.js` (`openCheckout`), `src/stats.js` (`trackKey`, which strips NUL and joins title and artist with the unit separator), `public.is_pro(uuid)`, and the three-state `planSub` in the store (`undefined` = not loaded, `null` = loaded and not Pro, a row = loaded).

## Global Constraints

- Every collaborator needs Pro, to create, to join and to add or remove songs. A member whose Pro has lapsed keeps read access and cannot add, remove or join anything new. (Spec.)
- A playlist stores titles and artists, not audio. No file ever leaves a device. A song a member doesn't own shows "not in your library" and is skipped when playing. (Spec.)
- At most 10 members per playlist (the owner counts) and 500 songs. (Spec "my call".)
- Plan state is checked on the server at write time; the app only hides buttons.
- Postgres text cannot hold NUL (error 22P05): every string sent to the server must go through the same cleaning as `src/stats.js` (`trackKey`, and strip NUL from title, artist, album). Strings are cut to 200 characters.
- Songs received from a Listen together host (`fromHost`) can't be added, as with local playlists.
- No dependencies are added. Tests use `node:test` in `tests/*.test.js`. Copy follows `PRODUCT.md`'s voice: plain, short, friendly.

## My calls (not in the spec)

- Joining is by an invite code, not a link: 10 characters from `0-9A-F`, shown as `XXXXX-XXXXX`, made from `gen_random_uuid()` (strong randomness). The owner can see and reset the code; resetting it doesn't remove existing members. Link-based joining (a web page, deep link) is later work.
- Songs are listed in the order they were added; no reordering. The same song (same title and artist) can be in a playlist only once.
- Other members update by polling: a playlist refetches when opened, when the window regains focus, and every 20 seconds while open. Realtime push is later work.
- The owner can't be removed or leave: they delete the playlist instead. Removing a song: its adder or the owner. Renaming and deleting: the owner.
- Deleting a user's account removes their memberships; songs they added stay.

## Review Focus

- A lapsed or Free member cannot add or remove songs or join a playlist, but can still read it; a non-member can read nothing, including the invite code. Checked in Task 2.
- A wrong, reset or malformed invite code, a full playlist and a non-Pro joiner each fail with the right message and add nobody. Checked in Tasks 1 and 2.
- A song the member doesn't own is shown as unavailable and skipped by Play without breaking the queue; the same song with different capitalization or spacing still matches. Tested in Task 1.
- Only the person who added a song or the owner can remove it; only the owner renames or deletes; leaving removes only yourself; the owner can't be removed. Checked in Task 2.
- Adding the same song twice, or two people adding it at once, leaves one row and says "Already in". Checked in Tasks 1 and 2.

---

### Task 1: Collaborative playlist rules

**Files:**
- Create: `src/collab.js`, `tests/collab.test.js`

**Interfaces:**
- Consumes: `trackKey(track) -> string` from `src/stats.js`.
- Produces: `COLLAB_MEMBERS = 10`, `COLLAB_TRACKS = 500`, `POLL_MS = 20000`;
  `collabRow(track) -> { track_key, title, artist, album, duration }` (title, artist and album with NUL stripped and cut to 200 characters, `track_key` from the cut values, `duration` an integer between 0 and 86400, 0 for anything unusable);
  `matchTracks(rows, library) -> Array<{ ...row, id: string, match: Track | null }>` where `rows` are server rows, `library` is an array of local tracks, `id` is `'collab:' + row.track_key`, and `match` is the first library track whose `trackKey` equals the row's `track_key` (or `null`);
  `playable(matched) -> Track[]` (the `match` of every row that has one, in order);
  `canEdit({ member, pro }) -> boolean` (true only when both are true);
  `normalizeCode(text) -> string | null` (upper-cases, drops anything not a letter or digit, returns the 10 characters if they are all `0-9A-F`, else `null`) and `formatCode(code) -> string` (`'ABCDE12345'` becomes `'ABCDE-12345'`);
  `collabError(err) -> string` (maps a Supabase error to a friendly sentence by its `hint` or `code`: hint `pro` -> "Collaborative playlists are part of Calify Pro."; `full` -> "This playlist is full."; `code` -> "That invite code didn't work."; `limit` -> "This playlist has reached 500 songs."; `owner` -> "Only the owner can do that."; code `23505` -> "Already in this playlist."; anything else, or no error shape at all -> "Couldn't do that. Check your connection.").

- [ ] **Step 1: Write the failing tests** in `tests/collab.test.js`:
  - `collabRow`: a 500-character title and artist are cut to 200 and the key is at most 401 characters; a title containing a NUL has none in any field; a missing album is `''`; `duration` 183.6 becomes 184, `NaN`, negative and 999999 become 0, 0 and 86400.
  - `matchTracks`: a row for "Hello / Adele" matches a library track titled " HELLO " by "adele"; an unmatched row has `match: null`; the first of two matching library tracks wins; `id` is `'collab:' + track_key`; an empty library matches nothing.
  - `playable` keeps order and skips unmatched rows; `[]` for none.
  - `canEdit`: true only for `{ member: true, pro: true }`; false for the other three combinations and for `{}`.
  - `normalizeCode`: `' abcde-12345 '` gives `'ABCDE12345'`; 9 characters, 11 characters, a `G`, and an empty string or `null` give `null`; `formatCode('ABCDE12345')` is `'ABCDE-12345'`.
  - `collabError`: each of the hints and `23505` above gives its sentence; `null`, `undefined` and `{}` give the fallback.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL (module missing).
- [ ] **Step 3: Implement `src/collab.js`** to the signatures above. It imports only `trackKey` from `./stats.js`, so node can test it. Export a small `clean` or reuse the cleaning in `stats.js` rather than duplicating the NUL strip: if `stats.js` doesn't export it, export it there (no behavior change) and import it.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `src/collab.js tests/collab.test.js` (and `src/stats.js` if touched), message `feat: collaborative playlist rules`.

### Task 2: Database: collaborative playlists

**Files:**
- Create: `supabase/migrations/<next timestamp after 20261218000000>_collab_playlists.sql`

**Interfaces:**
- Produces tables: `public.collab_playlists (id uuid pk default gen_random_uuid(), owner uuid not null references public.profiles on delete cascade, name text not null check (char_length(name) between 1 and 80), invite_code text not null unique, created_at timestamptz default now(), updated_at timestamptz default now())`; `public.collab_members (playlist_id uuid references collab_playlists on delete cascade, user_id uuid references public.profiles on delete cascade, joined_at timestamptz default now(), primary key (playlist_id, user_id))`; `public.collab_tracks (id bigint identity pk, playlist_id uuid not null references collab_playlists on delete cascade, track_key text not null check (char_length(track_key) <= 500), title text not null check (char_length(title) <= 200), artist text not null default '' check (char_length(artist) <= 200), album text not null default '' check (char_length(album) <= 200), duration int not null default 0 check (duration between 0 and 86400), added_by uuid not null default auth.uid() references public.profiles on delete set null, added_at timestamptz default now(), unique (playlist_id, track_key))`. (`added_by` is nullable in practice because of `on delete set null`; drop `not null` on it.)
- Produces functions (all `security definer`, `set search_path = ''`, execute revoked from `public, anon`, granted to `authenticated`; errors use `errcode 'P0001'` and a `hint` of `pro`, `full`, `code`, `limit` or `owner`):
  `public.is_collab_member(p_id uuid, p_uid uuid) -> boolean`;
  `public.create_collab(p_name text) -> uuid` (Pro required; creates the playlist and the owner's membership);
  `public.join_collab(p_code text) -> uuid` (Pro required; unknown code -> hint `code`; already a member -> returns the id; 10 members -> hint `full`);
  `public.collab_invite_code(p_id uuid) -> text` and `public.reset_collab_code(p_id uuid) -> text` (owner only, else hint `owner`);
  `public.rename_collab(p_id uuid, p_name text)`, `public.delete_collab(p_id uuid)`, `public.remove_collab_member(p_id uuid, p_uid uuid)` (owner only, cannot remove self), `public.leave_collab(p_id uuid)` (a non-owner member).

- [ ] **Step 1: Write the migration** in the style of the existing ones (header comment, RLS on every table, qualified names):
  - Clients get `select` only on `collab_playlists` (column grant for `id, owner, name, created_at, updated_at`: **not** `invite_code`) and on `collab_members`; no insert/update/delete on either (RPCs do those).
  - `collab_tracks`: `select` for members (`is_collab_member(playlist_id, auth.uid())`), `insert` for a member who `is_pro(auth.uid())` with `added_by = auth.uid()`, `delete` for the song's adder or the playlist owner who `is_pro` (a lapsed user can't remove). Never `update`. A `before insert` trigger enforces 500 songs per playlist (hint `limit`). The select policies on all three tables use `is_collab_member` (a security definer function) so policies don't recurse.
  - The invite code is generated from `gen_random_uuid()`: the first 10 hex characters of the uuid text without dashes, upper-cased; retry on a unique clash.
  - `join_collab` serializes concurrent joins by locking the playlist row (`for update`), as `session_members_cap` does.
- [ ] **Step 2: Apply and verify against the real database, only after the user says yes** (it changes the live project): `npx supabase db push --remote --dry-run` first (expect only this migration), then `npx supabase db push --remote --yes`. Then run a rolled-back write check (a `do $$` block that ends with `raise exception 'CHECKS PASSED (rolled back)'`, run with `npx supabase db query --remote --yes -f <file>`, afterwards confirm with a read-only query that the new tables hold zero rows). Build test rows through `jsonb_to_recordset(jsonb_build_array(...))` the way PostgREST does, and use dates and ids relative to the database (`now()`, `gen_random_uuid()`), not hard-coded. Two profiles are needed: if only one exists, create a second `auth.users` row inside the rolled-back block. It must prove: a Free user's `create_collab` fails with hint `pro`; as Pro it works and returns an id; the owner can read the invite code; a second Pro user joins with it; a wrong code fails with `code`; a non-Pro user's join fails with `pro`; the 11th member fails with `full`; a non-member cannot select the playlist, its tracks or its code, and selecting `invite_code` directly is denied for everyone; a member's track insert works, the same `track_key` again gives `23505`, and a track inserted for `added_by` of someone else is refused; after the member's `pro_until` is set in the past, their insert and delete are refused but their select still works; only the adder or owner can delete a song; a member can't rename or delete the playlist; the owner can't `leave_collab` or be removed; `leave_collab` removes only the caller; `reset_collab_code` makes the old code fail; the 501st song fails with `limit`.
- [ ] **Step 3: Commit** the migration, message `feat: collaborative playlists tables and functions`.

### Task 3: Client data layer

**Files:**
- Create: `src/collabs.js`
- Modify: `src/store.js` (add `collabs: []`, persisted), `src/supabase.js` (refresh after sign-in and on focus, clear on sign-out)

**Interfaces:**
- Consumes: Task 1's `collabRow`, `collabError`, `normalizeCode`, `canEdit`; Task 2's tables and functions; `isPro`, `useStore().planSub`, `useStore().user`.
- Produces: store field `collabs: Array<{ id, name, role: 'owner' | 'member' }>`;
  `refreshCollabs() -> Promise<void>` (loads the signed-in user's playlists; keeps the stored list on error, empties it on sign-out);
  `loadCollab(id) -> Promise<{ playlist: { id, name, owner }, tracks: row[], members: Array<{ user_id, name }> }>` (throws a friendly `Error` built with `collabError`);
  `createCollab(name) -> Promise<string>`, `joinCollab(codeText) -> Promise<string>` (uses `normalizeCode` first and fails with the code message before any request when it returns `null`), `renameCollab(id, name)`, `deleteCollab(id)`, `leaveCollab(id)`, `removeMember(id, userId)`, `inviteCode(id) -> Promise<string>`, `resetInviteCode(id) -> Promise<string>`, `addToCollab(id, tracks) -> Promise<{ added: number }>` (skips `fromHost` tracks, maps with `collabRow`, inserts without `.select()`, treats `23505` per row as already present; same row-by-row approach as `flushPlays` in `src/listens.js`), `removeFromCollab(id, trackKey)`.
  Each mutating function throws `new Error(collabError(err))` and, on success, calls `refreshCollabs()`.

- [ ] **Step 1: Implement `src/collabs.js`.** Every call is a no-op or a friendly error when `supabase` is missing or nobody is signed in. Nothing here runs in node tests (it imports the store and Supabase), so keep logic thin; the rules are in Task 1.
- [ ] **Step 2: Wire the store and sign-in.** Add `collabs: []` to the store; it is persisted (don't add it to the `partialize` exclusion list) so the Library still lists shared playlists offline. In `src/supabase.js` call `refreshCollabs()` at the end of `setUser` (and `set collabs: []` on sign-out) and in the existing window `focus` handler. Mind the circular import with `src/supabase.js` the way `src/billing.js` and `src/listens.js` already handle it.
- [ ] **Step 3: Verify.** `npm test` and `npx vite build` pass. The live checks wait for Task 2's migration being applied; state what you could not run.
- [ ] **Step 4: Commit** the touched files, message `feat: collaborative playlist client`.

### Task 4: Screens and menus

**Files:**
- Create: `src/views/Collab.jsx`
- Modify: `src/App.jsx` (the `collection` route renders `Collab` when `r.kind === 'collab'`), `src/parts/Library.jsx` (list entries and the New menu), `src/ui.jsx` (the "Add to playlist" submenu), `src/styles.css` (only what is missing)

**Interfaces:**
- Consumes: Tasks 1 and 3; `TrackList` from `src/ui.jsx` (note its `readOnly` prop disables play and menus; for this screen play must work for matched rows, so build the rows with the library tracks for matched rows and a disabled look for the rest, or extend `TrackList` minimally, whichever keeps the diff small), `playContext` from `src/player.js`, `isPro`, `openCheckout`.
- Produces: the shared playlist screen and the entry points below.

- [ ] **Step 1: Library entries.** In `src/parts/Library.jsx` add each `collabs` item to the list with `kind: 'collab'`, `sub: 'Shared playlist'`, so clicking goes to `{ name: 'collection', kind: 'collab', id }`. Add to the New menu: "New shared playlist" (Pro: prompts for a name, calls `createCollab`, opens it; Free or plan not loaded: a toast "Collaborative playlists are part of Calify Pro." that takes the user to Preferences; signed out: the existing sign-in toast) and "Join a shared playlist" (a small dialog with one code field, `joinCollab`, error shown in plain words). Reuse the app's existing dialog and prompt helpers rather than new ones.
- [ ] **Step 2: The screen** `src/views/Collab.jsx`. Header in the same style as `Collection`: name, "Shared playlist", member count, song count. Body: the songs in order, each with title and artist; matched songs use the user's own track (art, playable) and unmatched ones are dimmed with the words "Not in your library" (not colour alone). Play and Shuffle play only `playable(matched)`; if none match, the buttons are disabled with a short explanation. Polling per `POLL_MS` while the screen is open, plus on window focus; a failed refresh keeps what's on screen. Menu (the header's `...`): "Copy invite code" (owner and members; copies `formatCode(code)`), "Reset invite code" (owner), "Rename" and "Delete" (owner, confirm), "Leave" (members, confirm), "Remove member" list (owner). A song's menu: "Remove from playlist" only for its adder or the owner. When `!canEdit({ member: true, pro: isPro(planSub) })` show a calm banner: "Calify Pro ended. You can still see this playlist; upgrade to add songs." with the Upgrade button, and hide the add and remove actions. While `planSub === undefined` show no banner. Errors use `collabError`'s sentences in a toast.
- [ ] **Step 2b: Adding songs.** In the "Add to playlist" submenu in `src/ui.jsx` list shared playlists after the local ones (only when `canEdit` for the current plan), calling `addToCollab`; the toast says "Added to <name>" or "Already in <name>".
- [ ] **Step 3: Verify.** `npm test` and `npx vite build` pass. By hand, as far as possible: with the dev server (`npm run dev`) check that the New menu, the Join dialog's bad-code message and the Free upsell render without console errors. A real create/join/add round trip needs Task 2 applied and two Pro accounts; state exactly what you did and didn't verify.
- [ ] **Step 4: Commit** the touched files, message `feat: shared playlists screen and menus`.

### Task 5: Copy and docs

**Files:**
- Modify: `src/views/Preferences.jsx` (`PRO_PERKS`), `PRODUCT.md`, `docs/superpowers/specs/2026-12-17-calify-pro-design.md`

- [ ] **Step 1:** In `PRO_PERKS` drop "(coming soon)" from "Collaborative playlists" and from "Listening stats" (stats shipped); library sync stays "(coming soon)". Update the `PRODUCT.md` line about Pro to list the shipped features.
- [ ] **Step 2:** Add a "Phase 3 collaborative playlists decisions" section to the spec: invite code (10 hex characters, owner can reset), polling, one row per title+artist, 10 members and 500 songs, owner-only rename/delete, lapsed members read-only, server-side rules, link joining and realtime left for later.
- [ ] **Step 3: Verify** `npm test` and `npx vite build`, commit with message `docs: collaborative playlists`.

---

## Self-review

- **Spec coverage:** playlists store titles and artists and members match to their own library (Tasks 1, 4); every collaborator needs Pro to join and to edit (Task 2, server side); lapsed members read-only and can't join new ones (Tasks 2, 4); 10 collaborators (Task 2); invite flow (my call, Tasks 2 to 4).
- **Known limits:** polling means a change can take up to 20 seconds to appear for others; a member whose clock or plan changes mid-session sees the new rules only on their next action. Two people with different spellings of a title are different songs (the key is exact after trimming and lower-casing). The first phase 2 lesson applies: read-only review of SQL is not enough, so Task 2's rolled-back check against the real database is required before release.
