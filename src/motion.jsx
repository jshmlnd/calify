// Animate UI style primitives: motion's spring transitions in one place, so every layer moves alike.
import { MotionConfig, AnimatePresence, motion } from 'motion/react'

export { AnimatePresence, motion }
export const spring = { type: 'spring', stiffness: 420, damping: 34, mass: .8 }
export const soft = { type: 'spring', stiffness: 260, damping: 28 }
export const fade = { duration: .15, ease: [.16, 1, .3, 1] }

// Honours the system's reduced-motion setting for everything inside.
export const Motion = ({ children }) => <MotionConfig reducedMotion="user">{children}</MotionConfig>

// A layer that slides/fades in and out. `from` is the offset it travels from.
export function Layer({ from = { y: 12 }, transition = spring, ...p }) {
  return <motion.div initial={{ opacity: 0, ...from }} animate={{ opacity: 1, x: 0, y: 0 }} exit={{ opacity: 0, ...from }} transition={transition} {...p} />
}
