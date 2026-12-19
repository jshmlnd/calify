// Turns a Polar subscription webhook into a subscriptions row (Calify Pro).
// Deploy with --no-verify-jwt: Polar has no Supabase JWT, the Standard Webhooks signature is the authentication.
import { verifySignature, proFromEvent } from '../_shared/billing.js'

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const raw = await req.text()
  const headers = {
    id: req.headers.get('webhook-id') ?? '',
    timestamp: req.headers.get('webhook-timestamp') ?? '',
    signature: req.headers.get('webhook-signature') ?? '',
  }
  if (!(await verifySignature(raw, headers, Deno.env.get('POLAR_WEBHOOK_SECRET') ?? ''))) {
    return new Response('Bad signature', { status: 403 })
  }
  let event
  try { event = JSON.parse(raw) } catch { return new Response('Bad body', { status: 400 }) }

  const pro = proFromEvent(event)
  if (!pro) return Response.json({ ignored: true })   // 200 so Polar doesn't retry an event we can never use

  // Last write wins: events can arrive out of order, and the next renewal event corrects it.
  const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/subscriptions?on_conflict=user_id`, {
    method: 'POST',
    headers: {
      apikey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify({ user_id: pro.userId, pro_until: pro.pro_until, updated_at: new Date().toISOString() }),
  })
  // A user id with no profile fails the foreign key (409): not retryable, so acknowledge it. Other failures retry.
  if (r.status === 409) return Response.json({ ignored: true })
  if (!r.ok) return new Response('Could not save', { status: 500 })
  return Response.json({ ok: true })
})
