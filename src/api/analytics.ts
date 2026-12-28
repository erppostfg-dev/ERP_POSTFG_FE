import { api } from './client'
import { ANALYTICS_ENDPOINT, AnalyticsView, BULK_ENDPOINT, FACILITY_EXCEPTIONS_ENDPOINT, INSIGHTS_ENDPOINT, InsightsPart, NIGHT_ENDPOINT, PO_LIST_ENDPOINT } from '../constants/analytics'

/* Operations Analytics: POs received (backend routes/analytics.routes.ts, modules/analytics/po-received.ts). */

export interface Measures { pos: number; qty: number; poValue: number; gmv: number }
export interface Totals extends Measures { skus: number; channels: number }
export interface ChannelRow extends Measures { channel: string; skus: number; prev: Measures | null }
export interface SkuRow extends Measures { skuCode: string; skuName: string | null; brand: string | null; status: string; channels: number; prev: Measures | null }
export interface PoRow extends Measures { uid: number; poNumber: string | null; poDate: string | null; channel: string | null; poGroup: string; lines: number }
export interface DayRow extends Measures { day: string }

export interface PoReceived<R> {
  period: { from: string; to: string; days: number }
  /** The same days one month earlier. */
  previous: { from: string; to: string; totals: Totals } | null
  totals: Totals
  view: AnalyticsView
  rows: R[]
  truncated: boolean
  daily: DayRow[]
}

export interface PoReceivedFilters {
  from: string; to: string; poGroup: string[]; channel: string[]; brand: string[]; sku: string[]; status: string[]
}

export interface PoReceivedOptions { poGroups: string[]; channels: string[]; brands: string[]; statuses: string[] }

const query = (view: AnalyticsView, f: PoReceivedFilters) => {
  const p = new URLSearchParams({ view, from: f.from, to: f.to })
  for (const [k, list] of Object.entries({ poGroup: f.poGroup, channel: f.channel, brand: f.brand, sku: f.sku, status: f.status })) {
    for (const v of list) p.append(k, v)
  }
  return p.toString()
}

export const getPoReceived = <R,>(view: AnalyticsView, f: PoReceivedFilters, signal?: AbortSignal) =>
  api<PoReceived<R>>(`${ANALYTICS_ENDPOINT}?${query(view, f)}`, { signal })

export const getPoReceivedOptions = (signal?: AbortSignal) => api<PoReceivedOptions>(`${ANALYTICS_ENDPOINT}/options`, { signal })

// ---- PO lists + Bulk orders tabs (2026-12-15) ----------------------------------------------------------------------
export interface PoListRow {
  uid: number; poNumber: string | null; poDate: string | null; channel: string | null; poGroup: string; saleOrderCode: string | null
  how: string; createdAt: string | null; createdBy: string | null; downloadedAt: string | null; downloadedBy: string | null
  uploadedAt: string | null; uploadedBy: string | null; statusWarehouse: string | null; statusLogistics: string | null
  lines: number; qty: number; poValue: number; gmv: number
}
export interface PoListLine {
  uid: number; poNumber: string | null; poDate: string | null; channel: string | null; saleOrderCode: string | null
  skuCode: string | null; skuName: string | null; brand: string | null; qty: number; poValue: number; gmv: number; dispatchedQty: number
}
export interface HowCount { how: string; pos: number; qty: number; poValue: number; gmv: number }
export interface PoList { rows: PoListRow[]; truncated: boolean; lines: PoListLine[] | null; linesTruncated: boolean; byHow: HowCount[] }
export interface PoListFilters { from: string; to: string; poGroup: string[]; channel: string[]; how: string[]; lines?: boolean; summary?: boolean }

export interface BulkTypeRow { type: string; orders: number; byStatus: Record<string, number>; withSaleOrder: number; units: number; value: number; mrp: number }
export interface BulkOrderRow {
  id: number; poNumber: string; type: string; status: string; orderedBy: string; institution: string | null; brand: string | null
  city: string | null; createdAt: string | null; decidedAt: string | null; processedAt: string | null; dispatchedAt: string | null
  deliveredAt: string | null; lines: number; units: number; mrp: number; value: number; saleOrderCode: string | null; saleOrders: number
}
export interface BulkLine { orderId: number; poNumber: string; lineNo: number; pepCode: string; productName: string | null; mrp: number; requestedQty: number; qty: number; unitPrice: number; lineTotal: number }
export interface BulkSummary {
  totals: { orders: number; approved: number; closed: number; withSaleOrder: number; units: number; value: number }
  byType: BulkTypeRow[]; orders: BulkOrderRow[]; truncated: boolean; lines: BulkLine[] | null
}
export interface BulkFilters { from: string; to: string; type: string[]; id?: number; lines?: boolean }

