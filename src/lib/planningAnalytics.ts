import type { DashDayB2b, DashDayB2c, DashTrend, DashTrendB2b, DashTrendB2c, DashTrendDay, QcChannelRow, QcInputUsed, WhSummaryRow } from '../api/intransit'
import { B2C_PO_TOTAL, B2C_SUMMARY_COLS, DASH_STOCK, DASH_WH_ROWS, DASH_QC_CHANNELS, QC_FLOW, QC_PORTAL_NAME, QC_TOTAL_INTRANSIT, type DashMetric, type QcFlowType } from '../constants/intransit'
import { PA_B2C_STATUS, PA_COMPARE, PA_COMPARE_DAYS, PA_PO_CREATED, PA_STAGES, PA_UNALLOCATED, type PaCompare, type PaStage } from '../constants/planningAnalytics'
import { whRowOf, type DashKind, type DashRollup, type DashSkuRow } from './sheet35'

/*
 * Planning Analytics' sums (2026-12-16, plan planning-analytics-plan-v2 P1). Pure, so they are tested
 * (__tests__/planning-analytics.test.ts). The totals rule is the daily mail's (user decision B):
 *   B2C  headline = Σ the build's stored WH table (= POST_FG dashboard b2cPoint); Unsynced apart.
 *   B2B  headline = Σ the build's stored channel table (= POST_FG dashboard b2bPoint).
 * Sheet35(2) rows count only when dashRollup marks them 'counted'; the rest are shown as their own tiles, never added.
 */

export interface Totals { units: number; gmv: number; cogs: number }
const sum = <T>(rows: readonly T[], f: (r: T) => number) => rows.reduce((t, r) => t + (f(r) || 0), 0)
const totalsOf = (rows: readonly { units: number; gmv: number; cogs: number }[]): Totals =>
  ({ units: sum(rows, (r) => r.units), gmv: sum(rows, (r) => r.gmv), cogs: sum(rows, (r) => r.cogs) })

/** A channel row's units per flow Stock Type (the same as api/intransit qcFlowUnits; builds of 2026-12-10 mapped). */
const flowOf = (r: QcChannelRow): Record<QcFlowType, number> => {
  const st = r.statusUnits ?? {}
  if (r.layout === 2) return Object.fromEntries(QC_FLOW.map((s) => [s, st[s] ?? 0])) as Record<QcFlowType, number>
  return {
    'Unallocated (Uniware)': r.openPoUnits ?? 0, Working: st.Working ?? 0, 'Working Hold': st['Working Hold'] ?? 0, RTS: st.RTS ?? 0,
    Dispatched: st.Intransit ?? 0, 'Manual Check': st['Manual Check'] ?? 0,
  }
}
const flowIntransit = (f: Record<QcFlowType, number>) => QC_TOTAL_INTRANSIT.reduce((t, s) => t + f[s], 0)

/** Total in-transit of a stored channel row (copy of POST_FG dashboard/service.ts channelIntransit). */
export const channelIntransit = (r: QcChannelRow): number => {
  if (r.layout === 2) return r.totalIntransitUnits ?? flowIntransit(flowOf(r))
  if (r.statusUnits && Object.keys(r.statusUnits).length) return flowIntransit(flowOf(r))
  return r.intransitUnits ?? 0
}

/** B2C day totals: Σ the stored WH table (= the mail's Total); unsynced = Σ the unsynced WH table (null = none stored). */
export function b2cTotals(d: Pick<DashDayB2c, 'whSummary' | 'whSummaryUnsynced'>): Totals & { unsynced: Totals | null } {
  return { ...totalsOf(d.whSummary ?? []), unsynced: d.whSummaryUnsynced ? totalsOf(d.whSummaryUnsynced) : null }
}

