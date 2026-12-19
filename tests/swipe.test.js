import { test } from 'node:test'
import assert from 'node:assert/strict'
import { swipeDir } from '../src/swipe.js'

test('swipeDir: a long mostly-horizontal drag is a swipe, anything else is not', () => {
  assert.equal(swipeDir(-80, 5), 'next')
  assert.equal(swipeDir(80, -5), 'prev')
  assert.equal(swipeDir(-49, 0), null)        // too short
  assert.equal(swipeDir(-80, 70), null)       // mostly vertical: a scroll
  assert.equal(swipeDir(0, 0), null)          // a tap
  assert.equal(swipeDir(NaN, 0), null)
})
