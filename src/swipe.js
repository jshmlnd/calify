// Direction of a finished drag: left is next song, right is previous. Short or mostly vertical drags (scrolls) are not swipes.
export function swipeDir(dx, dy, min = 50) {
  if (!(Math.abs(dx) >= min) || Math.abs(dx) < Math.abs(dy) * 1.5) return null
  return dx < 0 ? 'next' : 'prev'
}