export interface B2bTotals extends Totals {
  soh: number
  /** The mail's Total in-transit (Working + RTS + Dispatched). */
  totalIntransit: number
  /** This page's in transit (PA_STAGES: every PO stage; = Σ intransitUnits, every layout). */
  intransit: number
  unpriced: number
  manualCheckPos: number
  /** Units per flow Stock Type; null unless every row is of the flow layout (= POST_FG b2bPoint, so compares match). */
  flow: Record<QcFlowType, number> | null
}

const isLayout2 = (ch: readonly QcChannelRow[]) => ch.length > 0 && ch.every((r) => r.layout === 2)

/** B2B day totals from the stored channel table (= POST_FG b2bPoint, plus unpriced units and Manual Check POs). */
export function b2bTotals(d: Pick<DashDayB2b, 'channels'>): B2bTotals {
  const ch = d.channels ?? []
  return {
    ...totalsOf(ch),
    soh: sum(ch, (r) => r.sohUnits),
    totalIntransit: sum(ch, channelIntransit),
    intransit: sum(ch, (r) => r.intransitUnits),
    unpriced: sum(ch, (r) => r.unpricedUnits),
    manualCheckPos: sum(ch, (r) => r.manualCheckPos ?? 0),
    flow: isLayout2(ch) ? (Object.fromEntries(QC_FLOW.map((s) => [s, sum(ch, (r) => flowOf(r)[s])])) as Record<QcFlowType, number>) : null,
  }
}

/**
 * A B2B trend point's in transit as this page counts it (PA_STAGES): Σ the five stages when the build kept them, else
 * units − stock on hand (older builds: units = SOH + in transit; builds of 2026-12-10 also hold their Unallocated).
 */
export const pointInTransit = (p: Pick<DashTrendB2b, 'flow' | 'units' | 'soh'>): number =>
  p.flow ? sum(PA_STAGES, (s) => p.flow?.[s] ?? 0) : p.units - p.soh

export type StockBucket = 'soh' | 'intransit' | 'unallocated'
/** Where a counted stock type sits on this page: on hand, in transit (B2C Intransit; B2B every stage), B2B Unallocated. */
export const bucketOf = (stock: string): StockBucket => (stock === DASH_STOCK.SOH ? 'soh' : stock === PA_UNALLOCATED ? 'unallocated' : 'intransit')

export type Split = Record<StockBucket, number>
/** Rows (cube or SKU rows) summed by key into on hand / in transit / unallocated, in a measure. */
export function splitOf<T extends { stock: string } & Totals>(rows: readonly T[], key: (r: T) => string, metric: DashMetric): Map<string, Split> {
  const out = new Map<string, Split>()
  for (const r of rows) {
    const k = key(r) || BLANK
    let e = out.get(k)
    if (!e) { e = { soh: 0, intransit: 0, unallocated: 0 }; out.set(k, e) }
    e[bucketOf(r.stock)] += r[metric]
  }
  return out
}
/** A roll's counted on hand / in transit / unallocated. */
export const rollSplit = (roll: DashRollup, metric: DashMetric): Split => splitOf(roll.cube, () => 'all', metric).get('all') ?? { soh: 0, intransit: 0, unallocated: 0 }

export interface StageSplit { stages: Record<PaStage, number>; total: number }
/**
 * B2C in transit by stage from the Summary_Dashboard (shipment units, before the combo split); poCreated and the
 * mail's TOTAL INTRANSIT row apart. null when the build kept no summary.
 */
export function b2cStages(summary: readonly Record<string, string | number>[] | null | undefined): (StageSplit & { poCreated: number; mailTotal: number | null }) | null {
  if (!summary?.length) return null
  const row = (s: string) => summary.find((r) => String(r[B2C_SUMMARY_COLS.STATUS]).trim() === s)
  const unitsOf = (s: string) => Number(row(s)?.[B2C_SUMMARY_COLS.UNITS]) || 0
  const stages = Object.fromEntries(PA_STAGES.map((s) => [s, unitsOf(PA_B2C_STATUS[s])])) as Record<PaStage, number>
  return { stages, total: sum(PA_STAGES, (s) => stages[s]), poCreated: unitsOf(PA_PO_CREATED), mailTotal: row(B2C_PO_TOTAL) ? unitsOf(B2C_PO_TOTAL) : null }
}

