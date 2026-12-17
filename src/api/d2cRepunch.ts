import { api } from './client'
import { REPUNCH_ENDPOINTS, type RepunchFilterKey, type RepunchGrain } from '../constants/d2cRepunch'

/* D2C Repunching read pages (backend routes/d2c-repunch.routes.ts, modules/d2c-repunch/analytics.ts). Rows are the
 * copied table's own columns (snake_case). */

export interface RepunchFilters { from: string; to: string; values: Partial<Record<RepunchFilterKey, string[]>> }

export interface RepunchMeta {
  span: { min: string | null; max: string | null; rows: number }
  copy: { lastRunAt: string | null; newestOrderDate: string | null; error: string | null }
  options: Record<RepunchFilterKey | 'state' | 'suffix', string[]>
}

export interface Outcome { n: number; delivered: number; rto: number }
export interface RepunchSummary {
  kpi: {
    repunches: number; orders: number; delivered: number; rto: number; moving: number; noAwb: number; withReason: number; withEmail: number
    resuffixed: number; inverted: number; fromPipeline: number; value: number; settled: number; deliveredRate: number | null; rtoRate: number | null
  }
  period: (Outcome & { bucket: string })[]
  periodReason: { bucket: string; reason: string; n: number }[]
  reason: (Outcome & { reason: string; moving: number; noAwb: number })[]
  courier: (Outcome & { courier: string; moving: number; days: number | null })[]
  statusByCourierRp: { courier: string; status: string; n: number }[]
  statusByCourierOrig: { courier: string; status: string; n: number }[]
  origin: { origin: string; n: number }[]
  statusRp: { status: string; n: number }[]
  statusOrig: { status: string; n: number }[]
  matrix: { orig: string; rp: string; n: number }[]
  requester: (Outcome & { requester: string })[]
  channel: (Outcome & { channel: string })[]
  suffix: (Outcome & { shape: string })[]
  ndr: { ndrReason: string; n: number }[]
  state: (Outcome & { state: string })[]
}

export type RepunchRow = Record<string, string | number | null> & { sale_order_code: string; display_order_code: string }
export interface RepunchPage { total: number; page: number; size: number; rows: RepunchRow[] }
export interface RepunchOrder {
  code: string
  repunches: RepunchRow[]
  shipments: Record<string, string | number | null>[]
  sheet: Record<string, string | null>[]
  attempts: Record<string, string | number | null>[]
}

const params = (f: RepunchFilters, extra: Record<string, string | number | boolean | undefined> = {}) => {
  const p = new URLSearchParams()
  if (f.from) p.set('from', f.from)
  if (f.to) p.set('to', f.to)
  for (const [k, list] of Object.entries(f.values)) for (const v of list ?? []) p.append(k, v)
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== '') p.set(k, String(v))
  return p.toString()
}

export const getRepunchMeta = (signal?: AbortSignal) => api<RepunchMeta>(REPUNCH_ENDPOINTS.META, { signal })
export const getRepunchSummary = (f: RepunchFilters, grain: RepunchGrain, signal?: AbortSignal) =>
  api<RepunchSummary>(`${REPUNCH_ENDPOINTS.SUMMARY}?${params(f, { grain })}`, { signal })
export const getRepunchExplorer = (f: RepunchFilters, o: { search?: string; page: number; size: number; sort: string; desc: boolean }, signal?: AbortSignal) =>
  api<RepunchPage>(`${REPUNCH_ENDPOINTS.EXPLORER}?${params(f, o)}`, { signal })
export const getRepunchOrder = (code: string, signal?: AbortSignal) => api<RepunchOrder>(REPUNCH_ENDPOINTS.ORDER(code), { signal })
