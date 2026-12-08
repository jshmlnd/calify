import test from 'node:test'
import assert from 'node:assert/strict'
import { coat } from '../src/coat.js'

const shape = d => d.replace(/-?\d+(\.\d+)?/g, '#')

test('a song always wears the same coat', () => {
  assert.deepEqual(coat('l:abc'), coat('l:abc'))
  assert.notDeepEqual(coat('l:abc'), coat('l:abd'))
})

test('every coat has the same path structure, so one morphs into the next', () => {
  const a = coat('l:one'), b = coat('track-two'), c = coat(undefined)
  for (const k of ['ginger', 'patch', 'spot']) {
    assert.equal(shape(a[k]), shape(b[k]), k)
    assert.equal(shape(a[k]), shape(c[k]), k)
  }
})

test('patches stay around the art, never across the title column', () => {
  for (let i = 0; i < 200; i++) {
    const nums = Object.values(coat('song' + i)).join(' ').match(/-?\d+(\.\d+)?/g).map(Number)
    const xs = nums.filter((_, j) => j % 2 === 0)
    assert.ok(Math.max(...xs) <= 140 && Math.min(...xs) >= -45, `song${i}: ${Math.min(...xs)}..${Math.max(...xs)}`)
  }
})