/** B2B in transit by stage from the channel table; Unallocated apart. null unless every row kept its stages. */
export function b2bStages(channels: readonly QcChannelRow[] | null | undefined): (StageSplit & { unallocated: number }) | null {
  const ch = channels ?? []
  if (!ch.length || !ch.every((r) => r.statusUnits && Object.keys(r.statusUnits).length > 0)) return null
  const stages = Object.fromEntries(PA_STAGES.map((s) => [s, sum(ch, (r) => flowOf(r)[s])])) as Record<PaStage, number>
  return { stages, total: sum(PA_STAGES, (s) => stages[s]), unallocated: sum(ch, (r) => flowOf(r)[PA_UNALLOCATED]) }
}

/** Per B2B channel: on hand, in transit (this page's), its share of the two, and the stuck stages (when kept). */
export interface ChannelBalance { key: string; soh: number; intransit: number; itShare: number | null; workingHold: number | null; manualCheck: number | null; manualPos: number }
export function channelBalance(channels: readonly QcChannelRow[] | null | undefined): ChannelBalance[] {
  return (channels ?? []).map((r) => {
    const staged = !!r.statusUnits && Object.keys(r.statusUnits).length > 0
    const f = flowOf(r)
    const whole = r.sohUnits + r.intransitUnits
    return {
      key: r.channel, soh: r.sohUnits, intransit: r.intransitUnits, itShare: whole ? r.intransitUnits / whole : null,
      workingHold: staged ? f['Working Hold'] : null, manualCheck: staged ? f['Manual Check'] : null, manualPos: r.manualCheckPos ?? 0,
    }
  })
}

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

type PointOf<K extends DashKind> = K extends 'b2c' ? DashTrendB2c : DashTrendB2b
export interface ComparePoint<K extends DashKind> { day: string; point: PointOf<K> }

/**
 * The trend point `day` is compared with: prev = the newest earlier day with a build of that kind; 7d / 30d = the newest
 * build on or before day - N. null when there is none in the trend's window.
 */
export function compareOf<K extends DashKind>(trend: DashTrend | undefined, kind: K, day: string, mode: PaCompare): ComparePoint<K> | null {
  const days = trend?.days ?? []
  const limit = mode === PA_COMPARE.PREV ? null : addDays(day, -PA_COMPARE_DAYS[mode])
  if (limit !== null && trend && limit < trend.from) return null
  for (let i = days.length - 1; i >= 0; i--) {
    const d = days[i]
    const p = d[kind] as PointOf<K> | null
    if (!p) continue
    if (limit === null ? d.day < day : d.day <= limit) return { day: d.day, point: p }
  }
  return null
}

/** The mail row a SKU row counts in: B2C its WH row, B2B its QC channel ('' = none). */
export const skuGroup = (r: Pick<DashSkuRow, 'channelType' | 'location'>, kind: DashKind): string =>
  kind === 'b2c' ? whRowOf(r.channelType, r.location) ?? '' : (DASH_QC_CHANNELS as readonly string[]).includes(r.channelType) ? r.channelType : ''

export type PaDim = 'group' | 'brand' | 'entity' | 'channel' | 'stock'
const BLANK = '(blank)'
const keyOfSku = (r: DashSkuRow, dim: PaDim, kind: DashKind) => (dim === 'group' ? skuGroup(r, kind) : r[dim]) || BLANK

/** The counted SKU rows of a roll, optionally of one dimension's value (BLANK = empty). */
export function rowsWhere(roll: DashRollup, where?: { dim: PaDim; key: string }): DashSkuRow[] {
  return roll.skus.filter((r) => r.state === 'counted' && (!where || keyOfSku(r, where.dim, roll.kind) === where.key))
}

