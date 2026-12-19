// Calify Pro: hands the signed-in user a Polar checkout link or customer-portal link.
// The user id comes only from the verified token, so a payment can only attach to the caller. Deployed with JWT on.
import { proActive } from '../_shared/billing.js'
import { isUuid } from '../_shared/library.js'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const env = (k: string) => Deno.env.get(k) ?? ''

// Polar's answer is never echoed; any failure is just 'billing'.
async function polar(path: string, body: unknown, extra: Record<string, string> = {}) {
  const base = env('POLAR_API') || 'https://api.polar.sh/v1'
  const r = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('POLAR_ACCESS_TOKEN')}`, 'Content-Type': 'application/json', ...extra },
    body: JSON.stringify(body),
  })
  if (!r.ok) throw new Error('polar')
  return r.json()
}
const https = (u: unknown) => (typeof u === 'string' && u.startsWith('https://') ? u : null)

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ reason: 'method' }, 405)
  try {
    const u = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: req.headers.get('Authorization') ?? '' } })
    const uid = u.ok ? (await u.json())?.id : null
    if (!isUuid(uid)) return json({ reason: 'auth' }, 401)

    let action: unknown
    try { action = (await req.json())?.action } catch { action = null }

    if (action === 'checkout') {
      const sr = env('SUPABASE_SERVICE_ROLE_KEY')
      const s = await fetch(`${env('SUPABASE_URL')}/rest/v1/subscriptions?user_id=eq.${uid}&select=pro_until&limit=1`, { headers: { apikey: sr, Authorization: `Bearer ${sr}` } })
      if (!s.ok) return json({ reason: 'billing' }, 502)
      if (proActive((await s.json())[0])) return json({ reason: 'pro' }, 409)   // a second subscription would double-charge
      const url = https((await polar('/checkouts/', { products: [env('POLAR_PRODUCT_ID')], external_customer_id: uid })).url)
      return url ? json({ url }) : json({ reason: 'billing' }, 502)
    }
    if (action === 'portal') {
      const url = https((await polar('/customer-sessions/', { external_customer_id: uid }, { 'Polar-Version': '2026-10' })).customer_portal_url)
      return url ? json({ url }) : json({ reason: 'billing' }, 502)
    }
    return json({ reason: 'bad' }, 400)
  } catch {
    return json({ reason: 'billing' }, 502)
  }
})
