import { useMemo } from 'react'
import { coat, BOX } from '../coat'

// The song's calico coat, laid over the whole player (stretched to the screen; the fields are soft, so that reads fine). Changes shape only when the song changes.
// CSS animates the `d` property, not the attribute, so the style carries the shape; the attribute is the fallback.
export function Coat({ seed, format = 'wide' }) {
  const c = useMemo(() => coat(seed, format), [seed, format])
  return (
    <svg className="coat" viewBox={`0 0 ${BOX[format].join(' ')}`} preserveAspectRatio="none" aria-hidden="true">
      {['ginger', 'patch', 'spot'].map(k => <path key={k} className={k === 'ginger' ? 'coat-ginger' : 'coat-patch'} d={c[k]} style={{ d: `path("${c[k]}")` }} />)}
    </svg>
  )
}
