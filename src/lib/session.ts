/*
 * The sign-in ended while someone was working (2026-12-01, backlog A17 / L18). Was: a live screen that got a 401 reloaded
 * the page at once (open forms, drafts, filters lost). Now any 401 (except the start-up "who am I" check) raises ONE
 * signal; SessionExpiredBanner shows "sign in again" and the page stays as it is.
 */
const EVENT = 'postfg:signed-out'
let raised = false

/** A call came back 401: tell the banner (once, until signedInAgain). */
export const notifySignedOut = (): void => {
  if (raised) return
  raised = true
  window.dispatchEvent(new Event(EVENT))
}

/** The banner listens; returns the unsubscribe. */
export const onSignedOut = (cb: () => void): (() => void) => {
  window.addEventListener(EVENT, cb)
  return () => window.removeEventListener(EVENT, cb)
}

/** The person signed in again: the next 401 may raise the banner again. */
export const signedInAgain = (): void => {
  raised = false
}

/** For tests. */
export const signedOutRaised = (): boolean => raised
