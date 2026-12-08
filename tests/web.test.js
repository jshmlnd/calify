import test from 'node:test'
import assert from 'node:assert/strict'
import { isWeb, browserKeeps, canHost, stashJoin, takeJoin } from '../src/web.js'

test('isWeb is false in the desktop and Android apps', () => {
  assert.equal(isWeb({}), true)
  assert.equal(isWeb({ calify: {} }), false)
  assert.equal(isWeb({ Capacitor: { isNativePlatform: () => true } }), false)
  assert.equal(isWeb({ Capacitor: { isNativePlatform: () => false } }), true)
})

test('the browser keeps reload, new window and zoom keys', () => {
  for (const k of ['n', 'r', '=', '+', '-', '0']) assert.equal(browserKeeps(k), true, k)
  for (const k of ['l', 'f', 'p', 's', 'ArrowRight']) assert.equal(browserKeeps(k), false, k)
})

test('hosting needs captureStream', () => {
  assert.equal(canHost({ captureStream() {} }), true)
  assert.equal(canHost({ mozCaptureStream() {} }), false)
  assert.equal(canHost(undefined), false)
})

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) } }

test('a join code is stashed, removed from the address and taken once', () => {
  const s = mem()
  assert.equal(stashJoin('?join=cali-0042', s), '')
  assert.equal(stashJoin('', s), '')   // back from Google: the code is still there
  assert.equal(takeJoin(s), 'CALI-0042')
  assert.equal(takeJoin(s), null)
})

test('other parameters survive and junk codes are dropped', () => {
  const s = mem()
  assert.equal(stashJoin('?code=abc&join=CALI-0001', s), '?code=abc')
  takeJoin(s)
  for (const q of ['?join=abc', '?join=%', '?join=']) assert.equal(stashJoin(q, s), '', q)
  assert.equal(takeJoin(s), null)
})

test('blocked storage does not throw', () => {
  const bad = { getItem() { throw 1 }, setItem() { throw 1 }, removeItem() { throw 1 } }
  assert.equal(stashJoin('?join=CALI-0001', bad), '')
  assert.equal(takeJoin(bad), null)
  assert.equal(takeJoin(undefined), null)
})
