import { useEffect, useRef } from 'react'
import { lookupPincode, type PincodeInfo } from '../api/bulkOrders'
import { BULK_PIN_RE } from '../constants/bulkOrders'

/*
 * Pincode fill (2026-12-08, user): a full pincode fills the address's state from our pincode list (the server saves the
 * list's state anyway: Uniware refused typed ones). City: a CHANGED pincode replaces it with the new pincode's city
 * (user: "state changing but not the city"); the pincode an address opened with only fills an empty city (a saved
 * city stays). Unknown pincode = nothing filled, the person types them. Answers kept for the page's life.
 */
const known = new Map<string, PincodeInfo | null>()

export function usePincodeFill(pincode: string, onFound: (p: PincodeInfo, changed: boolean) => void) {
  const cb = useRef(onFound)
  useEffect(() => { cb.current = onFound })
  // the pincode the address opened with (null once the person changes it)
  const opened = useRef<string | null>(pincode.trim())
  useEffect(() => {
    const pin = pincode.trim()
    if (opened.current !== null && pin !== opened.current) opened.current = null
    const changed = opened.current === null
    if (!BULK_PIN_RE.test(pin)) return
    let live = true
    const hit = known.get(pin)
    if (hit !== undefined) {
      if (hit) cb.current(hit, changed)
      return
    }
    lookupPincode(pin).then((p) => { known.set(pin, p); if (live && p) cb.current(p, changed) }).catch(() => undefined)
    return () => { live = false }
  }, [pincode])
}

/** The address with the pincode's state; its city = the pincode's when the pincode changed or none was typed. */
export const withPincode = <A extends { city: string; state: string }>(a: A, p: PincodeInfo, changed = false): A => {
  const city = changed || !a.city.trim() ? p.city : a.city
  return a.state === p.state && a.city === city ? a : { ...a, state: p.state, city }
}
