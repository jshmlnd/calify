# Phase 4 deploy checklist (cloud library sync)

Details and commands for each step are in [library-sync.md](library-sync.md). Tick in order. Every step touches production.

## Already done

- [x] Migration `20261220000000_library_sync.sql` applied to production (2026-12-19).
- [x] Rolled-back SQL check passed; no test rows left.
- [x] Code merged to master and pushed (f45fc8d).

## 1. Cloudflare R2

- [ ] Create a **private** bucket (no `r2.dev` URL, no public custom domain). Note bucket name and account ID.
- [ ] Set the bucket CORS policy from library-sync.md section 1 (`AllowedOrigins: ["*"]`, methods `PUT` and `GET`, headers `content-length` and `content-type`).- [ ] Create an API token, Object Read & Write, scoped to this bucket only. Save the key ID and secret (shown once).

## 2. Supabase secrets

- [ ] `npx supabase secrets set R2_ACCOUNT_ID=... R2_BUCKET=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=...`
- [ ] `npx supabase secrets set CLEANUP_SECRET=<long random string>`
- [ ] Do **not** set `CLEANUP_LIVE`.

## 3. Deploy the functions

- [ ] `npx supabase functions deploy library-sync` (JWT on)
- [ ] `npx supabase functions deploy library-cleanup --no-verify-jwt`
- [ ] Without the bearer, `library-cleanup` answers 401.

## 4. Test as a Pro user (nobody can buy Pro yet)

- [ ] Sign in to the app with a test Google account and open Preferences once so its profile exists.
- [ ] In the SQL editor, make it Pro: `insert into public.subscriptions (user_id, pro_until) values ('<user id>', now() + interval '1 day') on conflict (user_id) do update set pro_until = excluded.pro_until;`
- [ ] Build the client with `VITE_TAKEDOWN_EMAIL` set (the section stays hidden without it). Accept the terms.
- [ ] Upload one small song. Check a row appears with status `ready` and the object is in the bucket.
- [ ] Do the same from **each** build: web, packaged Windows (sends `Origin: null`), Android (also check Wi-Fi only). If one is blocked, it is CORS.
- [ ] Remove the song locally, then download it from the Cloud screen. It must play.
- [ ] Remove it from the cloud. The object leaves R2, the row becomes `deleted`, and the next sync does not upload it again.
- [ ] Try a file over 150 MB: it is skipped, with no crash.
- [ ] Clean up: `delete from public.library_files where user_id = '<user id>';` and `delete from public.subscriptions where user_id = '<user id>';`. Delete any leftover objects in R2.

These are the things nothing has run against yet: the R2 presigned PUT, the HEAD `content-length`, CORS per platform, and hashing memory on Android.

## 5. Terms and contact

- [ ] Have `src/terms.js` reviewed (ideally by a lawyer). It is a draft.
- [ ] Decide the takedown procedure and response times (library-sync.md section 5).
- [ ] Set `VITE_TAKEDOWN_EMAIL` in the production build env and ship the client.

## 6. Schedule cleanup in dry-run

- [ ] Enable `pg_cron` and `pg_net`. Store the secret in Vault with the same value as `CLEANUP_SECRET`.
- [ ] Schedule the daily job from library-sync.md section 4 (replace `<project-ref>`).
- [ ] Wait a few days. Read `would[]` in `net._http_response`. Every `lapsed` user must really have let Pro end.
- [ ] Only then: `npx supabase secrets set CLEANUP_LIVE=true`.

## Billing on Polar (phase 5; needed before anyone can pay)

Follow [polar-billing.md](polar-billing.md); sandbox first.

- [ ] Polar organisation and the ₱99 ($1.55) monthly product; copy the product id.
- [ ] Access token and webhook endpoint; `npx supabase secrets set POLAR_ACCESS_TOKEN=... POLAR_PRODUCT_ID=... POLAR_WEBHOOK_SECRET=...`
- [ ] `npx supabase functions deploy billing-webhook --no-verify-jwt` and `npx supabase functions deploy billing-link`
- [ ] Sandbox test purchase (add `POLAR_API=https://sandbox-api.polar.sh/v1`), then switch to production values.
- [ ] Set `VITE_BILLING=on` and rebuild.
- [ ] A broken webhook would look like lapsed users to cleanup, so finish this before turning `CLEANUP_LIVE` on.

## Known gaps (not blockers)

- Account deletion leaves R2 objects orphaned.
- Concurrent uploads can overshoot the 10 GB quota by about one file per device.
- A removed song stays removed. Re-syncing it needs a manual delete of its `deleted` row.
- The service trusts the client's SHA-256, so a fake hash could dodge a takedown.
