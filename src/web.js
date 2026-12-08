// Browser-only behaviour for the web player. No DOM at import time, so node can test it.
export const isWeb = (w = globalThis.window) => !w?.calify && !w?.Capacitor?.isNativePlatform?.()

// Keys left to the browser: new window, reload, zoom.
export const browserKeeps = key => ['n', 'r', '=', '+', '-', '0'].includes(key)

// Listen together hosting captures the <audio> output; Firefox and Safari lack this.
export const canHost = (proto = globalThis.HTMLMediaElement?.prototype) => typeof proto?.captureStream === 'function'
