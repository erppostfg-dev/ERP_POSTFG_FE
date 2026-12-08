import { useEffect, useRef } from 'react'
import { lookupPincode, type PincodeInfo } from '../api/bulkOrders'
import { BULK_PIN_RE } from '../constants/bulkOrders'

/*
 * Pincode fill (2026-12-08, user): a full pincode fills the address's state (and its city when empty) from our pincode
 * list; the server saves the list's state anyway (Uniware refused typed ones). Unknown pincode = nothing filled, the
 * person types them. Answers kept for the page's life (one call per pincode).
 */
const known = new Map<string, PincodeInfo | null>()

export function usePincodeFill(pincode: string, onFound: (p: PincodeInfo) => void) {
  const cb = useRef(onFound)
  useEffect(() => { cb.current = onFound })
  useEffect(() => {
    const pin = pincode.trim()
    if (!BULK_PIN_RE.test(pin)) return
    let live = true
    const hit = known.get(pin)
    if (hit !== undefined) {
      if (hit) cb.current(hit)
      return
    }
    lookupPincode(pin).then((p) => { known.set(pin, p); if (live && p) cb.current(p) }).catch(() => undefined)
    return () => { live = false }
  }, [pincode])
}

/** The address with the pincode's state, and its city when none was typed. */
export const withPincode = <A extends { city: string; state: string }>(a: A, p: PincodeInfo): A =>
  (a.state === p.state && a.city.trim() ? a : { ...a, state: p.state, city: a.city.trim() ? a.city : p.city })
