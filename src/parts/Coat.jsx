import { useMemo } from 'react'
import { coat, BOX } from '../coat'

// The song's calico coat, laid over the whole player (stretched to the screen; the fields are soft, so that reads fine). Changes shape only when the song changes.
// CSS animates the `d` property, not the attribute, so the style carries the shape; the attribute is the fallback.
// One field of a page header's coat in its own 100×100 box; CSS pins the box to the cover or a corner.
export function Field({ seed, k, className }) {
  const d = useMemo(() => coat(seed, 'band')[k], [seed, k])
  return <svg className={`coat-field ${className}`} viewBox="0 0 100 100" aria-hidden="true"><path className={k === 'ginger' ? 'coat-ginger' : 'coat-patch'} d={d} /></svg>
}

export function Coat({ seed, format = 'wide' }) {
  const c = useMemo(() => coat(seed, format), [seed, format])
  return (
    <svg className="coat" viewBox={`0 0 ${BOX[format].join(' ')}`} preserveAspectRatio="none" aria-hidden="true">
      {['ginger', 'patch', 'spot'].map(k => <path key={k} className={k === 'ginger' ? 'coat-ginger' : 'coat-patch'} d={c[k]} style={{ d: `path("${c[k]}")` }} />)}
    </svg>
  )
}

const hash = seed => [...seed].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7)

// A list's own cover: two fields from its coat on the patch colour, mirrored by seed so neighbours differ.
export function CoatArt({ seed, className = '', style, children }) {
  const c = useMemo(() => coat(seed, 'band'), [seed])
  const n = hash(seed)
  const flip = `translate(${n & 1 ? 100 : 0} ${n & 2 ? 100 : 0}) scale(${n & 1 ? -1 : 1} ${n & 2 ? -1 : 1})`
  return (
    <div className={`coat-art ${className}`} style={style} aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
        <g transform={flip}>
          <path className="coat-ginger" d={c.ginger} transform="translate(-14 -12)" />
          <path className="coat-spot" d={c.spot} transform="translate(46 48) scale(.66)" />
        </g>
      </svg>
      {children}
    </div>
  )
}

// The same coat on a wide tile: whole fields hung off the corners, so only the tile's edge ever crops them.
export function TileCoat({ seed }) {
  return (
    <span className={`tile-coat${hash(seed) & 1 ? ' alt' : ''}`}>
      <Field seed={seed} k="ginger" className="tile-ginger" />
      <Field seed={seed} k="spot" className="tile-spot" />
    </span>
  )
}
