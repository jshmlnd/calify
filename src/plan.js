// Calify plans. Pro is a `subscriptions` row whose pro_until is still in the future, so a missed cancel webhook expires on its own.
export const FREE_ROOM = 2   // Listen together room size, host included
export const PRO_ROOM = 5

export const isPro = (sub, now = Date.now()) => Date.parse(sub?.pro_until) > now   // NaN (missing or bad date) is false
export const roomCap = (sub, now = Date.now()) => (isPro(sub, now) ? PRO_ROOM : FREE_ROOM)
