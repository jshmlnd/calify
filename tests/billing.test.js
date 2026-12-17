import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { verifySignature, proFromEvent } from '../supabase/functions/_shared/billing.js'

const sign = (body, secret) => createHmac('sha256', secret).update(body).digest('hex')

test('verifySignature accepts only the exact body signed with the secret', async () => {
  const body = '{"meta":{}}'
  assert.equal(await verifySignature(body, sign(body, 's3cret'), 's3cret'), true)
  assert.equal(await verifySignature(body, sign(body, 'other'), 's3cret'), false)
  assert.equal(await verifySignature(body + ' ', sign(body, 's3cret'), 's3cret'), false)
  assert.equal(await verifySignature(body, '', 's3cret'), false)
  assert.equal(await verifySignature(body, 'zz-not-hex', 's3cret'), false)
  assert.equal(await verifySignature(body, null, 's3cret'), false)
  assert.equal(await verifySignature(body, sign(body, ''), ''), false)   // no secret configured never verifies
})

const UID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b'
const ev = (status, extra = {}) => ({
  meta: { custom_data: { user_id: UID } },
  data: { attributes: { status, renews_at: '2027-01-17T00:00:00Z', ends_at: null, urls: { customer_portal: 'https://shop.example/portal' }, ...extra } },
})

test('proFromEvent: paying states are Pro until the renewal date', () => {
  for (const s of ['active', 'on_trial', 'past_due']) {
    assert.deepEqual(proFromEvent(ev(s)), { userId: UID, pro_until: '2027-01-17T00:00:00Z', portal_url: 'https://shop.example/portal' }, s)
  }
})

test('proFromEvent: cancelled stays Pro until the paid period ends', () => {
  const r = proFromEvent(ev('cancelled', { renews_at: null, ends_at: '2027-01-10T00:00:00Z' }))
  assert.equal(r.pro_until, '2027-01-10T00:00:00Z')
})

test('proFromEvent: ended states clear Pro', () => {
  for (const s of ['expired', 'unpaid', 'paused']) assert.equal(proFromEvent(ev(s)).pro_until, null, s)
})

test('proFromEvent ignores events it cannot attribute to a user', () => {
  assert.equal(proFromEvent({ data: { attributes: { status: 'active' } } }), null)
  assert.equal(proFromEvent({ meta: { custom_data: { user_id: 'nope' } }, data: { attributes: { status: 'active' } } }), null)
  assert.equal(proFromEvent({ meta: { custom_data: { user_id: UID } } }), null)
  assert.equal(proFromEvent(null), null)
  assert.equal(proFromEvent(ev('weird-new-status')), null)
})

test('proFromEvent drops a portal link that is not https', () => {
  assert.equal(proFromEvent(ev('active', { urls: { customer_portal: 'javascript:alert(1)' } })).portal_url, null)
})
