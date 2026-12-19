// Cloud library sync: the network and IndexedDB side. Every rule that can be pure lives in librarysync.js.
// Nothing here may break importing or local playback: runSync swallows every error.
import { get, set } from 'idb-keyval'
import { supabase } from './supabase'
import { useStore } from './store'
import { isPro } from './plan'
import { importFiles, localFile, updateLocal } from './local'
import { sha256Hex, nextUploads, runQueue, uploadAllowed, errorText, lapse, MAX_FILE } from './librarysync'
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
  const [f, t] = await Promise.all([allRows(user.id), supabase.from('library_terms').select('user_id').eq('user_id', user.id).maybeSingle()])
  // Offline keeps what we have; a newer refresh or a different user means this answer is stale.
  if (!f || t.error || mine !== seq || S().user?.id !== user.id) return
  // 'deleted' rows are tombstones of songs removed from the cloud: not listed, but sync must not upload them again.
  setCloud({ rows: f.filter((r) => r.status === 'ready'), deleted: f.filter((r) => r.status === 'deleted'), deletedShas: f.filter((r) => r.status === 'deleted').map((r) => r.sha256), terms: !!t.data })
}

// PostgREST returns at most 1000 rows a request: read pages until a short one. null = a page failed.
async function allRows(uid) {
  const out = [], PAGE = 1000
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from('library_files').select(COLS).eq('user_id', uid).in('status', ['ready', 'deleted']).order('created_at').order('id').range(from, from + PAGE - 1)
    if (error) return null
    out.push(...data)
    if (data.length < PAGE) return out
  }
}

export async function acceptTerms() {
  const { error } = await supabase.rpc('accept_library_terms')
  if (error) throw new Error(errorText('net'))
  setCloud({ terms: true })   // a refresh already under way may have answered before the accept and gets dropped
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

const netError = () => Object.assign(new Error(errorText('net')), { reason: 'net' })

async function fetchRow(row) {
  const { url } = await cloudCall('download', { id: row.id })
  const res = await fetch(url).catch(() => null)
  if (!res?.ok) throw netError()
  const blob = await res.blob()
  const file = new File([blob], row.name, { type: blob.type })
  const { art, ids } = await importFiles([file])
  if (!ids[0]) throw netError()   // not a song the app can import
  // Name it like the cloud copy, so it matches (missingFromDevice) on the next refresh.
  const patch = {}
  for (const k of ['title', 'artist', 'album']) if (row[k]) patch[k] = row[k]
  const tracks = await updateLocal(ids[0], patch)
  useStore.setState((s) => ({ local: tracks, localArt: { ...s.localArt, ...art } }))
  await set('sha:' + ids[0], { sha: row.sha256, size: file.size })
}

// One download at a time: importFiles reads and rewrites the whole track list, so two at once could drop a track.
let downloads = Promise.resolve()
export function downloadRow(row) {
  const p = downloads.then(() => fetchRow(row))
  downloads = p.catch(() => {})
  return p
}

export async function removeRow(row) {
  await cloudCall('remove', { id: row.id })
  await refreshCloud()
}

export async function restoreRow(row) {
  await cloudCall('restore', { id: row.id })
  await refreshCloud()
}

let running = false, again = false
export async function runSync() {
  const ready = () => { const s = S(); return s.user && isPro(s.planSub) && s.sync.on && s.cloud.terms === true }
  const online = () => uploadAllowed(navigator.connection, S().sync.wifiOnly)
  if (running) { again = true; return }   // songs imported meanwhile get one more pass
  if (!supabase || !ready()) return
  if (!online()) return setCloud({ stopped: 'paused' })   // or the status would say "Up to date"
  running = true
  const uid = S().user.id
  const stop = () => S().user?.id !== uid || !ready() || !online()
  try {
    setCloud({ busy: true, stopped: null, done: 0, total: 0 })   // total 0 while hashing: shown as "Preparing…"
    const shaById = new Map()
    for (const t of S().local) {
      if (stop()) return setCloud({ stopped: 'paused' })
      try {
        const f = await localFile(t.id)
        if (f && f.size <= MAX_FILE) shaById.set(t.id, await hashOf(t.id, f))   // bigger files can never upload: don't read them
      } catch { /* one unreadable file must not keep the rest out of the cloud */ }
    }
    const { rows, deletedShas } = S().cloud
    const cloudShas = new Set([...rows.map((r) => r.sha256), ...deletedShas])
    const queue = nextUploads(S().local.filter((t) => shaById.has(t.id)), shaById, cloudShas)
    setCloud({ total: queue.length })
    let n = 0
    const r = await runQueue(queue, async (t) => { const o = await uploadTrack(t); setCloud({ done: ++n }); return o }, stop)
    setCloud({ stopped: r.stopped })
    await refreshCloud()
  } catch { setCloud({ stopped: 'net' }) /* sync is best effort: local songs are never affected */ } finally {
    running = false
    if (S().cloud.busy) setCloud({ busy: false })
    if (again) { again = false; runSync() }
  }
}
