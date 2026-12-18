// Cloud library sync: the network and IndexedDB side. Every rule that can be pure lives in librarysync.js.
// Nothing here may break importing or local playback: runSync swallows every error.
import { get, set } from 'idb-keyval'
import { supabase } from './supabase'
import { useStore } from './store'
import { isPro } from './plan'
import { importFiles, localFile } from './local'
import { sha256Hex, nextUploads, runQueue, uploadAllowed, errorText, lapse } from './librarysync'
import { TAKEDOWN_EMAIL } from './terms'

const S = () => useStore.getState()
const setCloud = (p) => useStore.setState((s) => ({ cloud: { ...s.cloud, ...p } }))
const COLS = 'id,sha256,size,name,title,artist,album,duration,status,created_at'

export async function cloudCall(action, body) {
  const { data, error } = await supabase.functions.invoke('library-sync', { body: { action, ...body } })
  if (!error) return data
  // supabase-js puts the failed Response in error.context; the function's refusal reason is in its JSON body.
  const reason = (await error.context?.json?.().catch(() => null))?.reason ?? 'net'
  throw Object.assign(new Error(errorText(reason)), { reason })
}

// Same rule as the Preferences section: signed in, takedown contact set, and Pro or still in the 30 days.
export const cloudVisible = (s) => !!s.user && !!TAKEDOWN_EMAIL && (isPro(s.planSub) || lapse(s.planSub, Date.now()).state === 'grace')

let seq = 0
export async function refreshCloud() {
  const { user } = S()
  const mine = ++seq
  if (!supabase || !user) return
  const [f, t] = await Promise.all([
    supabase.from('library_files').select(COLS).eq('user_id', user.id).eq('status', 'ready').order('created_at'),
    supabase.from('library_terms').select('user_id').eq('user_id', user.id).maybeSingle(),
  ])
  // Offline keeps what we have; a newer refresh or a different user means this answer is stale.
  if (f.error || t.error || mine !== seq || S().user?.id !== user.id) return
  setCloud({ rows: f.data, terms: !!t.data })
}

export async function acceptTerms() {
  const { error } = await supabase.rpc('accept_library_terms')
  if (error) throw new Error(errorText('net'))
  await refreshCloud()
}

// The hash is cached with the file size, and reused only while the size still matches.
async function hashOf(id, file) {
  const c = await get('sha:' + id)
  if (c?.size === file.size && c.sha) return c.sha
  const sha = await sha256Hex(file)
  await set('sha:' + id, { sha, size: file.size })
  return sha
}

export async function uploadTrack(t) {
  const file = await localFile(t.id)
  if (!file) return 'skip'
  const sha = await hashOf(t.id, file)
  const r = await cloudCall('upload', { sha256: sha, size: file.size, name: file.name, title: t.title, artist: t.artist, album: t.album, duration: t.duration })
  if (r.exists) return 'done'
  const put = await fetch(r.url, { method: 'PUT', headers: r.headers, body: file }).catch(() => null)
  if (!put?.ok) throw Object.assign(new Error(errorText('net')), { reason: 'net' })
  await cloudCall('commit', { id: r.id })
  return 'done'
}

export async function downloadRow(row) {
  const { url } = await cloudCall('download', { id: row.id })
  const res = await fetch(url).catch(() => null)
  if (!res?.ok) throw Object.assign(new Error(errorText('net')), { reason: 'net' })
  const file = new File([await res.blob()], row.name)
  const { tracks, art, ids } = await importFiles([file])
  useStore.setState((s) => ({ local: tracks, localArt: { ...s.localArt, ...art } }))
  if (ids[0]) await set('sha:' + ids[0], { sha: row.sha256, size: file.size })
}

export async function removeRow(row) {
  await cloudCall('remove', { id: row.id })
  await refreshCloud()
}

let running = false
export async function runSync() {
  const ok = () => { const s = S(); return s.user && isPro(s.planSub) && s.sync.on && s.cloud.terms === true && uploadAllowed(navigator.connection, s.sync.wifiOnly) }
  if (running || !supabase || !ok()) return
  running = true
  const uid = S().user.id
  try {
    const shaById = new Map()
    for (const t of S().local) {
      const f = await localFile(t.id)
      if (f) shaById.set(t.id, await hashOf(t.id, f))
    }
    const cloudShas = new Set(S().cloud.rows.map((r) => r.sha256))
    const queue = nextUploads(S().local.filter((t) => shaById.has(t.id)), shaById, cloudShas)
    setCloud({ busy: true, stopped: null, done: 0, total: queue.length })
    let n = 0
    const r = await runQueue(queue, async (t) => { const o = await uploadTrack(t); setCloud({ done: ++n }); return o }, () => S().user?.id !== uid || !ok())
    setCloud({ stopped: r.stopped })
    await refreshCloud()
  } catch { /* sync is best effort: local songs are never affected */ } finally {
    running = false
    if (S().cloud.busy) setCloud({ busy: false })
  }
}
