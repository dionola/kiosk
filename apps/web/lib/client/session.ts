import { isValidSessionId } from '@kiosk/core'

const KEY = 'kiosk_session_id'

/** An opaque random id per kiosk customer session, kept in localStorage. */
export function getSessionId(): string {
  const existing = window.localStorage.getItem(KEY)
  if (isValidSessionId(existing)) return existing
  return resetSessionId()
}

/** Called after an order is placed so the next customer starts fresh. */
export function resetSessionId(): string {
  const next = crypto.randomUUID()
  window.localStorage.setItem(KEY, next)
  return next
}
