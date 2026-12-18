# Calify Pro: design

Date: 2026-12-17. Status: approved in conversation, awaiting sign-off on this write-up.

## Intent

Calify plays music you own, free, with no uploads. Listen together is its social hook. The owner wants to earn from the social and convenience features without touching local playback: a **Free** tier and a **Pro** tier at **$4 per month**.

## The plans

| | Free | Pro ($4/mo) |
|---|---|---|
| Local playback, lyrics, playlists, profile | yes | yes |
| Listen together room size | 2 | 5 |
| Cloud library sync (real audio files) | no | yes, 10 GB |
| Collaborative playlists | no | yes, every collaborator needs Pro |
| Listening stats (top lists) | no | yes, private |

Anyone, Free or Pro, can join a room. Only the host's plan sets the room size.

## Goals

- Local playback stays free and unchanged.
- Plan state lives on the server and is checked there, not trusted from the app.
- Pro costs the owner little to run: nothing is stored for free users.
- Lapsed subscribers lose Pro features gently and predictably.

## Non-goals

- No ads, no feature gating of local playback, no extra tiers or yearly plan yet.
- No streaming catalogue, no sharing of audio between users (see anti-goals).
- No yearly "recap" or listening-pattern charts in this round.

## Anti-goals

- Calify must not become a way for users to hand each other music files. Each user's cloud copy is playable only by that user.
- A billing failure must never delete a user's files or lock them out of local playback.

## Constraints

- Stack: React app (Electron, Capacitor Android, web), Supabase (Google sign-in, Postgres, RLS), Listen together over WebRTC peer to peer (`src/together/`). The Android app is distributed as the owner's own APK, so Google Play billing rules are assumed not to apply. Confirm if Play publishing is ever planned.
- Room size is enforced in the database: `sessions.max_members` is set by a trigger from the host's plan, and `session_members_cap` refuses listeners past it. Billing state is one `subscriptions` table with a `pro_until` date (not `plan` columns on `profiles`, which every signed-in user can read). The cap is fixed when a room starts.
- `MAX_MEMBERS` is 5 today (`src/together/rules.js`); Free drops to 2 immediately, with no grace period for existing users. The owner chose this.
- `PRODUCT.md` says "for free, with no subscription". It must be reworded so local playback is still free and Pro is optional.
- Copyright: hosting user audio raises takedown and terms-of-service duties. Handled in phase 4.

## Approaches considered

- **A. Supabase plus Cloudflare R2 only (chosen).** `plan` on `profiles`; Edge Functions for the payment webhook and for signing R2 upload and download links; new tables for play log, collaborative playlists and library entries. One new service, no new servers.
- **B. A Cloudflare Worker as the Pro backend.** Nicer for R2, but two backends to deploy and a Worker that must verify Supabase logins. Rejected as more setup than this scale needs.
- Moving everything to Cloudflare was ruled out as a rewrite.
- Sync was also considered device to device over WebRTC with no server storage. The owner chose always-available cloud storage instead.
- Payment: Stripe (about 2.9% plus $0.30, owner handles tax) versus a merchant of record (about 5% plus $0.50, they handle tax and VAT). A merchant of record was chosen. Fee figures are from memory and must be rechecked.

## Decisions

**Billing**
- A merchant of record (Lemon Squeezy or Paddle; builder picks after checking current terms and payout countries) handles checkout. Checkout opens on the web, not inside the Android app.
- A webhook Edge Function verifies the signature and writes `plan` (`free` or `pro`) and `plan_until` on `profiles`. Cancelling keeps Pro until the end of the paid period.
- The app reads the plan from `profiles`. The user cannot write those columns (RLS update policy must exclude them).

**Room size**
- `sessions` stores `max_members` set from the host's plan when the room starts. `admit()` takes the cap instead of the constant. Free is 2, Pro is 5.

**Lapse**
- Cloud files are kept for 30 days after Pro ends: still playable and downloadable, no new uploads. Warnings by email and in the app, then deletion after day 30. A scheduled job does the cleanup.
- Hosting a room over 2 stops. Joining any room still works.
- Collaborative playlists become read-only, and the user cannot join new ones. They return on resubscribe.
- Stats keep being recorded but are hidden until resubscribe.

**Stats**
- A play log table, one row per listen: user, track title, artist, album, seconds played, time. Top tracks, artists and albums plus total hours, for week, month, year and all time. Private by default, no public sharing.

**Collaborative playlists**
- A playlist stores titles and artists, not audio. Each member's app matches them to their own library and shows "you don't have this" when there's no match. Every collaborator needs Pro.

**Cloud sync**
- Files go straight from the app to R2 through short-lived signed links from an Edge Function that checks plan and quota. 10 GB per user with a usage bar. Over the cap, uploads pause and nothing is deleted. Library entries (title, artist, size, hash, R2 key) live in Postgres.

## Phases

1. Plans and billing: `plan` columns, webhook, checkout link, Pro screen, room cap 2 versus 5, `PRODUCT.md` wording.
2. Listening stats.
3. Collaborative playlists.
4. Cloud library sync: its own design first, including terms of service, takedown contact, background upload on Android, and the lapse cleanup.

The first implementation plan covers phase 1 only.

## Left to the builder

- Choosing the merchant of record and its webhook details.
- Exact upload rules for phase 4: my suggestions are a 150 MB per-file limit, skipping duplicates by content hash, and Wi-Fi-only upload on Android by default.
- A listen counts toward stats after 30 seconds or half the track, whichever is shorter (my call).
- Collaborators per playlist: 10 (my call, no stated limit).
- Wording of the Pro screen, using Calify's existing voice (`PRODUCT.md`).

## Phase 2 stats decisions

- Ranges are rolling windows: last 7, 30 and 365 days, plus all time.
- Plays are recorded for every signed-in user, Pro or not, so a new subscriber sees their history straight away.
- The same song is the same lower-cased title and artist, so one track on two devices counts once.
- Top lists show 10 rows each.
- Offline plays wait in a persisted queue of 500 and upload later.
- Out-of-range plays (more than 5 minutes ahead, or older than 60 days) are skipped by the database, not rewritten.
- `my_stats` is the only way to read plays, and it is Pro-gated on the server.

## Phase 3 collaborative playlists decisions

- Joining is by invite code: 10 hex characters shown as XXXXX-XXXXX. The owner can see and reset it; resetting keeps existing members.
- Members see changes by polling: on open, on window focus and every 20 seconds while open. Realtime push and link-based joining are left for later.
- One row per song: the same lower-cased title and artist can be in a playlist once. Songs stay in the order added; no reordering.
- Limits: 10 members (the owner counts) and 500 songs.
- Only the owner renames or deletes. A song's adder or the owner can remove it. The owner can't leave; they delete instead.
- A member whose Pro lapsed keeps read access and can't add, remove or join.
- All rules are enforced on the server; the app only hides buttons.
- Only titles and artists are shared, never audio. A song a member doesn't own shows "not in your library" and is skipped when playing.
