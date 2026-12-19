// Calify Pro cloud library: checks plan, terms, size and quota, then hands out short-lived signed R2 links.
// Audio never passes through here. All rules live in ../_shared/library.js; this file only moves data.
import { AwsClient } from 'npm:aws4fetch'
import { PENDING_MINUTES, checkUpload, cleanName, commitOk, inGrace, isSha, isUuid, overCap, r2Key } from '../_shared/library.js'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const env = (k: string) => Deno.env.get(k) ?? ''

type Row = { id: string; user_id: string; sha256: string; size: number; name: string; status: string; created_at: string }

// ---------- Supabase (service role, PostgREST)
const sr = env('SUPABASE_SERVICE_ROLE_KEY')
const rest = (path: string, init: RequestInit = {}) =>
  fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: sr, Authorization: `Bearer ${sr}`, 'Content-Type': 'application/json', ...init.headers },
  })
const rows = async <T>(path: string): Promise<T[]> => {
  const r = await rest(path)
  if (!r.ok) throw new Error('db')
  return r.json()
}
const one = async (path: string) => (await rows<Row>(path + '&limit=1'))[0] as Row | undefined
const mine = (uid: string, id: string) => one(`library_files?id=eq.${id}&user_id=eq.${uid}&select=*`)
const dropRow = async (id: string) => { if (!(await rest(`library_files?id=eq.${id}`, { method: 'DELETE' })).ok) throw new Error('db') }

// ---------- R2 (S3 API)
const aws = () => new AwsClient({ accessKeyId: env('R2_ACCESS_KEY_ID'), secretAccessKey: env('R2_SECRET_ACCESS_KEY'), region: 'auto', service: 's3' })
const objUrl = (key: string) => `https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com/${env('R2_BUCKET')}/${key}`

async function presign(method: string, key: string, expires: number, query: Record<string, string> = {}, headers: Record<string, string> = {}) {
  const u = new URL(objUrl(key))
  u.searchParams.set('X-Amz-Expires', String(expires))
  for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v)
  // allHeaders: aws4fetch skips content-length by default; the signed link must pin it.
  return (await aws().sign(new Request(u, { method, headers }), { aws: { signQuery: true, allHeaders: true } })).url
}
const r2Delete = async (key: string) => { const r = await aws().fetch(new Request(objUrl(key), { method: 'DELETE' })); return r.ok || r.status === 404 }
// Object and row go together; false means the object is still there, so the row is kept for cleanup to retry.
async function purge(row: Row) {
  if (!(await r2Delete(r2Key(row.user_id, row.sha256)))) return false
  await dropRow(row.id)
  return true
}

// ---------- actions
const clip = (v: unknown, n: number) => Array.from(String(v ?? '').replace(/\x00/g, '')).slice(0, n).join('')

async function sumUsed(uid: string) {
  let used = 0
  for (let from = 0; ; from += 1000) {
    const page = await rows<{ size: number }>(`library_files?user_id=eq.${uid}&status=in.(ready,pending)&select=size&order=id&limit=1000&offset=${from}`)
    for (const r of page) used += Number(r.size)
    if (page.length < 1000) return used
  }
}

async function upload(uid: string, b: Record<string, unknown>) {
  const sha = String(b.sha256 ?? '')
  if (!isSha(sha)) return json({ reason: 'sha' }, 403)
  const size = b.size as number

  // Stale pending rows are abandoned uploads: free their quota before counting.
  const cutoff = new Date(Date.now() - PENDING_MINUTES * 60_000).toISOString()
  for (const row of await rows<Row>(`library_files?user_id=eq.${uid}&status=eq.pending&created_at=lt.${cutoff}&select=*`)) await purge(row)

  let row = await one(`library_files?user_id=eq.${uid}&sha256=eq.${sha}&select=*`)
  // The user removed this song from the cloud: say so, issue no link, so sync does not put it back.
  if (row?.status === 'deleted') return json({ exists: true, id: row.id, deleted: true })
  // Seconds a pending row has left before the stale window, minus a minute for the PUT to land.
  const life = (r: Row) => (Date.parse(r.created_at) + PENDING_MINUTES * 60_000 - Date.now()) / 1000 - 60
  if (row?.status === 'pending' && life(row) <= 60) {
    if (!(await purge(row))) throw new Error('r2')
    row = undefined
  }
  if (!row || row.status === 'pending') {
    const now = Date.now()
    const [sub, terms, blocked, used] = await Promise.all([
      one(`subscriptions?user_id=eq.${uid}&select=pro_until`),
      one(`library_terms?user_id=eq.${uid}&select=user_id`),
      one(`blocked_hashes?sha256=eq.${sha}&select=sha256`),
      sumUsed(uid),
    ])
    const pend = row?.status === 'pending' ? row : null
    if (!Number.isFinite(used)) throw new Error('used')
    const c = checkUpload({ sub, terms: !!terms, size: pend ? Number(pend.size) : size, sha, used: used - (pend ? Number(pend.size) : 0), now, blocked: !!blocked })
    if (!c.ok) return json({ reason: (c as { reason: string }).reason }, 403)

    if (!pend) {
      const ins = await rest('library_files', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          user_id: uid, sha256: sha, size, r2_key: r2Key(uid, sha),
          name: cleanName(b.name), title: clip(b.title, 200), artist: clip(b.artist, 200), album: clip(b.album, 200),
          duration: Math.min(86400, Math.max(0, Math.round(Number(b.duration)) || 0)),
        }),
      })
      if (ins.status === 409) row = await one(`library_files?user_id=eq.${uid}&sha256=eq.${sha}&select=*`) // lost a race
      else if (!ins.ok) throw new Error('db')
      else {
        const made: Row = (await ins.json())[0]
        row = made
        // Another upload may have passed the check at the same time: count again with this row in, and undo if over.
        let after: number
        try { after = await sumUsed(uid) } catch (e) { await dropRow(made.id); throw e }   // a database error is not "full": undo the row, answer 500
        if (overCap(after)) { await dropRow(made.id); return json({ reason: 'cap' }, 403) }
      }
    }
    if (!row) throw new Error('db')
  }

  if (row.status === 'ready') return json({ exists: true, id: row.id })
  if (row.status === 'removed') return json({ reason: 'blocked' }, 403)
  const url = await presign('PUT', r2Key(uid, sha), Math.max(1, Math.min(900, Math.floor(life(row)))), {}, { 'Content-Length': String(row.size) })
  return json({ id: row.id, url, headers: { 'Content-Length': String(row.size) } })
}

