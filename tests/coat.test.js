import test from 'node:test'
import assert from 'node:assert/strict'
import { coat, LAYOUT } from '../src/coat.js'

const shape = d => d.replace(/-?\d+(\.\d+)?/g, '#')

// Sample the closed Bézier path densely, then point-in-polygon.
function polygon(d) {
  const n = d.match(/-?\d+(\.\d+)?/g).map(Number)
  const pts = [[n[0], n[1]]]
  for (let i = 2; i + 5 < n.length; i += 6) {
    const [x0, y0] = pts.at(-1)
    for (let s = 1; s <= 16; s++) {
      const t = s / 16, u = 1 - t
      pts.push([u ** 3 * x0 + 3 * u * u * t * n[i] + 3 * u * t * t * n[i + 2] + t ** 3 * n[i + 4], u ** 3 * y0 + 3 * u * u * t * n[i + 1] + 3 * u * t * t * n[i + 3] + t ** 3 * n[i + 5]])
    }
  }
  return pts
}
const inside = (pts, [x, y]) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c } return c }
const grid = ([x0, y0, x1, y1]) => { const o = []; for (let x = x0; x <= x1; x += (x1 - x0) / 8) for (let y = y0; y <= y1; y += (y1 - y0) / 6) o.push([x, y]); return o }

test('a song always wears the same coat', () => {
  assert.deepEqual(coat('l:abc'), coat('l:abc'))
  assert.notDeepEqual(coat('l:abc'), coat('l:abd'))
})

test('every coat has the same path structure, so one morphs into the next', () => {
  for (const f of ['wide', 'tall']) {
    const a = coat('l:one', f), b = coat('track-two', f), c = coat(undefined, f)
    for (const k of ['ginger', 'patch', 'spot']) { assert.equal(shape(a[k]), shape(b[k]), f + k); assert.equal(shape(a[k]), shape(c[k]), f + k) }
  }
})

test('wide: the wordmark sits on the ginger field and the nav links on clear ground', () => {
  const L = LAYOUT.wide
  for (let i = 0; i < 300; i++) {
    const c = coat('site' + i), g = polygon(c.ginger)
    for (const pt of grid(L.brand)) assert.ok(inside(g, pt), `site${i}: wordmark point ${pt} off the ginger`)
    for (const pt of grid(L.nav)) for (const b of [g, polygon(c.patch), polygon(c.spot)]) assert.ok(!inside(b, pt), `site${i}: nav point ${pt} covered`)
  }
})

test('tall: the wordmark sits on the corner spot', () => {
  for (let i = 0; i < 300; i++) {
    const s = polygon(coat('site' + i, 'tall').spot)
    for (const pt of grid(LAYOUT.tall.brand)) assert.ok(inside(s, pt), `site${i}: wordmark point ${pt} off the spot`)
  }
})

test('band: the ginger field hugs the art from the top-left and never reaches the title', () => {
  const [ax0, ay0, ax1, ay1] = LAYOUT.band.art
  for (let i = 0; i < 300; i++) {
    const c = coat('list' + i, 'band'), g = polygon(c.ginger), s = polygon(c.spot)
    assert.ok(Math.max(...g.map(q => q[0])) <= ax1 && Math.max(...g.map(q => q[1])) <= ay1, `list${i}: ginger passes the art's right or bottom edge`)
    for (const pt of grid([ax0, ay0, ax0 + 10, ay0 + 10])) assert.ok(inside(g, pt), `list${i}: art corner ${pt} off the ginger`)
    assert.ok(Math.min(...g.map(q => q[0])) < 30 && Math.min(...g.map(q => q[1])) < 10, `list${i}: ginger stays inside the header`)
    assert.ok(s.every(([x, y]) => x >= 0 && x <= 100 && y >= 0 && y <= 100), `list${i}: spot leaves its box`)
  }
  assert.equal(shape(coat('a', 'band').ginger), shape(coat('b', 'band').ginger))
})

for (const f of ['wide', 'tall']) test(`${f}: the patch holds the controls, nothing covers the title, ginger runs off the edge`, () => {
  const L = LAYOUT[f]
  for (let i = 0; i < 300; i++) {
    const c = coat('song' + i, f), g = polygon(c.ginger), p = polygon(c.patch), s = polygon(c.spot)
    for (const pt of grid(L.controls)) assert.ok(inside(p, pt), `song${i}: controls point ${pt} off the patch`)
    for (const pt of grid(L.title)) for (const b of [g, p, s]) assert.ok(!inside(b, pt), `song${i}: title point ${pt} covered`)
    assert.ok(Math.min(...g.map(q => q[0])) < 0, `song${i}: ginger stays on screen`)
    if (L.listeners) for (const pt of grid(L.listeners)) assert.ok(inside(p, pt), `song${i}: listeners point ${pt} off the patch`)
    for (const pt of grid(L.art)) assert.ok(!inside(s, pt), `song${i}: spot covers art point ${pt}`)
  }
})
