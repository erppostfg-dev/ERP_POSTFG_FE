import type { OpwPartialLines } from '../api/poWorking'
import { OPW_PARTIAL } from '../constants/poWorking'

/*
 * Partial POs board, SKU view (2026-12-29, PM design P1b / P1d). PURE: groups the short lines of the POs on screen by SKU
 * and by transfer route. The cause of an SKU = what covers most of its short units, the same rule as the PO's own
 * 'What's blocking' (backend opw-outcome.ts blockerOf); a tie = the cause that is quickest to solve.
 */

export interface PartialPo { uid: number; blocker: string }
export interface SkuPo { uid: number; required: number; now: number; loss: number }
export interface SkuWarehouse { warehouse: string; now: number; required: number; spare: number }
export interface SkuGroupRow {
  sku: string; name: string; cause: string; short: number; value: number; pos: SkuPo[]; warehouses: SkuWarehouse[]
  next: { day: string; qty: number } | null; from: string[]
}
export interface TransferRoute { from: string; to: string; sku: string; name: string; units: number; pos: number; saves: number }

const sum = (xs: { qty: number }[]) => xs.reduce((a, x) => a + x.qty, 0)

const linesOf = (data: OpwPartialLines, pos: PartialPo[]) => {
  const wanted = new Set(pos.filter((p) => !OPW_PARTIAL.PO_ONLY.includes(p.blocker)).map((p) => p.uid))
  return data.lines.filter((l) => wanted.has(l.uid))
}

/** One row per short SKU of these POs, most value at risk first. */
export function skuRows(data: OpwPartialLines, pos: PartialPo[]): SkuGroupRow[] {
  const bySku = new Map<string, OpwPartialLines['lines']>()
  for (const l of linesOf(data, pos)) bySku.set(l.sku, [...(bySku.get(l.sku) ?? []), l])
  return [...bySku].map(([sku, lines]) => {
    const warehouses = new Map<string, SkuWarehouse & { rest: number }>()
    const from = new Set<string>()
    const perPo = new Map<number, SkuPo>()
    let short = 0, value = 0, coming = 0, moved = 0
    for (const l of lines) {
      const gap = l.remaining - l.now
      const t = sum(l.transfers)
      const w = warehouses.get(l.warehouse) ?? { warehouse: l.warehouse, now: 0, required: 0, spare: 0, rest: 0 }
      w.now += l.now; w.required += l.remaining; w.rest += Math.max(0, gap - l.coming - t)
      warehouses.set(l.warehouse, w)
      const p = perPo.get(l.uid) ?? { uid: l.uid, required: 0, now: 0, loss: 0 }
      p.required += l.remaining; p.now += l.now; p.loss += gap * l.unitPrice
      perPo.set(l.uid, p)
      short += gap; value += gap * l.unitPrice; coming += l.coming; moved += t
      for (const x of l.transfers) from.add(x.from)
    }
    // what is still on its way for the units nothing covers in time = 'too late'
    const inward = data.inward.filter((x) => x.sku === sku && x.left > 0 && warehouses.has(x.warehouse))
    let later = 0, rest = 0
    for (const w of warehouses.values()) {
      rest += w.rest
      later += Math.min(w.rest, inward.filter((x) => x.warehouse === w.warehouse).reduce((a, x) => a + x.left, 0))
    }
    const causes: [string, number][] = [['other_warehouse', moved], ['inward_in_time', coming], ['inward_late', later], ['no_inward', rest - later]]
    const days = inward.map((x) => x.day).sort()
    for (const x of data.spare) {
      if (x.sku !== sku) continue
      const w = warehouses.get(x.warehouse) ?? { warehouse: x.warehouse, now: 0, required: 0, spare: 0, rest: 0 }
      w.spare = x.qty; warehouses.set(x.warehouse, w)
    }
    return {
      sku, name: data.names[sku] ?? '', cause: causes.reduce((a, b) => (b[1] > a[1] ? b : a))[0], short, value,
      pos: [...perPo.values()].sort((a, b) => b.loss - a.loss),
      warehouses: [...warehouses.values()].map(({ rest: _rest, ...w }) => w).sort((a, b) => b.required - a.required || b.spare - a.spare),
      next: days.length ? { day: days[0], qty: inward.reduce((a, x) => a + x.left, 0) } : null, from: [...from].sort(),
    }
  }).sort((a, b) => b.value - a.value || a.sku.localeCompare(b.sku))
}

/** The transfers the plan suggests for these POs, one per route x SKU, most value saved first. */
export function transferRoutes(data: OpwPartialLines, uids: Set<number>): TransferRoute[] {
  const routes = new Map<string, TransferRoute & { uids: Set<number> }>()
  for (const l of data.lines) {
    if (!uids.has(l.uid)) continue
    for (const t of l.transfers) {
      const k = `${t.from}|${l.warehouse}|${l.sku}`
      const r = routes.get(k) ?? { from: t.from, to: l.warehouse, sku: l.sku, name: data.names[l.sku] ?? '', units: 0, pos: 0, saves: 0, uids: new Set<number>() }
      r.units += t.qty; r.saves += t.qty * l.unitPrice; r.uids.add(l.uid)
      routes.set(k, r)
    }
  }
  return [...routes.values()].map(({ uids: u, ...r }) => ({ ...r, pos: u.size })).sort((a, b) => b.saves - a.saves || a.sku.localeCompare(b.sku))
}
