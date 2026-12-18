import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  COLLAB_MEMBERS, COLLAB_TRACKS, POLL_MS, collabRow, matchTracks, playable,
  canEdit, normalizeCode, formatCode, collabError, cleanName,
} from '../src/collab.js'

test('constants', () => {
  assert.deepEqual([COLLAB_MEMBERS, COLLAB_TRACKS, POLL_MS], [10, 500, 20000])
})

test('collabRow cuts, strips NUL and clamps duration', () => {
  const r = collabRow({ title: 'a'.repeat(500), artist: 'b'.repeat(500), duration: 183.6 })
  assert.equal(r.title.length, 200)
  assert.equal(r.artist.length, 200)
  assert.ok(r.track_key.length <= 401)
  assert.equal(r.album, '')
  assert.equal(r.duration, 184)
  const n = collabRow({ title: 'a\u0000b', artist: 'x\u0000', album: '\u0000z' })
  for (const v of Object.values(n)) assert.ok(!String(v).includes('\u0000'))
  assert.equal(n.title, 'ab')
  assert.deepEqual([NaN, -5, 999999].map((duration) => collabRow({ title: 't', artist: 'a', duration }).duration), [0, 0, 86400])
})

test('matchTracks', () => {
  const rows = [collabRow({ title: 'Hello', artist: 'Adele' }), collabRow({ title: 'Nope', artist: 'Nobody' })]
  const lib = [{ title: ' HELLO ', artist: 'adele', n: 1 }, { title: 'hello', artist: 'ADELE', n: 2 }]
  const m = matchTracks(rows, lib)
  assert.equal(m[0].match.n, 1)
  assert.equal(m[1].match, null)
  assert.equal(m[0].id, 'collab:' + rows[0].track_key)
  assert.ok(matchTracks(rows, []).every((x) => x.match === null))
})

test('playable', () => {
  const a = { title: 'a', artist: 'x' }, b = { title: 'b', artist: 'x' }
  const rows = matchTracks(
    [collabRow(a), collabRow({ title: 'zz', artist: 'x' }), collabRow(b)], [b, a])
  assert.deepEqual(playable(rows), [a, b])
  assert.deepEqual(playable([]), [])
})

test('canEdit', () => {
  assert.equal(canEdit({ member: true, pro: true }), true)
  for (const o of [{ member: true, pro: false }, { member: false, pro: true }, { member: false, pro: false }, {}])
    assert.equal(canEdit(o), false)
})

test('invite codes', () => {
  assert.equal(normalizeCode(' abcde-12345 '), 'ABCDE12345')
  for (const v of ['ABCDE1234', 'ABCDE123456', 'ABCDG12345', '', null]) assert.equal(normalizeCode(v), null)
  assert.equal(formatCode('ABCDE12345'), 'ABCDE-12345')
})

test('collabError', () => {
  const fb = "Couldn't do that. Check your connection."
  assert.equal(collabError({ hint: 'pro' }), 'Collaborative playlists are part of Calify Pro.')
  assert.equal(collabError({ hint: 'full' }), 'This playlist is full.')
  assert.equal(collabError({ hint: 'code' }), "That invite code didn't work.")
  assert.equal(collabError({ hint: 'limit' }), 'This playlist has reached 500 songs.')
  assert.equal(collabError({ hint: 'owner' }), 'Only the owner can do that.')
  assert.equal(collabError({ hint: 'name' }), 'Give the playlist a name.')
  assert.equal(collabError({ hint: 'gone' }), "You're no longer in this playlist.")
  assert.equal(collabError({ code: '23505' }), 'Already in this playlist.')
  assert.equal(collabError({ code: '42501' }), 'Collaborative playlists are part of Calify Pro.')   // write refused by RLS
  for (const v of [null, undefined, {}]) assert.equal(collabError(v), fb)
})

test('cleanName', () => {
  assert.equal(cleanName('  Road\u0000 trip '), 'Road trip')
  assert.equal(cleanName('x'.repeat(100)).length, 80)
  assert.equal(cleanName(' \u0000 '), '')
  assert.equal(cleanName(null), '')
})

const LONE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/
test('collabRow never leaves half an emoji and keeps key within 401 code points', () => {
  const t = { title: 'a'.repeat(199) + '😀😀', artist: '😀'.repeat(250), album: 'b'.repeat(199) + '😀x', duration: 1 }
  const r = collabRow(t)
  for (const v of [r.title, r.artist, r.album, r.track_key]) assert.ok(!LONE.test(v))
  assert.ok(Array.from(r.track_key).length <= 401)
})

test('a title longer than 200 characters matches its own row', () => {
  const t = { id: 'x', title: 'T'.repeat(300), artist: 'A', duration: 1 }
  const [m] = matchTracks([{ ...collabRow(t) }], [t])
  assert.equal(m.match, t)
})
