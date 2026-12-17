// Merchant-of-record webhook logic (Lemon Squeezy shapes). Plain JS so Deno and node tests both import it.
// A different provider only needs a new proFromEvent and verifySignature; the table and the app don't change.

const hex = /^[0-9a-f]{64}$/i
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const enc = new TextEncoder()

// HMAC-SHA256 hex of the raw body. subtle.verify compares in constant time.
export async function verifySignature(rawBody, signature, secret) {
  if (!secret || typeof signature !== 'string' || !hex.test(signature)) return false
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const sig = Uint8Array.from(signature.match(/../g), b => parseInt(b, 16))
  return crypto.subtle.verify('HMAC', key, sig, enc.encode(rawBody))
}

// Paid states are Pro until the next renewal; cancelled stays Pro until the paid period ends.
// Anything else (including statuses we don't know) is ignored rather than guessed at.
export function proFromEvent(event) {
  const userId = event?.meta?.custom_data?.user_id
  const a = event?.data?.attributes
  if (!a || typeof userId !== 'string' || !uuid.test(userId)) return null
  let pro_until
  if (['active', 'on_trial', 'past_due'].includes(a.status)) pro_until = a.renews_at
  else if (a.status === 'cancelled') pro_until = a.ends_at
  else if (['expired', 'unpaid', 'paused'].includes(a.status)) pro_until = null
  else return null
  const portal = a.urls?.customer_portal
  return { userId, pro_until: pro_until ?? null, portal_url: typeof portal === 'string' && portal.startsWith('https://') ? portal : null }
}
