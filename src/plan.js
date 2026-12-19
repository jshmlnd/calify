// Calify plans. Pro is a `subscriptions` row whose pro_until is still in the future, so a missed cancel webhook expires on its own.
export const FREE_ROOM = 2   // Listen together room size, host included
export const PRO_ROOM = 5
export const PRICE = '₱99 ($1.55) a month'   // display only: the amount charged is set on the Polar product

export const isPro = (sub, now = Date.now()) => Date.parse(sub?.pro_until) > now   // NaN (missing or bad date) is false
export const roomCap = (sub, now = Date.now()) => (isPro(sub, now) ? PRO_ROOM : FREE_ROOM)

// Text for a failed billing-link call: reason from its JSON body, status of the HTTP answer (the gateway answers 401 without a reason).
export function billingText(reason, status) {
  if (reason === 'pro') return 'You already have Calify Pro.'
  if (reason === 'billing') return "Billing isn't available right now. Try again soon."
  if (reason === 'auth' || status === 401) return 'Sign in again to manage billing.'
  return "Couldn't reach billing. Check your connection."
}
