// Every song wears its own calico coat: a ginger field behind the art and two contrast patches on its rim.
// Coordinates are in art units (the art covers 0..100 on both axes). Same command structure for every
// coat, so CSS can morph `d` from one song's coat to the next.

const N = 7 // points per blob

function rng(seed) {
  let h = 2166136261
  for (const c of String(seed ?? '')) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296 }
}

const f = n => n.toFixed(1)

// A soft closed blob through N wobbly rim points (Catmull-Rom turned into cubic Béziers).
function blob(cx, cy, r, rand) {
  const turn = rand() * Math.PI * 2
  const pts = Array.from({ length: N }, (_, i) => {
    const a = turn + (i / N) * Math.PI * 2, k = r * (0.86 + rand() * 0.22)
    return [cx + Math.cos(a) * k, cy + Math.sin(a) * k]
  })
  const p = i => pts[(i + N) % N]
  let d = `M${f(p(0)[0])} ${f(p(0)[1])}`
  for (let i = 0; i < N; i++) {
    const [a, b, c, e] = [p(i - 1), p(i), p(i + 1), p(i + 2)]
    d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`
  }
  return d + 'Z'
}

// Patches sit on the left, top and bottom of the ginger field; the right side stays clear for the title.
const rim = (cx, cy, dist, from, to, rand) => {
  const a = (from + rand() * (to - from)) * Math.PI / 180
  return [cx + Math.cos(a) * dist, cy + Math.sin(a) * dist]
}

export function coat(seed) {
  const rand = rng(seed)
  const gx = 46 + rand() * 8, gy = 46 + rand() * 8, gr = 62 + rand() * 8
  const [px, py] = rim(gx, gy, gr * 0.78, 110, 290, rand)
  const [sx, sy] = rim(gx, gy, gr * 0.9, 200, 340, rand)
  return { ginger: blob(gx, gy, gr, rand), patch: blob(px, py, 24 + rand() * 8, rand), spot: blob(sx, sy, 12 + rand() * 5, rand) }
}
