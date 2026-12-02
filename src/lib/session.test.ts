import { afterEach, describe, expect, it, vi } from 'vitest'
import { notifySignedOut, onSignedOut, signedInAgain, signedOutRaised } from './session'

/* The sign-out signal (2026-12-01, A17 / L18): one banner per sign-out, never a page reload. */
describe('signed out while working', () => {
  const target = new EventTarget()
  vi.stubGlobal('window', { addEventListener: target.addEventListener.bind(target), removeEventListener: target.removeEventListener.bind(target), dispatchEvent: target.dispatchEvent.bind(target) })
  afterEach(() => signedInAgain())

  it('many 401s raise the banner once; after signing in again the next 401 raises it again', () => {
    const seen = vi.fn()
    const stop = onSignedOut(seen)
    notifySignedOut()
    notifySignedOut()
    notifySignedOut()
    expect(seen).toHaveBeenCalledTimes(1)
    expect(signedOutRaised()).toBe(true)
    signedInAgain()
    notifySignedOut()
    expect(seen).toHaveBeenCalledTimes(2)
    stop()
    signedInAgain()
    notifySignedOut()
    expect(seen).toHaveBeenCalledTimes(2)
  })
})
