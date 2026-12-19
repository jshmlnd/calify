// Polar webhook logic (Standard Webhooks). Plain JS so Deno and node tests both import it.
// A different provider only needs a new proFromEvent and verifySignature; the table and the app don't change.

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const enc = new TextEncoder()
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))

// Secrets made after 8 Sept 2026 key on the base64-decoded part after "whsec_"; older ones on the whole string's bytes.
function keyBytes(secret) {
  const out = [enc.encode(secret)]
  try { out.unshift(unb64(secret.replace(/^whsec_/, ''))) } catch { /* not base64: legacy only */ }
  return out.filter(k => k.length)
}

// headers: { id, timestamp, signature } from webhook-id / webhook-timestamp / webhook-signature ("v1,<b64> v1,<b64>").
export async function verifySignature(rawBody, headers, secret, nowSec = Date.now() / 1000) {
  const { id, timestamp, signature } = headers ?? {}
  if (!secret || !id || !timestamp || !signature) return false
  const t = Number(timestamp)
  if (!Number.isFinite(t) || Math.abs(nowSec - t) > 300) return false
  const msg = enc.encode(`${id}.${timestamp}.${rawBody}`)
  const sigs = []
  for (const part of String(signature).split(' ')) {
    if (!part.startsWith('v1,')) continue
    try { sigs.push(unb64(part.slice(3))) } catch { /* skip malformed entry */ }
  }
  for (const k of keyBytes(secret)) {
    const key = await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
    for (const sig of sigs) if (await crypto.subtle.verify('HMAC', key, sig, msg)) return true   // constant time
  }
  return false
}

// Paid states are Pro until the period end; a canceled (ended) subscription keeps only what ends_at says.
// Anything else (including statuses we don't know) is ignored rather than guessed at.
export function proFromEvent(event) {
  const d = event?.data
  const userId = d?.customer?.external_id
  if (!String(event?.type).startsWith('subscription.') || typeof userId !== 'string' || !uuid.test(userId)) return null
  let pro_until
  if (['active', 'trialing', 'past_due'].includes(d.status)) pro_until = d.current_period_end
  else if (d.status === 'canceled') pro_until = d.ended_at ?? d.ends_at   // an early revoke ends access now, whatever ends_at said
  else if (['unpaid', 'incomplete', 'incomplete_expired', 'paused', 'trial_ended'].includes(d.status)) pro_until = null
  else return null
  return { userId, pro_until: pro_until ?? null }
}

export const proActive = (sub, nowMs = Date.now()) => Date.parse(sub?.pro_until ?? '') > nowMs