export interface SkuTotal extends Totals { sku: string; name: string; brand: string; places: number }
/** Rows summed by SKU, the most units first. */
export function bySku(rows: readonly DashSkuRow[]): SkuTotal[] {
  const by = new Map<string, SkuTotal & { at: Set<string> }>()
  for (const r of rows) {
    let e = by.get(r.sku)
    if (!e) { e = { sku: r.sku, name: r.name, brand: r.brand, places: 0, units: 0, gmv: 0, cogs: 0, at: new Set() }; by.set(r.sku, e) }
    e.units += r.units; e.gmv += r.gmv; e.cogs += r.cogs
    e.at.add(r.location)
    if (!e.name) e.name = r.name
  }
  return [...by.values()].map(({ at, ...e }) => ({ ...e, places: at.size })).sort((a, b) => b.units - a.units || a.sku.localeCompare(b.sku))
}

export interface KeyTotal extends Totals { key: string; skus: number }
const byKey = (rows: readonly DashSkuRow[], key: (r: DashSkuRow) => string): KeyTotal[] => {
  const by = new Map<string, KeyTotal & { s: Set<string> }>()
  for (const r of rows) {
    const k = key(r) || BLANK
    let e = by.get(k)
    if (!e) { e = { key: k, units: 0, gmv: 0, cogs: 0, skus: 0, s: new Set() }; by.set(k, e) }
    e.units += r.units; e.gmv += r.gmv; e.cogs += r.cogs
    e.s.add(r.sku)
  }
  return [...by.values()].map(({ s, ...e }) => ({ ...e, skus: s.size })).sort((a, b) => b.units - a.units || a.key.localeCompare(b.key))
}
/** Rows summed by location / by stock type / by mail row. */
export const byLocation = (rows: readonly DashSkuRow[]) => byKey(rows, (r) => r.location)
export const byStock = (rows: readonly DashSkuRow[]) => byKey(rows, (r) => r.stock)
export const byGroup = (rows: readonly DashSkuRow[], kind: DashKind) => byKey(rows, (r) => skuGroup(r, kind))

/**
 * The counted cube summed by a dimension, each value rounded (as the build rounds each WH / channel row, so the group
 * view = roll.groups). group: every mail row in the report's order; others: the biggest `metric` first.
 */
export function cubeBy(roll: DashRollup, dim: PaDim, metric: DashMetric): (Totals & { key: string })[] {
  const order: readonly string[] = dim === 'group' ? (roll.kind === 'b2c' ? DASH_WH_ROWS : DASH_QC_CHANNELS) : []
  const by = new Map<string, Totals>(order.map((k) => [k, { units: 0, gmv: 0, cogs: 0 }]))
  for (const c of roll.cube) {
    const k = c[dim] || BLANK
    const e = by.get(k) ?? { units: 0, gmv: 0, cogs: 0 }
    e.units += c.units; e.gmv += c.gmv; e.cogs += c.cogs
    by.set(k, e)
  }
  const out = [...by].map(([key, t]) => ({ key, units: Math.round(t.units), gmv: Math.round(t.gmv), cogs: Math.round(t.cogs) }))
  return dim === 'group' ? out : out.sort((a, b) => b[metric] - a[metric] || a.key.localeCompare(b.key))
}

export interface ShareSlice { key: string; label: string; value: number; other?: boolean }
/** The biggest `n` items, the rest as one "Other (k)" slice (left out when it is 0). */
export function topSlices(items: readonly { key: string; label?: string; value: number }[], n: number): ShareSlice[] {
  const sorted = [...items].filter((i) => i.value > 0).sort((a, b) => b.value - a.value)
  const top = sorted.slice(0, n).map((i) => ({ key: i.key, label: i.label ?? i.key, value: i.value }))
  const rest = sorted.slice(n)
  const other = sum(rest, (i) => i.value)
  return other > 0 ? [...top, { key: '__other', label: `Other (${rest.length})`, value: other, other: true }] : top
}

