import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extendQueue, fadeDue, eqPath, upcoming } from '../src/playback.js'
import { effectiveTheme } from '../src/theme.js'

const a = { id: 'a' }, b = { id: 'b' }, c = { id: 'c' }

test('autoplay appends the songs not already queued', () => {
  const out = extendQueue([a], [0], [a, b, c], () => 0)
  assert.deepEqual(out.ctxTracks.map(t => t.id).sort(), ['a', 'b', 'c'])
  assert.deepEqual(out.order, [0, 1, 2])
})

test('autoplay replays the library when everything was queued, and stops with an empty library', () => {
  assert.equal(extendQueue([a, b], [1, 0], [a, b], () => 0).order.length, 4)
  assert.equal(extendQueue([a], [0], []), null)
})

test('upcoming names the song next() will play', () => {
  const s = { upNext: [], ctxTracks: [a, b, c], order: [2, 0, 1], pos: 0, repeat: 'off', autoplay: false, local: [a] }
  assert.equal(upcoming(s), a)                                       // play order, not list order
  assert.equal(upcoming({ ...s, upNext: [b] }), b)                   // the queue goes first
  assert.equal(upcoming({ ...s, pos: 2 }), c)                        // the end wraps around
  assert.equal(upcoming({ ...s, pos: 2, autoplay: true }), null)     // autoplay picks later
  assert.equal(upcoming({ ...s, pos: 2, autoplay: true, repeat: 'all' }), c)
  assert.equal(upcoming({ ...s, pos: 2, autoplay: true, local: [] }), c)
  assert.equal(upcoming({ ...s, ctxTracks: [], order: [], autoplay: true }), undefined)
})

test('crossfade starts only inside the last N seconds of a long enough song', () => {
  assert.equal(fadeDue(95, 100, 6), true)
  assert.equal(fadeDue(90, 100, 6), false)
  assert.equal(fadeDue(95, 100, 0), false)
  assert.equal(fadeDue(8, 10, 6), false)
  assert.equal(fadeDue(0, NaN, 6), false)
})

test('the light/dark preference overrides the profile theme', () => {
  assert.equal(effectiveTheme(null, 'midnight'), 'midnight')
  assert.equal(effectiveTheme(null, undefined), 'calico')
  assert.equal(effectiveTheme('light', 'midnight'), 'daylight')
  assert.equal(effectiveTheme('dark', 'daylight'), 'calico')
  assert.equal(effectiveTheme('dark', 'midnight'), 'midnight')
})

test('the equalizer field passes through every band and never leaves the plot', () => {
  assert.ok(eqPath([0, 0, 0, 0, 0]).startsWith('M0 50L50 50C'))
  const d = eqPath([12, -12, 12, -12, 0])
  for (const p of [' 50 0C', ' 150 100C', ' 250 0C', ' 350 100C', ' 450 50L500 50V100H0Z']) assert.ok(d.replace('L50 0C', ' 50 0C').includes(p), p)
  const ys = d.match(/-?[\d.]+ -?[\d.]+/g).map(p => +p.split(' ')[1])
  assert.ok(ys.every(y => y >= 0 && y <= 100))
})
