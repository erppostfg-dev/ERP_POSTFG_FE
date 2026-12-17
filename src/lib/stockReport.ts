import type { DashDayB2b, DashDayB2c } from '../api/intransit'
import { DASH_STOCK } from '../constants/intransit'
import { SR_CHECK_SHEETS, SR_OUT_PREFIX, SR_STOCK_ORDER, type SrSkuMetric, type SrState } from '../constants/stockReport'
import { bucketOf, skuGroup, type StockBucket } from './planningAnalytics'
import type { DashKind, DashSkuRow } from './sheet35'

/*
 * Planning Analytics > Stock report's sums (2026-12-17, plan planning-analytics-plan-v2 P2). Pure, so they are tested
 * (__tests__/stock-report.test.ts). Rows are dashRollup's SKU rows with their state; the totals rule is the mail's:
 * only 'counted' rows are in on hand / in transit / unallocated / total / GMV / COGS. Rows of the other states (when the
 * person turns them on) go to their own "out" figures and stacked parts, never added to the counted ones.
 * In transit = PA_STAGES (B2C Intransit; B2B Working, Working Hold, RTS, Dispatched, Manual Check), via bucketOf.
 */

const NONE = '(none)'
const sum = <T>(rows: readonly T[], f: (r: T) => number) => rows.reduce((t, r) => t + (f(r) || 0), 0)

/** A row's mail row (B2C WH row / B2B QC channel), '(none)' when it has none. */
export const groupOf = (r: DashSkuRow, kind: DashKind): string => skuGroup(r, kind) || NONE

export interface SrFilter {
  group: string
  location: string
  states: readonly SrState[]
  /** null = every stock type. */
  stocks: readonly string[] | null
  q: string
}
export const SR_DEFAULT_FILTER: SrFilter = { group: '', location: '', states: ['counted'], stocks: null, q: '' }

/** The rows that pass the filter; `skip` leaves one part out (for the chips' own counts). */
export function filterRows(rows: readonly DashSkuRow[], kind: DashKind, f: SrFilter, skip?: 'states' | 'stocks'): DashSkuRow[] {
  const q = f.q.trim().toLowerCase()
  const states = new Set<string>(f.states)
  const stocks = f.stocks ? new Set(f.stocks) : null
  return rows.filter((r) =>
    (skip === 'states' || states.has(r.state))
    && (skip === 'stocks' || !stocks || stocks.has(r.stock))
    && (!f.group || groupOf(r, kind) === f.group)
    && (!f.location || r.location === f.location)
    && (!q || r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)))
}

const rank = (s: string) => { const i = (SR_STOCK_ORDER as readonly string[]).indexOf(s); return i < 0 ? SR_STOCK_ORDER.length : i }
/** Stock types in the report's order (SR_STOCK_ORDER), unknown ones after by name. */
export const stockSort = (list: Iterable<string>): string[] => [...new Set(list)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))

/** The filters' choices: groups, the group's locations, and the stock types. */
export function optionsOf(rows: readonly DashSkuRow[], kind: DashKind, group: string): { groups: string[]; locations: string[]; stocks: string[] } {
  const groups = new Set<string>()
  const locations = new Set<string>()
  for (const r of rows) {
    const g = groupOf(r, kind)
    groups.add(g)
    if (!group || g === group) locations.add(r.location)
  }
  const byName = (s: Set<string>) => [...s].sort((a, b) => a.localeCompare(b))
  return { groups: byName(groups), locations: byName(locations), stocks: stockSort(rows.map((r) => r.stock)) }
}

export interface StateTotal { units: number; gmv: number; cogs: number; lines: number }
const z = (): StateTotal => ({ units: 0, gmv: 0, cogs: 0, lines: 0 })
/** Each state's units, GMV, COGS and lines (each on its own, never summed). */
export function stateTotals(rows: readonly DashSkuRow[]): Record<SrState, StateTotal> {
  const out = { counted: z(), 'not-in-wh': z(), 'not-considered': z(), unsynced: z() } as Record<SrState, StateTotal>
  for (const r of rows) {
    const t = out[r.state]
    t.units += r.units; t.gmv += r.gmv; t.cogs += r.cogs; t.lines++
  }
  return out
}
/** A counted row's part on this page (on hand / in transit / unallocated); null for a row not in the totals. */
export const partOfRow = (r: DashSkuRow): StockBucket | null => (r.state !== 'counted' || r.stock === DASH_STOCK.UNSYNCED ? null : bucketOf(r.stock))

/** The stacked-bar part of a row: its stock type when counted, else SR_OUT_PREFIX + its state (shown apart). */
const stackPartOf = (r: DashSkuRow): string => (r.state === 'counted' ? r.stock : `${SR_OUT_PREFIX}${r.state}`)
export const isOutPart = (p: string) => p.startsWith(SR_OUT_PREFIX)

export interface Stack { key: string; parts: { key: string; value: number }[]; counted: number; out: number }
/**
 * Rows stacked by `key`, one part per stock type (counted) and per state (not counted); `counted` = the sum of the
 * counted parts, `out` of the others. The biggest counted first (then out, then key); `top` keeps the first n.
 */