export interface Move { key: string; now: number; before: number; change: number; pct: number | null }
/** What grew and what fell between two lists (a key missing on one side counts as 0), the biggest `n` each way. */
export function movers(now: readonly { key: string; value: number }[], before: readonly { key: string; value: number }[], n: number): { risers: Move[]; fallers: Move[] } {
  const a = new Map(now.map((x) => [x.key, x.value]))
  const b = new Map(before.map((x) => [x.key, x.value]))
  const all: Move[] = [...new Set([...a.keys(), ...b.keys()])].map((key) => {
    const x = a.get(key) ?? 0
    const y = b.get(key) ?? 0
    return { key, now: x, before: y, change: x - y, pct: y ? ((x - y) / Math.abs(y)) * 100 : null }
  })
  return {
    risers: all.filter((m) => m.change > 0).sort((p, q) => q.change - p.change).slice(0, n),
    fallers: all.filter((m) => m.change < 0).sort((p, q) => p.change - q.change).slice(0, n),
  }
}

/**
 * Issue sheets with more rows now than before, the biggest growth first; [] when there is nothing to compare with.
 * `sheets`: only these (the day's sheetRows hold every sheet; the trend's issues only the issue sheets).
 */
export function issueGrowth(now: Record<string, number> | null | undefined, before: Record<string, number> | null | undefined, sheets?: readonly string[]): Move[] {
  return issueMoves(now, before, sheets).filter((m) => m.change > 0).sort((p, q) => q.change - p.change || p.key.localeCompare(q.key))
}
/** Issue sheets with fewer rows now than before (a sheet gone from `now` counts as 0), the biggest drop first. */
export function issueShrank(now: Record<string, number> | null | undefined, before: Record<string, number> | null | undefined, sheets?: readonly string[]): Move[] {
  return issueMoves(now, before, sheets).filter((m) => m.change < 0).sort((p, q) => p.change - q.change || p.key.localeCompare(q.key))
}
function issueMoves(now: Record<string, number> | null | undefined, before: Record<string, number> | null | undefined, sheets?: readonly string[]): Move[] {
  if (!now || !before) return []
  return [...new Set([...Object.keys(now), ...Object.keys(before)])]
    .filter((key) => !sheets || sheets.includes(key))
    .map((key) => { const x = now[key] ?? 0; const y = before[key] ?? 0; return { key, now: x, before: y, change: x - y, pct: y ? ((x - y) / y) * 100 : null } })
}

export type TileKey = 'unsynced' | 'not-in-wh' | 'not-in-qc' | 'not-considered' | 'unpriced'
/** A "left out of the totals" tile: units (null = needs Sheet35(2), not read yet) and GMV when known. */
export interface Tile { key: TileKey; units: number | null; gmv: number | null }

/**
 * What the day's totals leave out, never added to them: B2C unsynced (stored, else from Sheet35(2)), rows with no WH
 * row, Consider? = No, counted units with no price; B2B rows not of a QC channel, Consider? = No, unpriced units (stored).
 */
export function notCountedTiles(kind: 'b2c', day: Pick<DashDayB2c, 'whSummaryUnsynced'>, roll?: DashRollup): Tile[]
export function notCountedTiles(kind: 'b2b', day: Pick<DashDayB2b, 'channels'>, roll?: DashRollup): Tile[]
export function notCountedTiles(kind: DashKind, day: { whSummaryUnsynced?: WhSummaryRow[] | null; channels?: QcChannelRow[] }, roll?: DashRollup): Tile[] {
  const r = roll?.kind === kind ? roll : undefined
  const fromRoll = (k: TileKey, units: number | undefined, gmv: number | null = null): Tile => ({ key: k, units: r ? Math.round(units ?? 0) : null, gmv: r ? gmv : null })
  if (kind === 'b2c') {
    const stored = day.whSummaryUnsynced ? totalsOf(day.whSummaryUnsynced) : null
    return [
      stored ? { key: 'unsynced', units: stored.units, gmv: stored.gmv } : fromRoll('unsynced', r?.unsynced.units, r?.unsynced.gmv ?? null),
      fromRoll('not-in-wh', r?.notCounted.units, r ? Math.round(r.notCounted.gmv) : null),
      fromRoll('not-considered', r?.notConsideredUnits),
      fromRoll('unpriced', r?.unpricedUnits),
    ]
  }
  return [
    fromRoll('not-in-qc', r?.notCounted.units, r ? Math.round(r.notCounted.gmv) : null),
    fromRoll('not-considered', r?.notConsideredUnits),
    { key: 'unpriced', units: sum(day.channels ?? [], (c) => c.unpricedUnits), gmv: null },
  ]
}

