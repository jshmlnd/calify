import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { verifySignature, proFromEvent, proActive } from '../supabase/functions/_shared/billing.js'

const NEW = 'whsec_' + Buffer.from('a-sixteen-byte-key-for-tests!!').toString('base64')
const NOW = 1_800_000_000

// Standard Webhooks: v1,<base64 HMAC-SHA256 of "id.timestamp.body">. New secrets key on the base64-decoded part; legacy on the whole string's bytes.
const sign = (body, secret, id = 'msg_1', ts = NOW, legacy = false) => {
  const key = legacy ? Buffer.from(secret) : Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
  return 'v1,' + createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest('base64')
}
const hdr = (body, secret, o = {}) => ({ id: o.id ?? 'msg_1', timestamp: String(o.ts ?? NOW), signature: o.sig ?? sign(body, secret, o.id, o.ts, o.legacy) })

test('verifySignature accepts new-style and legacy signatures', async () => {
  const body = '{"type":"x"}'
  assert.equal(await verifySignature(body, hdr(body, NEW), NEW, NOW), true)
  assert.equal(await verifySignature(body, hdr(body, NEW, { legacy: true }), NEW, NOW), true)
})

test('verifySignature accepts any matching entry in a signature list', async () => {
  const body = '{}'
  const good = sign(body, NEW)
  assert.equal(await verifySignature(body, hdr(body, NEW, { sig: `v1,AAAA ${good}` }), NEW, NOW), true)
})

test('verifySignature rejects wrong secret, altered body, bad headers and stale timestamps', async () => {
  const body = '{"a":1}'
  const h = hdr(body, NEW)
  assert.equal(await verifySignature(body, h, 'whsec_' + Buffer.from('another-key-another-key').toString('base64'), NOW), false)
  assert.equal(await verifySignature(body + ' ', h, NEW, NOW), false)
  assert.equal(await verifySignature(body, h, '', NOW), false)
  assert.equal(await verifySignature(body, { ...h, id: '' }, NEW, NOW), false)
  assert.equal(await verifySignature(body, { ...h, signature: '' }, NEW, NOW), false)
  assert.equal(await verifySignature(body, { ...h, signature: 'v1,!!notbase64' }, NEW, NOW), false)
  assert.equal(await verifySignature(body, h, NEW, NOW + 301), false)
  assert.equal(await verifySignature(body, h, NEW, NOW - 301), false)
  assert.equal(await verifySignature(body, { ...h, timestamp: 'abc' }, NEW, NOW), false)
  assert.equal(await verifySignature(body, undefined, NEW, NOW), false)
  assert.equal(await verifySignature(body, h, NEW, NOW + 299), true)
})

const UID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b'
const ev = (status, extra = {}, type = 'subscription.updated') => ({
  type,
  data: { status, current_period_end: '2027-01-17T00:00:00Z', ends_at: null, customer: { external_id: UID }, ...extra },
})

test('proFromEvent: paying states are Pro until the period end', () => {
  for (const s of ['active', 'trialing', 'past_due']) {
    assert.deepEqual(proFromEvent(ev(s)), { userId: UID, pro_until: '2027-01-17T00:00:00Z' }, s)
  }
})

test('proFromEvent: canceled uses ends_at, or nothing', () => {
  assert.equal(proFromEvent(ev('canceled', { ends_at: '2027-01-10T00:00:00Z' })).pro_until, '2027-01-10T00:00:00Z')
  assert.equal(proFromEvent(ev('canceled')).pro_until, null)
})

test('proFromEvent: an early revoke ends Pro at ended_at, not the old period end', () => {
  const r = proFromEvent(ev('canceled', { ends_at: '2027-01-17T00:00:00Z', ended_at: '2026-12-20T00:00:00Z' }))
  assert.equal(r.pro_until, '2026-12-20T00:00:00Z')
})

test('proFromEvent: ended states clear Pro', () => {
  for (const s of ['unpaid', 'incomplete', 'incomplete_expired', 'paused', 'trial_ended']) assert.equal(proFromEvent(ev(s)).pro_until, null, s)
})

test('proFromEvent ignores events it cannot attribute to a user', () => {
  assert.equal(proFromEvent(ev('active', { customer: {} })), null)
  assert.equal(proFromEvent(ev('active', { customer: { external_id: 'nope' } })), null)
  assert.equal(proFromEvent(ev('active', { customer: null })), null)
  assert.equal(proFromEvent(ev('active', {}, 'order.paid')), null)
  assert.equal(proFromEvent({ type: 'subscription.updated' }), null)
  assert.equal(proFromEvent(null), null)
  assert.equal(proFromEvent(ev('weird-new-status')), null)
})

test('proActive: only a future pro_until counts', () => {
  const now = Date.parse('2027-01-01T00:00:00Z')
  assert.equal(proActive({ pro_until: '2027-01-02T00:00:00Z' }, now), true)
  assert.equal(proActive({ pro_until: '2026-12-31T00:00:00Z' }, now), false)
  for (const s of [null, undefined, {}, { pro_until: null }, { pro_until: 'garbage' }]) assert.equal(proActive(s, now), false)
})