const listQuery = (f: PoListFilters) => {
  const p = new URLSearchParams({ from: f.from, to: f.to })
  for (const g of f.poGroup) p.append('poGroup', g)
  for (const c of f.channel) p.append('channel', c)
  for (const h of f.how) p.append('how', h)
  if (f.lines) p.set('lines', '1')
  if (f.summary) p.set('summary', '1')
  return p.toString()
}
type Counted = { key: string; count: number; label?: string }
export type FacilityExceptionsData = {
  from: string; to: string; total: number; masterUpdated: number
  byWeek: Counted[]; byChannel: Counted[]; byLocation: Counted[]; byReason: Counted[]; byPerson: Counted[]; byMove: Counted[]; repeatLocations: Counted[]
}
export const getFacilityExceptions = (from: string, to: string, signal?: AbortSignal) =>
  api<FacilityExceptionsData>(`${FACILITY_EXCEPTIONS_ENDPOINT}?${new URLSearchParams({ from, to }).toString()}`, { signal })

export const getPoList = (f: PoListFilters, signal?: AbortSignal) =>
  api<PoList>(`${PO_LIST_ENDPOINT}?${listQuery(f)}`, { signal })

export const getBulkSummary = (f: BulkFilters, signal?: AbortSignal) => {
  const p = new URLSearchParams({ from: f.from, to: f.to })
  for (const t of f.type) p.append('type', t)
  if (f.id) p.set('id', String(f.id))
  if (f.lines) p.set('lines', '1')
  return api<BulkSummary>(`${BULK_ENDPOINT}?${p.toString()}`, { signal })
}

// ---- Insights (2026-12-15) ------------------------------------------------------------------------------------------
export interface Mover { name: string; label: string | null; now: number; before: number; change: number; pct: number | null }
export interface BigPo { uid: number; poNumber: string; channel: string; poDate: string | null; facility: string | null; poValue: number; qty: number }
export interface InsightsGrowth {
  monthly: (Measures & { month: string })[]
  channelMonths: { channel: string; month: string; poValue: number }[]
  brands: (Measures & { brand: string })[]
  channels: { risers: Mover[]; fallers: Mover[]; top: Mover[] }
  skus: { risers: Mover[]; fallers: Mover[]; top: Mover[] }
  warehouses: (Measures & { facility: string })[]
  bigPos: BigPo[]
}
export interface InsightsRisk {
  cancelled: { pos: number; poValue: number; share: number; byChannel: { channel: string; pos: number; poValue: number }[] }
  discontinued: { skus: number; poValue: number; qty: number; top: { sku: string; name: string | null; poValue: number; qty: number; channels: number }[] }
  price: { lines: number; pos: number; gap: number; byChannel: { channel: string; lines: number; gap: number }[]; top: { sku: string; name: string | null; gap: number; lines: number }[] }
}
export interface InsightsSpeed {
  speed: { pos: number; medianHours: number | null; fast: number; slow: number; byChannel: { channel: string; pos: number; medianHours: number; slow: number }[] }
  review: { uploads: number; reviewed: number; byReason: { reason: string; pos: number }[]; byChannel: { channel: string; uploads: number; reviewed: number }[] }
}
export type Insights = { period: { from: string; to: string }; previous: { from: string; to: string } } & Partial<InsightsGrowth & InsightsRisk & InsightsSpeed>
export interface InsightFilters { from: string; to: string; poGroup: string[]; channel: string[]; brand: string[] }

export const getInsights = (f: InsightFilters, part: InsightsPart, signal?: AbortSignal) => {
  const p = new URLSearchParams({ from: f.from, to: f.to, part })
  for (const g of f.poGroup) p.append('poGroup', g)
  for (const c of f.channel) p.append('channel', c)
  for (const b of f.brand) p.append('brand', b)
  return api<Insights>(`${INSIGHTS_ENDPOINT}?${p.toString()}`, { signal })
}