// ---- Insights (browser only, from the data already on the page) ----------------------------------------------------

/** The last `n` values of the trend up to and including `day` (the shown build's day; undefined = every day). */
export function sparkUpTo(days: readonly DashTrendDay[], day: string | undefined, f: (d: DashTrendDay) => number | null | undefined, n: number): number[] {
  return days.filter((d) => !day || d.day <= day).map(f).filter((v): v is number => typeof v === 'number').slice(-n)
}

export interface Concentration { count: number; total: number; topN: number; topNShare: number; topPctCount: number; topPctShare: number }
/** How much of the total the biggest `topN` values hold, and the biggest `frac` of the values (at least one). null = nothing > 0. */
export function concentration(values: readonly number[], topN: number, frac: number): Concentration | null {
  const v = values.filter((x) => x > 0).sort((a, b) => b - a)
  const total = sum(v, (x) => x)
  if (!v.length || !total) return null
  const topPctCount = Math.max(1, Math.ceil(v.length * frac))
  const share = (k: number) => sum(v.slice(0, k), (x) => x) / total
  return { count: v.length, total, topN: Math.min(topN, v.length), topNShare: share(topN), topPctCount, topPctShare: share(topPctCount) }
}

export interface SeriesMove { key: string; first: number; last: number; change: number; pct: number | null; ups: number; downs: number; steps: number; values: number[] }
/**
 * Each row's move over the builds of the last `windowDays` days up to `day` (builds in time order): first vs last build
 * (a row missing in a build counts 0), on how many steps it rose / fell. Rows that did not change are left out; the
 * sharpest first (by |%|, a row that started at 0 first, then by |change|). [] with fewer than two builds.
 */
export function seriesMoves(points: readonly { day: string; rows: readonly { key: string; value: number }[] }[], day: string, windowDays: number): SeriesMove[] {
  const from = addDays(day, -windowDays)
  const w = points.filter((p) => p.day <= day && p.day >= from)
  if (w.length < 2) return []
  const keys = [...new Set(w.flatMap((p) => p.rows.map((r) => r.key)))]
  const moves = keys.map((key) => {
    const values = w.map((p) => p.rows.find((r) => r.key === key)?.value ?? 0)
    const first = values[0]
    const last = values[values.length - 1]
    let ups = 0
    let downs = 0
    for (let i = 1; i < values.length; i++) { if (values[i] > values[i - 1]) ups++; else if (values[i] < values[i - 1]) downs++ }
    return { key, first, last, change: last - first, pct: first ? ((last - first) / Math.abs(first)) * 100 : null, ups, downs, steps: values.length - 1, values }
  }).filter((m) => m.change !== 0)
  const rank = (m: SeriesMove) => (m.pct === null ? Number.POSITIVE_INFINITY : Math.abs(m.pct))
  return moves.sort((p, q) => rank(q) - rank(p) || Math.abs(q.change) - Math.abs(p.change) || p.key.localeCompare(q.key))
}

/** GMV per unit and margin (1 − COGS / GMV); null where the divisor is 0. */
export const perUnit = (t: Totals): { gmvPerUnit: number | null; margin: number | null } =>
  ({ gmvPerUnit: t.units ? t.gmv / t.units : null, margin: t.gmv ? 1 - t.cogs / t.gmv : null })

