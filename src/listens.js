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
    // Send user_id explicitly: if the session changed mid-upload, RLS refuses (42501) instead of saving to the wrong account.
    const rows = mine.map(({ uid, ...r }) => ({ ...r, user_id: uid }))
    let { error } = await supabase.from('plays').insert(rows)
    const expired = pendingPlays.filter(r => !mine.includes(r) && !rest.includes(r))   // too old to upload
    let dropped = error ? [...expired] : [...expired, ...mine]
    if (error?.code === '23505' || /^2[23]/.test(error?.code ?? '')) {   // a bad row or duplicate somewhere: go one by one
      error = null
      dropped = [...expired]
      for (let i = 0; i < rows.length; i++) {
        const { error: e } = await supabase.from('plays').insert(rows[i])
        // 23505 = already saved; other 22xxx/23xxx = the database will never accept it. Both leave the queue.
        if (!e || /^2[23]/.test(e.code ?? '')) dropped.push(mine[i])
        else { error = e; break }
      }
    }
    // Queue becomes everything not saved or dropped, plus any plays added while uploading.
    if (dropped.length) useStore.setState(s => ({ pendingPlays: s.pendingPlays.filter(r => !dropped.includes(r)) }))
  } catch {} finally { busy = false }
}
