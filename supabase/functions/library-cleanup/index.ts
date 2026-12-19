// Scheduled cleanup of cloud library files (removed, stale pending, lapsed over 30 days). Dry run unless CLEANUP_LIVE=true.
// Deploy with --no-verify-jwt: the scheduler has no Supabase JWT, the CLEANUP_SECRET bearer is the authentication.
import { AwsClient } from 'npm:aws4fetch'

const env = (k: string) => Deno.env.get(k) ?? ''
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// Equal-length digests make the compare constant time whatever the secret's length.
async function secretOk(got: string, want: string) {
  if (!want) return false
  const d = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  const [a, b] = await Promise.all([d(got), d(want)])
  let x = 0
  for (let i = 0; i < a.length; i++) x |= a[i] ^ b[i]
  return x === 0
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ reason: 'method' }, 405)
  const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '')
  if (!(await secretOk(bearer, env('CLEANUP_SECRET')))) return json({ reason: 'auth' }, 401)

  try {
    const sr = env('SUPABASE_SERVICE_ROLE_KEY')
    const h = { apikey: sr, Authorization: `Bearer ${sr}`, 'Content-Type': 'application/json' }
    const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/library_cleanup_list`, { method: 'POST', headers: h, body: JSON.stringify({ p_limit: 200 }) })
    if (!r.ok) return json({ reason: 'error' }, 500)
    const list: { id: string; user_id: string; r2_key: string; why: string }[] = await r.json()

    // Objects of deleted accounts (their rows are gone; the trigger on profiles kept the keys).
    const o = await fetch(`${env('SUPABASE_URL')}/rest/v1/library_orphans?select=r2_key&order=created_at&limit=200`, { headers: h })
    if (!o.ok) return json({ reason: 'error' }, 500)
    const orphans: { r2_key: string }[] = await o.json()

    if (env('CLEANUP_LIVE') !== 'true') {
      return json({ dry: true, would: [...list.map(({ id, user_id, why }) => ({ id, user_id, why })), ...orphans.map(({ r2_key }) => ({ r2_key, why: 'orphan' }))] })
    }

    const aws = new AwsClient({ accessKeyId: env('R2_ACCESS_KEY_ID'), secretAccessKey: env('R2_SECRET_ACCESS_KEY'), region: 'auto', service: 's3' })
    let deleted = 0
    for (const f of list) {
      try {
        const d = await aws.fetch(new Request(`https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com/${env('R2_BUCKET')}/${f.r2_key}`, { method: 'DELETE' }))
        if (!d.ok && d.status !== 404) continue // object still there: keep the row, the next run retries
        const x = await fetch(`${env('SUPABASE_URL')}/rest/v1/library_files?id=eq.${f.id}`, { method: 'DELETE', headers: h })
        if (x.ok) deleted++
      } catch { /* one bad file must not stop the run */ }
    }
    for (const f of orphans) {
      try {
        const d = await aws.fetch(new Request(`https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com/${env('R2_BUCKET')}/${f.r2_key}`, { method: 'DELETE' }))
        if (!d.ok && d.status !== 404) continue // still there: keep the key, the next run retries
        const x = await fetch(`${env('SUPABASE_URL')}/rest/v1/library_orphans?r2_key=eq.${encodeURIComponent(f.r2_key)}`, { method: 'DELETE', headers: h })
        if (x.ok) deleted++
      } catch { /* one bad file must not stop the run */ }
    }
    return json({ dry: false, deleted })
  } catch {
    return json({ reason: 'error' }, 500)
  }
})
