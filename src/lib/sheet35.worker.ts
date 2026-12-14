import { dashRollup, inventoryFromSheet35, parseBrands, type DashKind } from './sheet35'
import { errorText } from './friendlyError'

/*
 * Works out Inventory Calculation's rows off the page's thread (Sheet35(2) is tens of MB).
 * kind 'dash' (In-transit Dashboard, 2026-12-13): the dashboard's figures of the sheet instead (dashRollup), brands as
 * the brands CSV's text. A message without kind is Inventory Calculation's, as before.
 */

type Msg = { id: number; text: string; kind?: undefined } | { id: number; text: string; kind: 'dash'; scope: DashKind; brands?: string }

self.onmessage = (e: MessageEvent<Msg>) => {
  try {
    const m = e.data
    if (m.kind === 'dash') {
      self.postMessage({ id: m.id, dash: dashRollup(m.text, m.scope, m.brands === undefined ? undefined : parseBrands(m.brands)) })
      return
    }
    const out = inventoryFromSheet35(m.text)
    self.postMessage({ id: m.id, ...out })
  } catch (err) {
    self.postMessage({ id: e.data.id, error: errorText(err) })
  }
}
