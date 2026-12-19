// Calify Pro in the app: load the user's subscription and open checkout or the billing portal in a browser.
import { Capacitor } from '@capacitor/core'
import { Browser } from '@capacitor/browser'
import { supabase } from './supabase'
import { useStore } from './store'
import { billingText } from './plan'

export const CHECKOUT = import.meta.env.VITE_BILLING === 'on'   // the Pro section is hidden until billing is switched on

export async function refreshPlan() {
  const user = useStore.getState().user
  if (!supabase || !user) return useStore.setState({ planSub: undefined })
  const { data, error } = await supabase.from('subscriptions').select('pro_until').maybeSingle()
  if (!error) useStore.setState({ planSub: data ?? null })   // offline: keep what we have
}

// billing-link makes the Polar link for the signed-in user; the link is short-lived, so it is fetched on click.
async function billingUrl(action) {
  const { data, error } = await supabase.functions.invoke('billing-link', { body: { action } })
  if (!error && typeof data?.url === 'string') return data.url
  const reason = error ? (await error.context?.json?.().catch(() => null))?.reason : 'billing'
  throw new Error(billingText(reason, error?.context?.status))
}

// Electron's handler denies the window and always returns null, so only the plain browser build can tell a blocked popup.
function open(url) {
  if (Capacitor.isNativePlatform()) return Browser.open({ url })
  const w = window.open(url, '_blank')
  if (w) w.opener = null
  else if (!window.calify?.desktop) useStore.getState().toastMsg('Your browser blocked the checkout window. Allow popups and try again.')
}
let busy = false   // a double-click must not open two checkouts (two subscriptions would double-charge)
async function go(action) {
  if (busy || !supabase || !useStore.getState().user) return
  busy = true
  try { open(await billingUrl(action)) } catch (e) { useStore.getState().toastMsg(e.message) } finally { busy = false }
}
export const openCheckout = () => go('checkout')
export const openPortal = () => go('portal')