// ---- Night insights (2026-12-15): worked out once a night, read as stored ----------------------------------------------
export interface SkuRef { sku: string; name: string | null; value: number }
export interface PoRef { uid: number; poNumber: string; channel: string; value: number; days: number | null }
export interface Steps { poToRts: number | null; rtsToDispatch: number | null; dispatchToInvoice: number | null; poToDispatch: number | null; dispatchToDelivery: number | null; pos: number }
export interface NightInsights {
  asOf: string
  ranAt: string
  ms: number
  windows: { journeyFrom: string; teamFrom: string; rhythmFrom: string; recentFrom: string; beforeFrom: string; trendMonths: string[]; runRateMonths: string[]; month: string }
  groups: { group: string; pos: number; value: number; dispatched: number; cancelled: number; open: number; openValue: number; onTimePct: number | null }[]
  journey: { overall: Steps; byChannel: (Steps & { channel: string })[]; byWarehouse: (Steps & { facility: string })[] }
  deadlines: {
    checked: number; onTime: number; late: number; lateValue: number; onTimePct: number | null
    apptChecked: number; apptKept: number; pastExpiryOpen: number; pastExpiryValue: number
    byChannel: { channel: string; checked: number; onTimePct: number; lateValue: number; pastExpiryOpen: number; pastExpiryValue: number }[]
  }
  appointments: { pos: number; rescheduled: number; avgChanges: number; medianDaysPushed: number | null; byChannel: { channel: string; pos: number; rescheduled: number; medianDaysPushed: number | null }[] }
  open: {
    pos: number; value: number; buckets: { label: string; pos: number; value: number }[]
    byStage: { stage: string; pos: number; value: number; medianAge: number | null }[]
    grid: { stage: string; bucket: string; pos: number; value: number }[]
    oldest: (PoRef & { stage: string })[]
  }
  money: {
    invoicedPos: number; invoicedValue: number; orderedValue: number; shortValue: number; invoicedPct: number | null
    fill: { pos: number; orderedQty: number; dispatchedQty: number; pct: number | null }
    closed: { reason: string; pos: number; value: number }[]
    byChannel: { channel: string; orderedValue: number; invoicedValue: number; shortValue: number; poToInvoiceDays: number | null }[]
    poToInvoiceDays: number | null
    cancelled: { pos: number; value: number; share: number; byMonth: { month: string; pos: number; value: number }[]; byChannel: { channel: string; pos: number; value: number }[]; reasons: { reason: string; pos: number; value: number }[] }
  }
  team: {
    total: number; people: number; system: number; perDay: number
    byTeam: { team: string; label: string; people: number; system: number; perDay: number; topFields: { field: string; n: number }[] }[]
    byDay: { day: string; people: number; system: number }[]
    lateEntry: { field: string; label: string; n: number; medianLagDays: number | null; latePct: number }[]
  }
  gaps: { type: string; pos: number; value: number; byChannel: { channel: string; pos: number }[]; top: PoRef[] }[]
  rhythm: { channel: string; pos: number; value: number; avgPoValue: number; posPerWeek: number; orderDays: number; usualGapDays: number | null; lastPo: string; daysSince: number; quiet: boolean }[]
  weekdays: { day: number; pos: number; value: number }[]
  newLost: { channel: string; newCount: number; lostCount: number; newValue: number; lostValue: number; newSkus: SkuRef[]; lostSkus: SkuRef[] }[]
  whitespace: { topSkus: SkuRef[]; channels: { channel: string; missing: SkuRef[] }[] }
  concentration: { channel: string; value: number; topShare: number; skus: number; top: SkuRef[] }[]
  steady: { growers: { sku: string; name: string | null; months: number[] }[]; fallers: { sku: string; name: string | null; months: number[] }[] }
  runRate: { channel: string; usualMonth: number; soFar: number; projected: number; pct: number | null }[]
}
export interface NightAnswer { data: NightInsights | null; lastDate: string | null; error: string | null }
export const getNightInsights = (signal?: AbortSignal) =>
  api<NightAnswer>(NIGHT_ENDPOINT, { signal })
