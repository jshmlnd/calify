// Browser-only behaviour for the web player. No DOM at import time, so node can test it.
import { normalizeCode } from './together/codes.js'
export const isWeb = (w = globalThis.window) => !w?.calify && !w?.Capacitor?.isNativePlatform?.()

// Keys left to the browser: new window, reload, zoom.
export const browserKeeps = key => ['n', 'r', '=', '+', '-', '0'].includes(key)

// Listen together hosting captures the <audio> output; Firefox and Safari lack this.
export const canHost = (proto = globalThis.HTMLMediaElement?.prototype) => typeof proto?.captureStream === 'function'

// ?join=CALI-0000 is remembered (it has to survive the Google sign-in redirect) and dropped from the address.
const JOIN = 'calify.join'
export function stashJoin(search, storage) {
  const q = new URLSearchParams(search)
  if (!q.has('join')) return search
  const code = normalizeCode(q.get('join'))
  if (code) try { storage.setItem(JOIN, code) } catch {}
  q.delete('join')
  return q.size ? `?${q}` : ''
}
export function takeJoin(storage) {
  try { const code = storage.getItem(JOIN); storage.removeItem(JOIN); return code } catch { return null }
}
