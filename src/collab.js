// Pure collaborative-playlist rules. Imports only stats.js so node can test it.
import { trackKey, clean, cut } from './stats.js'

export const COLLAB_MEMBERS = 10
export const COLLAB_TRACKS = 500
export const POLL_MS = 20000

export const cleanName = (n) => clean(n).trim().slice(0, 80)

export function collabRow(t) {
  const title = cut(t.title), artist = cut(t.artist)
  const d = Math.round(Number(t.duration))
  return {
    track_key: trackKey({ title, artist }),   // from the cut values: the database caps key length
    title,
    artist,
    album: cut(t.album),
    duration: Number.isFinite(d) ? Math.min(86400, Math.max(0, d)) : 0,
  }
}

export function matchTracks(rows, library) {
  const byKey = new Map()
  for (const t of library) {
    const k = collabRow(t).track_key   // same cut as the stored row, so long titles still match
    if (!byKey.has(k)) byKey.set(k, t)
  }
  return rows.map((r) => ({ ...r, id: 'collab:' + r.track_key, match: byKey.get(r.track_key) ?? null }))
}

export const playable = (matched) => matched.filter((r) => r.match).map((r) => r.match)

export const canEdit = ({ member, pro } = {}) => member === true && pro === true

export function normalizeCode(text) {
  const c = String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  return /^[0-9A-F]{10}$/.test(c) ? c : null
}

export const formatCode = (code) => `${code.slice(0, 5)}-${code.slice(5)}`

const HINTS = {
  pro: 'Collaborative playlists are part of Calify Pro.',
  full: 'This playlist is full.',
  code: "That invite code didn't work.",
  limit: 'This playlist has reached 500 songs.',
  owner: 'Only the owner can do that.',
  name: 'Give the playlist a name.',
  gone: "You're no longer in this playlist.",
}

export const collabError = (err) =>
  HINTS[err?.hint] ?? (err?.code === '23505' ? 'Already in this playlist.' : err?.code === '42501' ? HINTS.pro : "Couldn't do that. Check your connection.")
