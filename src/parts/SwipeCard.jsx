import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { animate, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { useStore } from '../store'
import { Icon } from '../icons'
import { next, peek, prev } from '../player'
import { swipeDir } from '../swipe'
import { motion, soft } from '../motion'

// Songs as a stack of cards: drag left for the next one, right for the previous. The card follows the finger, tilts and
// takes a tint; the neighbour waits underneath. Let go past the threshold and it flies off, short of it and it springs back.
// children(track, top) draws a card; track is null while autoplay has yet to pick the next song.
export function SwipeCard({ tilt = 6, children }) {
  const current = useStore(s => s.current), motionOn = useStore(s => s.motion)
  const still = useReducedMotion() || !motionOn
  const [n, setN] = useState(0), [dir, setDir] = useState(null)
  const box = useRef(null), dragged = useRef(false)
  const x = useMotionValue(0)
  const rotate = useTransform(x, [-200, 200], still ? [0, 0] : [tilt, -tilt])
  const scale = useTransform(x, [-200, 0, 200], still ? [1, 1, 1] : [1, .92, 1])
  const tint = useTransform(x, v => Math.min(1, Math.abs(v) / 90))
  const fade = useTransform(x, v => Math.max(0, Math.min(1, (1.25 - Math.abs(v) / (box.current?.offsetWidth || 1)) / .4)))

  const release = (e, { offset }) => {
    const to = swipeDir(offset.x, offset.y), go = to === 'next' ? next : prev
    const stuck = to && peek(to) === undefined
    if (stuck) go()   // a Listen together guest gets the "only the host" toast
    if (!to || stuck) {
      if (still) { x.jump(0); return setDir(null) }
      return animate(x, 0, { ...soft, onComplete: () => setDir(null) })
    }
    const el = box.current
    const skip = () => {
      el.style.pointerEvents = ''
      // One commit: the waiting card becomes the top one in the same frame the song changes, so nothing flickers.
      flushSync(() => { x.jump(0); go(); setN(n + 1); setDir(null) })
    }
    if (still) return skip()   // not a zero-length animation: that writes its end position after the reset
    el.style.pointerEvents = 'none'   // a grab mid-flight would stop the animation and lose the skip
    animate(x, Math.sign(offset.x) * el.offsetWidth * 1.25, { duration: .18, ease: 'easeOut', onComplete: skip })
  }

  const card = (key, track, top) => (
    <motion.div key={key} className={`swipe-card ${top ? '' : 'under'}`} inert={!top}
      style={top ? { x, rotate, scale: 1, opacity: fade } : { x: 0, rotate: 0, scale, opacity: 1 }}
      drag={top && 'x'} dragMomentum={false} onDragStart={() => { dragged.current = true }}
      onDrag={() => setDir(x.get() < 0 ? 'next' : 'prev')} onDragEnd={release}>
      {children(track, top)}
      {top && dir && <motion.span className={`swipe-tint ${dir}`} style={{ opacity: tint }} aria-hidden="true"><Icon name={dir} size={24} /></motion.span>}
    </motion.div>
  )
  const under = dir ? peek(dir) : undefined
  return (
    // The click a mouse drag leaves behind is swallowed.
    <div ref={box} className="swipe" onPointerDownCapture={() => { dragged.current = false }}
      onClickCapture={e => { if (dragged.current) { dragged.current = false; e.stopPropagation() } }}>
      {under !== undefined && card(n + 1, under, false)}
      {card(n, current, true)}
    </div>
  )
}
