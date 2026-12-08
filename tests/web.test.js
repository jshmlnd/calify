import test from 'node:test'
import assert from 'node:assert/strict'
import { isWeb, browserKeeps, canHost } from '../src/web.js'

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
