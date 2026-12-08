import { useMemo } from 'react'
import { coat } from '../coat'

// The song's calico coat, drawn behind its art. Changes shape only when the song changes.
// CSS animates the `d` property, not the attribute, so the style carries the shape; the attribute is the fallback.
export function Coat({ seed }) {
  const c = useMemo(() => coat(seed), [seed])
  return (
    <svg className="coat" viewBox="0 0 100 100" aria-hidden="true" overflow="visible">
      {['ginger', 'patch', 'spot'].map(k => <path key={k} className={k === 'ginger' ? 'coat-ginger' : 'coat-patch'} d={c[k]} style={{ d: `path("${c[k]}")` }} />)}
    </svg>
  )
}
