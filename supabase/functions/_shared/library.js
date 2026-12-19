// Cloud library sync rules. Plain JS, no imports, so Deno and node tests both run it.
// The client mirrors these constants in src/librarysync.js (tests/library.test.js pins the parity).

export const MAX_FILE = 150 * 1024 * 1024
export const QUOTA = 10 * 1024 ** 3
export const GRACE_DAYS = 30
export const PENDING_MINUTES = 60

const shaRe = /^[0-9a-f]{64}$/
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isSha = s => typeof s === 'string' && shaRe.test(s)
export const isUuid = s => typeof s === 'string' && uuidRe.test(s)

export function r2Key(uid, sha) {
  if (!isUuid(uid) || !isSha(sha)) throw new Error('bad key')
  return `${uid}/${sha}`
}

// NaN (no sub, junk date) compares false everywhere, so it is never Pro and never in grace.
const until = sub => Date.parse(sub?.pro_until)
export const proActive = (sub, now) => until(sub) > now
export const inGrace = (sub, now) => now <= until(sub) + GRACE_DAYS * 864e5
// Only a valid date can be due: no subscription row is never deleted by date alone.
export const cleanupDue = (sub, now) => Number.isFinite(until(sub)) && !inGrace(sub, now)

export function checkUpload({ sub, terms, size, sha, used, now, blocked }) {
  const no = reason => ({ ok: false, reason })
  if (!isSha(sha)) return no('sha')
  if (!Number.isInteger(size) || size < 1 || size > MAX_FILE) return no('size')
  if (!proActive(sub, now)) return no('pro')
  if (!terms) return no('terms')
  if (blocked) return no('blocked')
  if (!Number.isFinite(used) || used + size > QUOTA) return no('cap')
  return { ok: true }
}

export const commitOk = (row, headSize) => Number.isInteger(headSize) && row?.size === headSize

export function cleanName(name) {
  const s = String(name ?? '').replace(/[\x00-\x1f\x7f\\/"]/g, '').trim()
  return Array.from(s).slice(0, 200).join('') || 'song'
}

// Re-checked after a new row is inserted, with that row counted: two uploads that both passed checkUpload cannot both stay.
export const overCap = (usedAfter) => !Number.isFinite(usedAfter) || usedAfter > QUOTA
