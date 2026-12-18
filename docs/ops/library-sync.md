# Cloud library sync: operations

Owner steps. Nothing here is run by the build; every command touches production. Do them in the release order at the end.

How it works, in short: the app asks the `library-sync` Edge Function for a short-lived signed R2 link, then sends the file straight to R2. Rows live in `public.library_files`. `library-cleanup` deletes removed, stale and lapsed files on a schedule.

## 1. R2 bucket and token

1. In the Cloudflare dashboard, R2, create a bucket. Keep it private: do not enable the public `r2.dev` URL and do not attach a custom public domain. Note the bucket name and your Cloudflare account ID.
2. Bucket Settings, CORS policy. Browsers send the signed `PUT` straight to R2, so it needs a rule. `AllowedOrigins` is `*` because the Electron app runs from `file://` and sends `Origin: null`, which no named origin matches; the signed links are bearer URLs and the bucket stays private, so the origin adds no protection. The function signs the upload with a pinned `Content-Length` header (the app sends it and the browser also sets a `Content-Type`), and downloads are a plain `GET` of a signed link:

```json
[
  {
    "AllowedOrigins": ["*"],
    "AllowedMethods": ["PUT", "GET"],
    "AllowedHeaders": ["content-length", "content-type"],
    "ExposeHeaders": [],
    "MaxAgeSeconds": 3600
  }
]
```

   Add the origins the other apps load from. The web player's origin is the one above. The Capacitor Android app uses its own origin (its config here does not set one, so check what the WebView reports, for example `https://localhost`) and the packaged Windows app loads `dist/index.html` from a file, whose origin the browser reports as `null`. Confirm both by trying an upload from each build; if a build is blocked, add the origin it reports. For local development add `http://localhost:5173` (the Vite default; adjust to yours).
3. R2, Manage API tokens, create an API token with Object Read & Write, scoped to this one bucket only. Copy the Access Key ID and Secret Access Key (the secret is shown once).

## 2. Secrets

Names are exactly what the functions read. Run from the repo, linked to the Supabase project:

```bash
npx supabase secrets set R2_ACCOUNT_ID=<account id> R2_BUCKET=<bucket name> R2_ACCESS_KEY_ID=<key id> R2_SECRET_ACCESS_KEY=<secret>
npx supabase secrets set CLEANUP_SECRET=<a long random string>
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions by Supabase. Do not set `CLEANUP_LIVE` yet: while it is not exactly `true`, cleanup only lists.

## 3. Deploy

The migration `supabase/migrations/20261220000000_library_sync.sql` must already be applied.

```bash
npx supabase functions deploy library-sync
npx supabase functions deploy library-cleanup --no-verify-jwt
```

`library-sync` keeps JWT verification on and also checks the caller's token itself. `library-cleanup` has no Supabase JWT; its `CLEANUP_SECRET` bearer token is the authentication (calls without it get 401).

Try it with a Pro test account that has accepted the terms: upload one song, then download it on a second device or after clearing the local copy.

## 4. Schedule cleanup (example)

This is an example for the owner to adapt and run, not something the build runs. It needs the `pg_cron` and `pg_net` extensions (Database, Extensions) and the secret in Vault. Replace `<project-ref>` and the secret value; the secret must equal `CLEANUP_SECRET` from step 2.

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<same value as CLEANUP_SECRET>', 'cleanup_secret');

select cron.schedule(
  'library-cleanup',
  '17 3 * * *',  -- daily; pick any time
  $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/library-cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cleanup_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
```

One run handles at most 20 users (up to 200 files), so a backlog clears over several runs.

### Dry run first

Until `CLEANUP_LIVE=true` is set, each run deletes nothing and returns `{ "dry": true, "would": [{ "id", "user_id", "why" }] }`, where `why` is `removed` (takedown), `stale` (a pending upload older than 60 minutes) or `lapsed` (Pro ended over 30 days ago). `net.http_post` stores the response in `net._http_response`; look there, or call the function by hand with `curl -X POST -H "Authorization: Bearer <CLEANUP_SECRET>" https://<project-ref>.supabase.co/functions/v1/library-cleanup`.

Read a few days of `would[]`. Check that every `lapsed` user really let Pro end (a broken billing webhook would look like a lapse). Only then:

```bash
npx supabase secrets set CLEANUP_LIVE=true
```

Live runs return `{ "dry": false, "deleted": n }`. A file whose R2 delete fails keeps its row and is retried on the next run.

## 5. Takedown procedure

When a valid rights-holder complaint arrives at the takedown address:

1. Find the file. Match the reported song to rows (the SQL editor runs as a privileged role):

```sql
select user_id, sha256, title, artist, name, size, created_at
from public.library_files
where title ilike '%<title>%' and artist ilike '%<artist>%';
```

   The same audio uploaded by several users has the same `sha256`; one takedown covers all of them. Compare size and, if needed, the file itself before acting, and keep the complaint on record.
2. Block the hash and mark every matching row removed:

```sql
select public.takedown_hash('<sha256>');
```

   The hash must be 64 lowercase hex characters (upper case is lowered; anything else is rejected).

   It returns how many rows changed. From then on that hash cannot be uploaded again, and removed rows cannot be downloaded.
3. Run cleanup so the objects leave R2. With the schedule on, wait for the next run, or call it by hand (see the `curl` above). In dry-run mode the removed rows show up as `why: "removed"` but the objects stay until `CLEANUP_LIVE=true`; if you need a takedown honoured before you go live, do not publish the client section yet.
4. Reply to the complainant. What to say and how fast is a legal matter for the owner.

## 6. Release order

1. R2 bucket and token; `supabase secrets set` for the R2 values and `CLEANUP_SECRET`.
2. Apply the migration and run the rolled-back check (the controller does this after a yes).
3. Deploy both functions; try one upload and one download with a Pro test account.
4. Review the terms text; set `VITE_TAKEDOWN_EMAIL`; ship the client.
5. Schedule cleanup in dry-run; read a few days of `would[]`; only then set `CLEANUP_LIVE=true`.

The client section stays hidden until `VITE_TAKEDOWN_EMAIL` is set, so shipping a build before steps 1 to 3 is safe but useless.

## Needs the owner's own review

- The terms text in `src/terms.js` is a draft. Have it reviewed (ideally by a lawyer) before launch.
- Whether this takedown procedure, its response times and any notice-and-counter-notice steps meet the rules where you and your users are. Nothing in this document is legal advice.
- Account deletion leaves R2 objects orphaned (rows cascade, objects do not). This is a known gap, deferred.