export type OddWhy = 'negative' | 'cogs-over-mrp' | 'far-above'
export interface OddLine { row: DashSkuRow; why: OddWhy; median: number | null }
/**
 * SKU lines that look wrong: negative units; COGS above MRP (cogs > gmv); units more than `times` x the median line of
 * the same SKU (SKUs with at least `minLines` lines). Biggest |units| first.
 */
export function oddLines(rows: readonly DashSkuRow[], times: number, minLines: number): OddLine[] {
  const bySkuLines = new Map<string, number[]>()
  for (const r of rows) if (r.units > 0) bySkuLines.set(r.sku, [...(bySkuLines.get(r.sku) ?? []), r.units])
  const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
  const med = new Map([...bySkuLines].filter(([, v]) => v.length >= minLines).map(([k, v]) => [k, median(v)]))
  const out: OddLine[] = []
  for (const r of rows) {
    const m = med.get(r.sku) ?? null
    if (r.units < 0) out.push({ row: r, why: 'negative', median: null })
    else if (r.units > 0 && r.gmv > 0 && r.cogs > r.gmv) out.push({ row: r, why: 'cogs-over-mrp', median: null })
    else if (m !== null && m > 0 && r.units > times * m) out.push({ row: r, why: 'far-above', median: m })
  }
  return out.sort((p, q) => Math.abs(q.row.units) - Math.abs(p.row.units) || p.row.sku.localeCompare(q.row.sku))
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
const SHARED_INPUTS = 'Shared'
export interface FreshRow {
  key: string
  inputs: { name: string; from: QcInputUsed['from']; age: number | null }[]
  /** The oldest copy's age in days (null = none dated); missing = inputs with no copy at all. */
  oldest: number | null
  missing: number
  portals: { report: string; status: string }[]
  warnings: number
}
/**
 * The B2B build's inputs per channel (a file is a channel's when its name starts with it, e.g. Zepto_SOH.csv; the rest
 * are Shared): each copy's age vs the report's day, how its portal reports ended, warnings naming the channel.
 */
export function freshnessByChannel(b2b: Pick<DashDayB2b, 'inputsUsed' | 'portals' | 'warnings'>, reportDay: string, channels: readonly string[]): FreshRow[] {
  const chOf = (name: string) => channels.find((c) => name.toLowerCase().startsWith(c.toLowerCase())) ?? SHARED_INPUTS
  const rows = new Map<string, FreshRow>([...channels, SHARED_INPUTS].map((k) => [k, { key: k, inputs: [], oldest: null, missing: 0, portals: [], warnings: 0 }]))
  for (const u of b2b.inputsUsed ?? []) {
    const r = rows.get(chOf(u.name))!
    const age = u.from === 'missing' || !u.day ? null : Math.max(0, daysBetween(u.day, reportDay))
    r.inputs.push({ name: u.name, from: u.from, age })
    if (u.from === 'missing') r.missing++
    if (age !== null) r.oldest = Math.max(r.oldest ?? 0, age)
  }
  for (const p of b2b.portals ?? []) {
    const name = QC_PORTAL_NAME[p.portal.toLowerCase()] ?? p.portal
    rows.get(channels.find((c) => c.toLowerCase() === name.toLowerCase()) ?? SHARED_INPUTS)!.portals.push({ report: p.report, status: String(p.status) })
  }
  for (const w of b2b.warnings ?? []) for (const c of channels) if (w.toLowerCase().includes(c.toLowerCase())) rows.get(c)!.warnings++
  return [...rows.values()].filter((r) => r.inputs.length || r.portals.length || r.warnings)
}

/** Days from `from` to `to` (both in) with no build of `kind` in the trend, from the kind's first build on. */
export function missingBuilds(days: readonly DashTrendDay[], kind: DashKind, from: string, to: string): string[] {
  const has = new Set(days.filter((d) => d[kind]).map((d) => d.day))
  const first = days.find((d) => d[kind])?.day
  if (!first) return []
  const out: string[] = []
  for (let d = first > from ? first : from; d <= to; d = addDays(d, 1)) if (!has.has(d)) out.push(d)
  return out
}
