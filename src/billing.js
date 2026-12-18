// Calify Pro in the app: load the user's subscription and open checkout or the billing portal in a browser.
import { Capacitor } from '@capacitor/core'
import { Browser } from '@capacitor/browser'
import { supabase } from './supabase'
import { useStore } from './store'
import { checkoutUrl } from './plan'

export const CHECKOUT = import.meta.env.VITE_CHECKOUT_URL

export async function refreshPlan() {
  const user = useStore.getState().user
  if (!supabase || !user) return useStore.setState({ planSub: undefined })
  const { data, error } = await supabase.from('subscriptions').select('pro_until, portal_url').maybeSingle()
  if (!error) useStore.setState({ planSub: data ?? null })   // offline: keep what we have
}

// Electron's window-open handler sends _blank links to the system browser.
const open = url => Capacitor.isNativePlatform() ? Browser.open({ url }) : window.open(url, '_blank', 'noopener')
export const openCheckout = () => {
  const user = useStore.getState().user
  if (CHECKOUT && user) open(checkoutUrl(CHECKOUT, user.id))
}
export const openPortal = () => { const u = useStore.getState().planSub?.portal_url; if (u) open(u) }
