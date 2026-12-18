import { supabase } from './supabase'
import { useStore } from './store'
import { newListen, listenStep, playRow, pendingFor, capPending } from './stats'

let track = null, state = newListen()

export function startListen(t) { track = t; state = newListen() }

export function tickListen(t, duration) {
  if (!track) return
  state = listenStep(state, t, duration)
  const { user, privateSession } = useStore.getState()
  if (!state.fired || !supabase || !user || privateSession) return
  useStore.setState(s => ({ pendingPlays: capPending([...s.pendingPlays, playRow(track, state.secs, Date.now(), user.id)]) }))
  flushPlays()
}

let busy = false
export async function flushPlays() {
  const { user, pendingPlays } = useStore.getState()
  if (busy || !supabase || !user || navigator.onLine === false) return
  const { mine, rest } = pendingFor(pendingPlays, user.id, Date.now())
  if (!mine.length) return
  busy = true
  try {
    const rows = mine.map(({ uid, ...r }) => r)   // user_id comes from the database default
    let { error } = await supabase.from('plays').insert(rows)
    if (error?.code === '23505') {   // a duplicate somewhere: go one by one, a duplicate means already saved
      error = null
      for (const r of rows) {
        const res = await supabase.from('plays').insert(r)
        if (res.error && res.error.code !== '23505') { error = res.error; break }
      }
    }
    // Queue becomes `rest` plus any plays added while uploading.
    if (!error) useStore.setState(s => ({ pendingPlays: s.pendingPlays.filter(r => rest.includes(r) || !pendingPlays.includes(r)) }))
  } catch {} finally { busy = false }
}