async function commit(uid: string, id: string) {
  const row = await mine(uid, id)
  if (!row) return json({ reason: 'notfound' }, 404)
  if (row.status === 'ready') return json({ ok: true }) // a retried commit
  if (row.status !== 'pending') return json({ reason: 'notfound' }, 404)

  const head = await aws().fetch(new Request(objUrl(r2Key(uid, row.sha256)), { method: 'HEAD' }))
  // A HEAD answer without a length says nothing about the object: treat it like an R2 failure, not a size mismatch.
  const lenHeader = head.headers.get('content-length')
  if (head.ok && lenHeader === null) return json({ reason: 'busy' }, 502)
  if (head.ok || head.status === 404) {
    const len = head.ok ? Number(lenHeader) : NaN
    if (commitOk(row, len)) {
      const r = await rest(`library_files?id=eq.${id}&user_id=eq.${uid}&status=eq.pending`, { method: 'PATCH', body: JSON.stringify({ status: 'ready' }) })
      if (!r.ok) throw new Error('db')
      return json({ ok: true })
    }
    await purge(row)
    return json({ reason: 'size' }, 409)
  }
  return json({ reason: 'busy' }, 502) // R2 itself failed: keep the pending row, the client can commit again
}

async function download(uid: string, id: string) {
  const row = await mine(uid, id)
  if (!row || row.status !== 'ready') return json({ reason: 'notfound' }, 404)
  const sub = await one(`subscriptions?user_id=eq.${uid}&select=pro_until`)
  if (!inGrace(sub, Date.now())) return json({ reason: 'gone' }, 403)
  return json({ url: await presign('GET', r2Key(uid, row.sha256), 600), name: row.name })
}

async function remove(uid: string, id: string) {
  const row = await mine(uid, id)
  if (!row) return json({ reason: 'notfound' }, 404)
  // Object goes, the row stays as a tombstone ('deleted', not counted in the quota) so sync does not upload the song again.
  if (!(await r2Delete(r2Key(uid, row.sha256)))) return json({ reason: 'busy' }, 502)
  const r = await rest(`library_files?id=eq.${id}&user_id=eq.${uid}&status=in.(pending,ready)`, { method: 'PATCH', body: JSON.stringify({ status: 'deleted' }) })
  if (!r.ok) throw new Error('db')
  return json({ ok: true })
}

// Undo "Remove from cloud": drop the caller's own tombstone so sync may upload the song again.
async function restore(uid: string, id: string) {
  const row = await mine(uid, id)
  if (!row || row.status !== 'deleted') return json({ reason: 'notfound' }, 404)
  const r = await rest(`library_files?id=eq.${id}&user_id=eq.${uid}&status=eq.deleted`, { method: 'DELETE' })
  if (!r.ok) throw new Error('db')
  return json({ ok: true })
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ reason: 'method' }, 405)
  try {
    // Who is calling comes only from the verified token, never from the body.
    const u = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: req.headers.get('Authorization') ?? '' } })
    const uid = u.ok ? (await u.json())?.id : null
    if (!isUuid(uid)) return json({ reason: 'auth' }, 401)

    let b: Record<string, unknown>
    try { b = await req.json(); if (!b || typeof b !== 'object') throw 0 } catch { return json({ reason: 'body' }, 400) }

    if (b.action === 'upload') return await upload(uid, b)
    if (b.action === 'commit' || b.action === 'download' || b.action === 'remove' || b.action === 'restore') {
      if (!isUuid(b.id)) return json({ reason: 'notfound' }, 404)
      const id = b.id as string
      return await ({ commit, download, remove, restore } as Record<string, (u: string, i: string) => Promise<Response>>)[b.action as string](uid, id)
    }
    return json({ reason: 'action' }, 400)
  } catch {
    return json({ reason: 'error' }, 500)
  }
})