export function stackBy(rows: readonly DashSkuRow[], key: (r: DashSkuRow) => string, value: (r: DashSkuRow) => number, top?: number): Stack[] {
  const by = new Map<string, Map<string, number>>()
  for (const r of rows) {
    const k = key(r) || NONE
    let m = by.get(k)
    if (!m) { m = new Map(); by.set(k, m) }
    const p = stackPartOf(r)
    m.set(p, (m.get(p) ?? 0) + value(r))
  }
  const out: Stack[] = [...by].map(([k, m]) => {
    const keys = [...stockSort([...m.keys()].filter((p) => !isOutPart(p))), ...[...m.keys()].filter(isOutPart).sort()]
    const parts = keys.map((p) => ({ key: p, value: m.get(p) ?? 0 }))
    return { key: k, parts, counted: sum(parts.filter((p) => !isOutPart(p.key)), (p) => p.value), out: sum(parts.filter((p) => isOutPart(p.key)), (p) => p.value) }
  })
  out.sort((a, b) => b.counted - a.counted || b.out - a.out || a.key.localeCompare(b.key))
  return top === undefined ? out : out.slice(0, top)
}

/** SKU bars: the rows a metric looks at and the value of each (GMV in ₹, the rest in units). */
export function skuBars(rows: readonly DashSkuRow[], metric: SrSkuMetric, top: number): Stack[] {
  const bucket = (r: DashSkuRow) => (r.stock === DASH_STOCK.UNSYNCED ? null : bucketOf(r.stock))
  const pick = metric === 'intransit' ? rows.filter((r) => bucket(r) === 'intransit')
    : metric === 'unallocated' ? rows.filter((r) => bucket(r) === 'unallocated') : rows
  return stackBy(pick, (r) => r.sku, (r) => (metric === 'gmv' ? r.gmv : r.units), top)
}

export interface SrAgg {
  key: string
  name: string
  brand: string
  /** The mail rows the key's rows are in. */
  groups: string[]
  skus: number
  places: number
  soh: number
  intransit: number
  unallocated: number
  /** Counted units (= soh + intransit + unallocated), GMV, COGS. */
  units: number
  gmv: number
  cogs: number
  /** Units of rows not in the totals (states turned on), never in `units`. */
  out: number
  notInMaster: boolean
}

/** Rows summed by `key`: counted figures by part, the rest in `out`. The most counted units first. */
export function aggBy(rows: readonly DashSkuRow[], kind: DashKind, key: (r: DashSkuRow) => string): SrAgg[] {
  const by = new Map<string, SrAgg & { s: Set<string>; l: Set<string>; g: Set<string> }>()
  for (const r of rows) {
    const k = key(r) || NONE
    let e = by.get(k)
    if (!e) {
      e = { key: k, name: r.name, brand: r.brand, groups: [], skus: 0, places: 0, soh: 0, intransit: 0, unallocated: 0, units: 0, gmv: 0, cogs: 0, out: 0, notInMaster: false, s: new Set(), l: new Set(), g: new Set() }
      by.set(k, e)
    }
    if (!e.name) e.name = r.name
    if (r.notInMaster) e.notInMaster = true
    e.s.add(r.sku); e.l.add(r.location); e.g.add(groupOf(r, kind))
    const part = partOfRow(r)
    if (part === null) { e.out += r.units; continue }
    e[part] += r.units
    e.units += r.units; e.gmv += r.gmv; e.cogs += r.cogs
  }
  return [...by.values()]
    .map(({ s, l, g, ...e }) => ({ ...e, skus: s.size, places: l.size, groups: [...g].sort() }))
    .sort((a, b) => b.units - a.units || b.out - a.out || a.key.localeCompare(b.key))
}

/** The sum of a list of aggregates (for a table's total row). */
export function aggTotal(list: readonly SrAgg[]): Pick<SrAgg, 'soh' | 'intransit' | 'unallocated' | 'units' | 'gmv' | 'cogs' | 'out'> {
  return {
    soh: sum(list, (a) => a.soh), intransit: sum(list, (a) => a.intransit), unallocated: sum(list, (a) => a.unallocated),
    units: sum(list, (a) => a.units), gmv: sum(list, (a) => a.gmv), cogs: sum(list, (a) => a.cogs), out: sum(list, (a) => a.out),
  }
}

export interface CheckCard { sheet: string; what: string; rows: number | null; canOpen: boolean }
/**
 * One card per gap sheet: its row count from the build's sheetRows (null = the build did not count it); B2C sheets
 * always open, B2B only the ones the build saved beside its workbook (`saved`: sheet names of day.b2b.files).
 */
export function checkCards(kind: DashKind, sheetRows: Record<string, number> | null | undefined, saved: readonly string[]): CheckCard[] {
  const have = new Set(saved)
  return SR_CHECK_SHEETS.map(({ sheet, what }) => {
    const rows = sheetRows && sheet in sheetRows ? sheetRows[sheet] : null
    return { sheet, what, rows, canOpen: (rows ?? 0) > 0 && (kind === 'b2c' || have.has(sheet)) }
  })
}

/** Inputs that were not the day's own copy (B2C: an earlier copy or a failed fetch; B2B: earlier / missing). */
export function notFresh(kind: 'b2c', d: Pick<DashDayB2c, 'inputsEarlier' | 'fetchedErrors'>): number
export function notFresh(kind: 'b2b', d: Pick<DashDayB2b, 'inputsUsed'>): number
export function notFresh(kind: DashKind, d: { inputsEarlier?: unknown[] | null; fetchedErrors?: unknown[] | null; inputsUsed?: DashDayB2b['inputsUsed'] | null }): number {
  if (kind === 'b2c') return (d.inputsEarlier?.length ?? 0) + (d.fetchedErrors?.length ?? 0)
  return (d.inputsUsed ?? []).filter((u) => u.from === 'earlier' || u.from === 'missing').length
}
