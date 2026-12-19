import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_FILE, QUOTA, GRACE_DAYS, PENDING_MINUTES, r2Key, proActive, inGrace, cleanupDue, checkUpload, commitOk, cleanName, overCap } from '../supabase/functions/_shared/library.js'

test('constants', () => {
  assert.equal(MAX_FILE, 150 * 1024 * 1024)
  assert.equal(QUOTA, 10 * 1024 ** 3)
  assert.equal(GRACE_DAYS, 30)
  assert.equal(PENDING_MINUTES, 60)
})

test('r2Key only accepts a uuid and a 64-char hex hash', () => {
  const uid = '123e4567-e89b-42d3-a456-426614174000', sha = 'a'.repeat(64)
  assert.equal(r2Key(uid, sha), `${uid}/${sha}`)
  for (const [u, s] of [['../x', sha], [uid, '../' + sha.slice(3)], [uid, sha.toUpperCase()], [uid, sha + 'a'], [undefined, sha]])
    assert.throws(() => r2Key(u, s), /bad key/)
})

test('lapse boundary: upload ends with Pro, download lasts 30 days inclusive, cleanup after', () => {
  const end = Date.parse('2026-12-01T00:00:00Z'), day = 864e5, sub = { pro_until: new Date(end).toISOString() }
  assert.equal(proActive(sub, end - 1), true);  assert.equal(proActive(sub, end), false)
  assert.equal(inGrace(sub, end + 30 * day), true);  assert.equal(inGrace(sub, end + 30 * day + 1), false)
  assert.equal(cleanupDue(sub, end + 30 * day), false);  assert.equal(cleanupDue(sub, end + 30 * day + 1), true)
  assert.equal(cleanupDue(null, end), false);  assert.equal(cleanupDue({ pro_until: 'junk' }, end), false)
  assert.equal(inGrace(null, end), false);  assert.equal(inGrace({ pro_until: 'junk' }, end), false)
  assert.equal(proActive(null, end), false);  assert.equal(proActive({ pro_until: 'junk' }, end), false)
})

test('checkUpload reasons in order', () => {
  const now = Date.parse('2026-12-01T00:00:00Z')
  const sub = { pro_until: new Date(now + 864e5).toISOString() }
  const sha = 'b'.repeat(64)
  const good = { sub, terms: true, size: 1000, sha, used: 0, now, blocked: false }
  const run = o => checkUpload({ ...good, ...o })
  assert.deepEqual(run({}), { ok: true })
  assert.deepEqual(run({ sha: 'xyz' }), { ok: false, reason: 'sha' })
  assert.deepEqual(run({ sha: 'B'.repeat(64) }), { ok: false, reason: 'sha' })
  for (const size of [0, 1.5, -1, MAX_FILE + 1, '5', NaN, undefined])
    assert.deepEqual(run({ size }), { ok: false, reason: 'size' })
  assert.deepEqual(run({ size: MAX_FILE }), { ok: true })
  assert.deepEqual(run({ size: 1 }), { ok: true })
  assert.deepEqual(run({ sub: { pro_until: new Date(now).toISOString() } }), { ok: false, reason: 'pro' })
  assert.deepEqual(run({ sub: null }), { ok: false, reason: 'pro' })
  assert.deepEqual(run({ terms: false }), { ok: false, reason: 'terms' })
  assert.deepEqual(run({ blocked: true }), { ok: false, reason: 'blocked' })
  assert.deepEqual(run({ used: QUOTA - 1000 }), { ok: true })
  assert.deepEqual(run({ used: QUOTA - 1000 + 1 }), { ok: false, reason: 'cap' })
  // two failures report the earlier check
  assert.deepEqual(run({ sha: 'x', size: 0 }), { ok: false, reason: 'sha' })
  assert.deepEqual(run({ size: 0, terms: false }), { ok: false, reason: 'size' })
  assert.deepEqual(run({ sub: null, terms: false }), { ok: false, reason: 'pro' })
  assert.deepEqual(run({ terms: false, blocked: true }), { ok: false, reason: 'terms' })
  assert.deepEqual(run({ blocked: true, used: QUOTA }), { ok: false, reason: 'blocked' })
  // size is checked before Pro, Pro before terms
  assert.deepEqual(run({ size: 0, sub: null }), { ok: false, reason: 'size' })
  assert.deepEqual(run({ size: MAX_FILE + 1, sub: null }), { ok: false, reason: 'size' })
  assert.deepEqual(run({ size: 1000, sub: null }), { ok: false, reason: 'pro' })
  // a quota figure that is not a number fails closed
  for (const used of [NaN, undefined, null, '0', Infinity]) assert.deepEqual(run({ used }), { ok: false, reason: 'cap' })
})

test('commitOk compares exact sizes', () => { assert.equal(commitOk({ size: 5 }, 5), true); assert.equal(commitOk({ size: 5 }, 4), false); assert.equal(commitOk({ size: 5 }, undefined), false)
  for (const h of [NaN, Infinity, 5.5, '5', null]) assert.equal(commitOk({ size: h }, h), false)
  assert.equal(commitOk(undefined, 5), false)
})

test('cleanName removes path and header characters', () => { assert.equal(cleanName('a/b\\c"d\r\ne.mp3'), 'abcde.mp3'); assert.equal(cleanName('  '), 'song'); assert.equal(Array.from(cleanName('x'.repeat(300))).length, 200); assert.equal(cleanName(undefined), 'song')
  assert.equal(Array.from(cleanName('😀'.repeat(300))).length, 200)
  assert.equal(cleanName('a\x00b\x7fc\x1fd'), 'abcd')
})

test('client and server constants agree', async () => {
  const client = await import('../src/librarysync.js')
  for (const k of ['MAX_FILE', 'QUOTA', 'GRACE_DAYS']) assert.equal(client[k], { MAX_FILE, QUOTA, GRACE_DAYS }[k], k)
})

test('overCap: only usage within the quota passes, bad numbers fail closed', () => {
  assert.equal(overCap(QUOTA), false)
  assert.equal(overCap(0), false)
  assert.equal(overCap(QUOTA + 1), true)
  for (const v of [NaN, undefined, Infinity, null]) assert.equal(overCap(v), true)
})
