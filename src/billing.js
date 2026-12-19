// Calify Pro in the app: load the user's subscription and open checkout or the billing portal in a browser.
import { Capacitor } from '@capacitor/core'
import { Browser } from '@capacitor/browser'
import { supabase } from './supabase'
import { useStore } from './store'

export const CHECKOUT = !!import.meta.env.VITE_BILLING   // the Pro section is hidden until billing is switched on

export async function refreshPlan() {
  const user = useStore.getState().user
  if (!supabase || !user) return useStore.setState({ planSub: undefined })
  const { data, error } = await supabase.from('subscriptions').select('pro_until').maybeSingle()
  if (!error) useStore.setState({ planSub: data ?? null })   // offline: keep what we have
}

const TEXT = {
  pro: 'You already have Calify Pro.',
  billing: "Billing isn't available right now. Try again soon.",
  net: "Couldn't reach billing. Check your connection.",
}

// billing-link makes the Polar link for the signed-in user; the link is short-lived, so it is fetched on click.
async function billingUrl(action) {
  const { data, error } = await supabase.functions.invoke('billing-link', { body: { action } })
  if (!error && typeof data?.url === 'string') return data.url
  const reason = error ? (await error.context?.json?.().catch(() => null))?.reason ?? 'net' : 'billing'
  throw new Error(TEXT[reason] ?? TEXT.billing)
}

// Electron's window-open handler sends _blank links to the system browser.
const open = url => Capacitor.isNativePlatform() ? Browser.open({ url }) : window.open(url, '_blank', 'noopener')
let busy = false   // a double-click must not open two checkouts (two subscriptions would double-charge)
async function go(action) {
  if (busy || !supabase || !useStore.getState().user) return
  busy = true
  try { open(await billingUrl(action)) } catch (e) { useStore.getState().toastMsg(e.message) } finally { busy = false }
}
export const openCheckout = () => go('checkout')
export const openPortal = () => go('portal')
