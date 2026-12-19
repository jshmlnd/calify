import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fmtBytes, usedBytes, lapse, uploadAllowed, nextUploads, missingFromDevice, errorText, runQueue, sha256Hex } from '../src/librarysync.js'

test('fmtBytes', () => { assert.deepEqual([0, 512, 12288, 335544320, 1610612736].map(fmtBytes), ['0 B', '512 B', '12 KB', '320 MB', '1.5 GB']) })
test('usedBytes counts ready and pending only', () => { assert.equal(usedBytes([{ size: 5, status: 'ready' }, { size: 3, status: 'pending' }, { size: 9, status: 'removed' }, { size: 7, status: 'deleted' }]), 8) })
test('lapse states and days left', () => {
  const end = Date.parse('2026-12-01T00:00:00Z'), day = 864e5, at = () => ({ pro_until: new Date(end).toISOString() })
  assert.deepEqual(lapse(at(), end - 1), { state: 'pro', daysLeft: 0 })
  assert.deepEqual(lapse(at(), end + 1), { state: 'grace', daysLeft: 30 })
  assert.deepEqual(lapse(at(), end + 29.5 * day), { state: 'grace', daysLeft: 1 })
  // same boundaries as the server: Pro ends at pro_until, the 30 days run through the last millisecond
  assert.deepEqual(lapse(at(), end), { state: 'grace', daysLeft: 30 })
  assert.deepEqual(lapse(at(), end + 30 * day), { state: 'grace', daysLeft: 0 })
  assert.equal(lapse(at(), end + 30 * day + 1).state, 'gone');  assert.equal(lapse(null, end).state, 'none')
})
test('uploadAllowed', () => { assert.equal(uploadAllowed({ type: 'cellular' }, true), false); assert.equal(uploadAllowed({ type: 'wifi' }, true), true); assert.equal(uploadAllowed({}, true), true); assert.equal(uploadAllowed(undefined, true), true); assert.equal(uploadAllowed({ type: 'cellular' }, false), true); assert.equal(uploadAllowed({ type: 'unknown' }, true), true); assert.equal(uploadAllowed({ type: 'none' }, true), false) })
test('Android can tell Wi-Fi from mobile data', () => {
  assert.match(readFileSync(new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8'), /android\.permission\.ACCESS_NETWORK_STATE/)
})
test('nextUploads dedupes by hash and orders unhashed first', () => {
  const tracks = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
  const sha = new Map([['a', 'h1'], ['b', 'h1'], ['c', 'h2']])   // d has no hash yet; h2 is already in the cloud
  assert.deepEqual(nextUploads(tracks, sha, new Set(['h2'])).map(t => t.id), ['d', 'a'])
})
test('missingFromDevice matches on title and artist like collaborative playlists', () => {
  const rows = [{ title: 'Song', artist: 'Art' }, { title: 'Other', artist: 'Art' }]
  assert.deepEqual(missingFromDevice(rows, [{ title: ' SONG ', artist: 'art' }]), [rows[1]])
})
test('errorText maps reasons and falls back', () => {
  for (const r of ['pro', 'terms', 'size', 'cap', 'blocked', 'sha', 'gone']) assert.notEqual(errorText(r), errorText('zzz'), r)
  assert.equal(errorText('notfound'), errorText('gone'))
  assert.equal(errorText('zzz'), "Couldn't reach your cloud library. Check your connection.")
})

const fail = (reason) => Object.assign(new Error('x'), { reason })
test('runQueue stops on cap and keeps what was done', async () => {
  const ran = []
  const r = await runQueue([1, 2, 3, 4], async (i) => { ran.push(i); if (i === 3) throw fail('cap'); return 'done' }, () => false)
  assert.deepEqual(r, { done: 2, skipped: 0, stopped: 'cap' })
  assert.deepEqual(ran, [1, 2, 3])
})
test('runQueue skips oversize and blocked files but stops on pro, terms and unknown errors', async () => {
  const withErr = (n, err) => runQueue([1, 2, 3], async (i) => { if (i === n) throw err; return 'done' }, () => false)
  for (const reason of ['size', 'blocked', 'sha']) assert.deepEqual(await withErr(2, fail(reason)), { done: 2, skipped: 1, stopped: null }, reason)
  for (const reason of ['pro', 'terms']) assert.deepEqual(await withErr(2, fail(reason)), { done: 1, skipped: 0, stopped: reason }, reason)
  assert.deepEqual(await withErr(2, new Error('boom')), { done: 1, skipped: 0, stopped: 'net' })
  assert.deepEqual(await runQueue([1, 2], async (i) => (i === 1 ? 'skip' : 'done'), () => false), { done: 1, skipped: 1, stopped: null })
})
test('runQueue honours shouldStop', async () => {
  let n = 0
  const r = await runQueue([1, 2, 3], async () => { n++; return 'done' }, () => n >= 1)
  assert.deepEqual(r, { done: 1, skipped: 0, stopped: 'paused' })
})

test('sha256Hex of a known blob', async () => {
  assert.equal(await sha256Hex(new Blob(['abc'])), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})
