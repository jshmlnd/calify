// Every song wears its own calico coat: three soft fields laid over the whole player.
// `wide` (desktop full screen) draws in a 160×100 box and `tall` (phone) in 100×216; the CSS places the
// art, title and controls on the same grid (LAYOUT, in those units). Every coat has the same path
// commands, so CSS can morph `d` from one song's coat to the next.

export const BOX = { wide: [160, 100], tall: [100, 216] }
export const LAYOUT = {
  wide: { art: [12, 14, 56, 58], title: [84, 16, 156, 66], controls: [96, 80, 156, 97], brand: [4, 4, 14, 7], nav: [120, 3, 157, 8] },
  tall: { art: [14, 22, 86, 94], title: [5, 98, 95, 130], controls: [4, 137, 96, 184], listeners: [4, 190, 96, 210], brand: [79, 4, 95, 9] },
  // page headers: the ginger field's 100×100 box is twice the cover's size, with the cover at [40, 30, 90, 80]
  band: { art: [40, 30, 90, 80] },
}

const N = 8 // rim points per field

function rng(seed) {
  let h = 2166136261
  for (const c of String(seed ?? '')) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296 }
}

const f = n => n.toFixed(1)
const pow = (v, e) => Math.sign(v) * Math.abs(v) ** e

// A soft closed field through N wobbly points on a superellipse (n = 2 an ellipse, higher = squarer),
// smoothed into cubic Béziers (Catmull-Rom).
function field(rand, cx, cy, rx, ry, n, [k0, k1]) {
  const pts = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2, k = k0 + rand() * (k1 - k0)
    return [cx + rx * k * pow(Math.cos(a), 2 / n), cy + ry * k * pow(Math.sin(a), 2 / n)]
  })
  const p = i => pts[(i + N) % N]
  let d = `M${f(p(0)[0])} ${f(p(0)[1])}`
  for (let i = 0; i < N; i++) {
    const [a, b, c, e] = [p(i - 1), p(i), p(i + 1), p(i + 2)]
    d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`
  }
  return d + 'Z'
}

const j = (rand, a, b) => a + rand() * (b - a)

export function coat(seed, format = 'wide') {
  const r = rng(seed)
  if (format === 'band') return {
    ginger: field(r, j(r, 38, 42), j(r, 36, 38), 44, 39, 2, [0.92, 1.04]),  // up and left of the art, never past its right or bottom edge
    spot: field(r, 50, 50, 40, 38, 2, [0.9, 1.06]),                         // its own box, placed in a header corner by CSS
  }
  return format === 'tall' ? {
    ginger: field(r, j(r, 32, 38), j(r, 48, 52), 54, 40, 2, [0.9, 1.06]),   // behind the art, off the left edge
    patch: field(r, 50, j(r, 182, 184), 90, 50, 4, [0.97, 1.03]),            // holds transport and listeners, off sides and bottom
    spot: field(r, j(r, 96, 98), j(r, 2, 4), 24, 16, 3, [0.9, 1.06]),     // the top-right corner, holding the site's wordmark
  } : {
    ginger: field(r, j(r, 26, 31), j(r, 30, 36), 46, 46, 2, [0.9, 1.06]),   // behind the art, off the top-left
    patch: field(r, j(r, 126, 130), j(r, 100, 102), 50, 28, 4, [0.93, 1.05]), // holds the controls, off the bottom-right
    spot: field(r, j(r, 100, 108), -3, 10, 9, 2, [0.9, 1.06]),               // off the top edge, clear of the site's nav
  }
}
