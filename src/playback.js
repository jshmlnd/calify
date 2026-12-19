// Pure playback rules (no DOM), so node can test them.
export const EQ_BANDS = [60, 230, 910, 3600, 14000]

// Autoplay: the queue ran out, so append the library songs not in it yet (all of them if none are left), shuffled.
export function extendQueue(ctxTracks, order, library, rnd = Math.random) {
  if (!library.length) return null
  const fresh = library.filter(t => !ctxTracks.some(c => c.id === t.id))
  const add = [...(fresh.length ? fresh : library)]
  for (let i = add.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [add[i], add[j]] = [add[j], add[i]] }
  return { ctxTracks: [...ctxTracks, ...add], order: [...order, ...add.map((_, i) => ctxTracks.length + i)] }
}

// What next() will play: null when autoplay picks at random, undefined with nothing queued. Mirrors next() in player.js.
export function upcoming({ upNext, ctxTracks, order, pos, repeat, autoplay, local }) {
  if (upNext.length) return upNext[0]
  if (pos + 1 < order.length) return ctxTracks[order[pos + 1]]
  if (order.length && repeat === 'off' && autoplay && local.length) return null
  return ctxTracks[order[0]]
}

export const fadeDue = (t, d, seconds) => seconds > 0 && d > seconds * 2 && d - t <= seconds

// The equalizer's field: a smooth shape whose top edge runs through the band gains (-12..12 dB),
// in a 100-wide column per band and 100 tall. Control points are clamped so it never overshoots the plot.
export function eqPath(gains) {
  const p = gains.map((g, i) => [100 * i + 50, 50 - (g / 12) * 50])
  const clamp = y => Math.round(Math.min(100, Math.max(0, y)) * 10) / 10
  let d = `M0 ${clamp(p[0][1])}L50 ${clamp(p[0][1])}`
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c
    d += `C${b[0] + (c[0] - a[0]) / 6} ${clamp(b[1] + (c[1] - a[1]) / 6)} ${c[0] - (e[0] - b[0]) / 6} ${clamp(c[1] - (e[1] - b[1]) / 6)} ${c[0]} ${clamp(c[1])}`
  }
  return `${d}L${gains.length * 100} ${clamp(p.at(-1)[1])}V100H0Z`
}
