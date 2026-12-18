import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_PENDING, PENDING_DAYS, listenThreshold, newListen, listenStep,
  trackKey, playRow, pendingFor, capPending,
} from '../src/stats.js'

test('listenThreshold', () => {
  assert.equal(listenThreshold(200), 30)
  assert.equal(listenThreshold(40), 20)
  for (const d of [0, NaN, Infinity, undefined]) assert.equal(listenThreshold(d), 30)
})

const walk = (s, from, to, duration, fires = []) => {
  for (let i = Math.round(from * 4); i <= Math.round(to * 4); i++) {
    s = listenStep(s, i / 4, duration)
    if (s.fired) fires.push(i / 4)
  }
  return s
}

test('listenStep fires once when 30 s are heard', () => {
  const fires = []
  let s = walk(newListen(), 0, 29.75, 200, fires)
  assert.equal(s.done, false)
  s = walk(s, 30, 60, 200, fires)
  assert.deepEqual(fires, [30])
  assert.equal(s.done, true)
  assert.equal(s.fired, false)
})

test('seeks and pauses add nothing', () => {
  let s = newListen()
  for (const t of [0, 0.25, 150, 150.25]) s = listenStep(s, t, 200)
  assert.equal(s.secs, 0.5)
  s = listenStep(s, 10, 200)
  assert.equal(s.secs, 0.5)
  s = listenStep(s, 10, 200)
  assert.equal(s.secs, 0.5)
})

test('short and unknown-length songs', () => {
  const fires = []
  walk(newListen(), 0, 60, 40, fires)
  assert.deepEqual(fires, [20])
  const f2 = []
  walk(newListen(), 0, 60, 0, f2)
  assert.deepEqual(f2, [30])
})

test('trackKey', () => {
  assert.equal(trackKey({ title: ' Hello ', artist: 'ADELE' }), trackKey({ title: 'hello', artist: 'Adele' }))
  assert.notEqual(trackKey({ title: 'hello', artist: 'a' }), trackKey({ title: 'hello', artist: 'b' }))
})

test('playRow', () => {
  const t = { title: 'x'.repeat(500), artist: 'A' }
  const r = playRow(t, 29.6, 0, 'u1')
  assert.equal(r.title.length, 200)
  assert.equal(r.secs, 30)
  assert.equal(r.album, '')
  assert.equal(r.uid, 'u1')
  assert.equal(r.played_at, '1970-01-01T00:00:00.000Z')
  assert.equal(playRow(t, 0, 0, 'u').secs, 1)
  assert.equal(playRow(t, 999999, 0, 'u').secs, 86400)
})

test('playRow keeps track_key within the 500-char database limit', () => {
  const r = playRow({ title: 'T'.repeat(500), artist: 'A'.repeat(500) }, 30, 0, 'u')
  assert.ok(r.track_key.length <= 500)
  assert.ok(r.title.length <= 200 && r.artist.length <= 200)
  // short values keep the same key as before
  assert.equal(playRow({ title: ' Hello ', artist: 'ADELE' }, 30, 0, 'u').track_key, 'hello\u001fadele')
})

test('playRow never sends a NUL character (Postgres text rejects it, error 22P05)', () => {
  const r = playRow({ title: 'a\u0000b', artist: 'c\u0000d', album: 'e\u0000f' }, 30, 0, 'u')
  for (const v of [r.track_key, r.title, r.artist, r.album]) assert.ok(!v.includes('\u0000'), JSON.stringify(v))
  assert.equal(r.track_key, 'ab\u001fcd')
})

test('pendingFor', () => {
  const now = Date.now()
  const day = 86400000
  const row = (uid, days) => ({ uid, played_at: new Date(now - days * day).toISOString() })
  const q = [row('a', 1), row('b', 1), row('a', PENDING_DAYS + 1), row('b', PENDING_DAYS + 1)]
  const { mine, rest } = pendingFor(q, 'a', now)
  assert.deepEqual(mine, [q[0]])
  assert.deepEqual(rest, [q[1]])
})

test('capPending keeps the newest', () => {
  const q = Array.from({ length: MAX_PENDING + 1 }, (_, i) => i)
  const c = capPending(q)
  assert.equal(c.length, MAX_PENDING)
  assert.equal(c[0], 1)
})

test('playRow never leaves half an emoji', async () => {
  const { playRow } = await import('../src/stats.js')
  const r = playRow({ title: 'a'.repeat(199) + '😀😀', artist: 'x', album: 'b'.repeat(199) + '😀' }, 30, 0, 'u')
  for (const v of [r.title, r.artist, r.album]) assert.ok(!/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(v))
})
