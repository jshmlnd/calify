// Pure listen-counting rules. Imports nothing so node can test it.
export const MAX_GAP = 3
export const MAX_PENDING = 500
export const PENDING_DAYS = 55

export const listenThreshold = (duration) =>
  Number.isFinite(duration) && duration > 0 ? Math.min(30, duration / 2) : 30

export const newListen = () => ({ last: null, secs: 0, done: false, fired: false })

export function listenStep(s, t, duration) {
  const gap = s.last == null ? 0 : t - s.last
  const secs = gap > 0 && gap <= MAX_GAP ? s.secs + gap : s.secs
  const fired = !s.done && secs >= listenThreshold(duration)
  return { last: t, secs, done: s.done || fired, fired }
}

// Postgres text can't hold NUL (the whole insert fails with 22P05), so strip it and join with the unit separator instead.
export const clean = (v) => String(v ?? '').replace(/\u0000/g, '')
export const trackKey = (t) =>
  `${clean(t.title).trim().toLowerCase()}\u001f${clean(t.artist).trim().toLowerCase()}`

// By code points: a UTF-16 cut can leave half an emoji, which Postgres rejects.
export const cut = (v) => Array.from(clean(v)).slice(0, 200).join('')

export const playRow = (t, secs, at, uid) => ({
  uid,
  track_key: trackKey({ title: cut(t.title), artist: cut(t.artist) }),   // cut first: the database rejects keys over 500 chars
  title: cut(t.title),
  artist: cut(t.artist),
  album: cut(t.album),
  secs: Math.min(86400, Math.max(1, Math.round(secs))),
  played_at: new Date(at).toISOString(),
})

export function pendingFor(queue, uid, now) {
  const oldest = now - PENDING_DAYS * 86400000
  const live = queue.filter((r) => Date.parse(r.played_at) >= oldest)
  return { mine: live.filter((r) => r.uid === uid), rest: live.filter((r) => r.uid !== uid) }
}

export const capPending = (queue) => queue.slice(-MAX_PENDING)
