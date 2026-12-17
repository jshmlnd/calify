import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FREE_ROOM, PRO_ROOM, isPro, roomCap, checkoutUrl } from '../src/plan.js'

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

test('checkoutUrl carries only the user id, and keeps an existing query', () => {
  const u = new URL(checkoutUrl('https://shop.example/buy/abc', 'u 1'))
  assert.equal(u.origin + u.pathname, 'https://shop.example/buy/abc')
  assert.equal(u.searchParams.get('checkout[custom][user_id]'), 'u 1')
  assert.deepEqual([...u.searchParams.keys()], ['checkout[custom][user_id]'])   // no email or name
  const v = new URL(checkoutUrl('https://shop.example/buy/abc?embed=1', 'u1'))
  assert.equal(v.searchParams.get('embed'), '1')
  assert.equal(v.searchParams.get('checkout[custom][user_id]'), 'u1')
})
