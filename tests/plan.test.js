import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FREE_ROOM, PRO_ROOM, isPro, roomCap, billingText } from '../src/plan.js'

const now = Date.parse('2026-12-17T12:00:00Z')

test('isPro only for a pro_until in the future', () => {
  for (const sub of [null, undefined, {}, { pro_until: null }, { pro_until: 'not a date' }, { pro_until: '2026-12-16T12:00:00Z' }, { pro_until: '2026-12-17T12:00:00Z' }]) {
    assert.equal(isPro(sub, now), false, JSON.stringify(sub))
  }
  assert.equal(isPro({ pro_until: '2026-12-17T12:00:01Z' }, now), true)
})

test('roomCap is 2 for Free and 5 for Pro', () => {
  assert.equal(FREE_ROOM, 2)
  assert.equal(PRO_ROOM, 5)
  assert.equal(roomCap(null, now), 2)
  assert.equal(roomCap({ pro_until: '2027-01-17T12:00:00Z' }, now), 5)
  assert.equal(roomCap({ pro_until: '2026-01-17T12:00:00Z' }, now), 2)
})

test('billingText maps reasons to plain text', () => {
  assert.equal(billingText('pro'), 'You already have Calify Pro.')
  assert.equal(billingText('billing'), "Billing isn't available right now. Try again soon.")
  for (const [r, st] of [['auth', 401], [undefined, 401], ['auth', undefined]]) assert.equal(billingText(r, st), 'Sign in again to manage billing.')
  for (const [r, st] of [[undefined, undefined], ['weird', 500]]) assert.equal(billingText(r, st), "Couldn't reach billing. Check your connection.")
})
