// Pure client rules for cloud library sync. Imports only stats.js so node can test it.
// MAX_FILE, QUOTA and GRACE_DAYS must equal supabase/functions/_shared/library.js (a test checks).
import { trackKey } from './stats.js'

export const MAX_FILE = 150 * 1024 * 1024
export const QUOTA = 10 * 1024 ** 3
export const GRACE_DAYS = 30

export function fmtBytes(n) {
  if (n < 1024) return `${n} B`
  if (n < 1024 ** 2) return `${Math.round(n / 1024)} KB`
  if (n < 1024 ** 3) return `${Math.round(n / 1024 ** 2)} MB`
  return `${(n / 1024 ** 3).toFixed(1)} GB`
}

export const usedBytes = (rows) => rows.reduce((s, r) => s + (r.status === 'ready' || r.status === 'pending' ? r.size : 0), 0)

export function lapse(sub, now) {
  const end = Date.parse(sub?.pro_until)
  if (!Number.isFinite(end)) return { state: 'none', daysLeft: 0 }
  if (end > now) return { state: 'pro', daysLeft: 0 }
  const left = end + GRACE_DAYS * 864e5 - now
  return left >= 0 ? { state: 'grace', daysLeft: Math.ceil(left / 864e5) } : { state: 'gone', daysLeft: 0 }
}

// A type the browser doesn't give, or gives as 'unknown', doesn't block: otherwise sync could never start there.
export const uploadAllowed = (conn, wifiOnly) => !wifiOnly || ['wifi', 'ethernet', 'unknown'].includes(conn?.type ?? 'unknown')

export function nextUploads(tracks, shaById, cloudShas) {
  const unhashed = [], fresh = [], seen = new Set()
  for (const t of tracks) {
    const sha = shaById.get(t.id)
    if (!sha) unhashed.push(t)
    else if (!cloudShas.has(sha) && !seen.has(sha)) { seen.add(sha); fresh.push(t) }
  }
  return [...unhashed, ...fresh]
}

export function missingFromDevice(rows, local) {
  const have = new Set(local.map(trackKey))
  return rows.filter((r) => !have.has(trackKey(r)))
}

const TEXT = {
  pro: 'Cloud sync is part of Calify Pro.',
  terms: 'Accept the cloud terms to sync your library.',
  size: 'That file is over 150 MB.',
  cap: 'Your cloud library is full.',
  blocked: "That file can't be stored.",
  sha: "That file didn't upload cleanly. Try again.",
  gone: 'That song is no longer in your cloud library.',
}
export const errorText = (reason) => TEXT[reason === 'notfound' ? 'gone' : reason] ?? "Couldn't reach your cloud library. Check your connection."

export async function runQueue(items, step, shouldStop) {
  let done = 0, skipped = 0
  for (const item of items) {
    if (shouldStop()) return { done, skipped, stopped: 'paused' }
    try {
      if ((await step(item)) === 'skip') skipped++; else done++
    } catch (e) {
      if (['size', 'blocked', 'sha'].includes(e?.reason)) skipped++
      else return { done, skipped, stopped: ['pro', 'terms', 'cap'].includes(e?.reason) ? e.reason : 'net' }
    }
  }
  return { done, skipped, stopped: null }
}

export async function sha256Hex(blob) {
  const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
