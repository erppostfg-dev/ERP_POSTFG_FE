import { api, ApiError } from './client'
import { REPUNCH_ENDPOINTS, REPUNCH_ENGINE_ENDPOINTS as EP, type RepunchFilterKey, type RepunchGrain } from '../constants/d2cRepunch'

/* D2C Repunching read pages (backend routes/d2c-repunch.routes.ts, modules/d2c-repunch/analytics.ts). Rows are the
 * copied table's own columns (snake_case). */

export interface RepunchFilters { from: string; to: string; values: Partial<Record<RepunchFilterKey, string[]>> }

export interface RepunchMeta {
  span: { min: string | null; max: string | null; rows: number }
  copy: { lastRunAt: string | null; newestOrderDate: string | null; error: string | null; health: CopyHealth | null }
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
  deliveredTwice: { kinds: { kind: 'avoidable' | 'race' | 'no_date'; n: number; value: number; pipeline: number }[]; avoidableByMonth: { bucket: string; n: number }[] }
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

/* Engine + Run Monitor. */

export interface EngineConfig {
  reasons: string[]; cooldownDays: number; maxSuffix: number; maxCodes: number; routes: { target: string; sources: string[] }[]
  uniwareLoginSet: boolean; createEnabled: boolean; wafWaitSeconds: number; queueDepth: number; ticketMinutes: number
  rapidAllowed: boolean; rapidCooldownChoices: number[]
}
export interface PreflightRow {
  code: string; verdict: string; detail: string | null; willPunch: boolean; settledLocally: boolean
  channelFrom?: string | null; channelTo?: string | null; existingCodes?: string[]; nextSoCode?: string | null
}
export interface PreflightAnswer {
  results: PreflightRow[]; eligible: string[]; ticket: string | null; codes: number; dateErrors: string[]
  settledLocally: number; hitApi: number; refundCopyOnly: boolean; createEnabled: boolean
}
export interface PunchBody { pairs: string; listDate?: string; reason: string; ticket?: string; cooldownDays?: number }
export interface RunRow {
  run_id: string; state: string; total: number; done: number; succeeded: number; skipped: number; failed: number
  requested_by: string | null; reason: string | null; kind: string | null; started_at: string | null; finished_at: string | null; note: string | null; origin: string | null
}
export interface RunDetail extends RunRow { codes: string[]; attempts: Record<string, string | null>[]; workerLog: string[] }

export interface CopyHealth { at: string; ok: boolean; checks: { key: string; label: string; ok: boolean; detail: string }[]; notes: string[] }

export type LookupRecord = Record<string, string>
export interface LookupAnswer {
  fields: string[]; liveOnly: string[]; records: LookupRecord[]; count: number; notInCopy: string[]
  notFound: { code: string; why: string }[]; source: string; askedUniware: number; ucCalls: number; liveError: string | null
}
export const postLookup = (body: { codes: string; live: boolean; fillMissing: boolean }) =>
  api<LookupAnswer>(REPUNCH_ENDPOINTS.LOOKUP, { method: 'POST', body: JSON.stringify(body) })

export const getEngineConfig = (signal?: AbortSignal) => api<EngineConfig>(EP.CONFIG, { signal })
/** 2026-12-22: Run checks is a long job on the server (big lists took > 60 s and were cut): start it, then read progress. */
export interface CheckJob { jobId: string; status: 'running' | 'done' | 'failed'; done: number; total: number; result: PreflightAnswer | null; error: { code: string; message: string } | null }
/** What the page waits between two progress reads (server constants/long-jobs.ts POLL_MS). */
const CHECK_POLL_MS = 1500
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
export const postPreflight = async (body: PunchBody, rapid = false, onProgress: (done: number, total: number) => void = () => undefined): Promise<PreflightAnswer> => {
  let job = await api<CheckJob>(rapid ? EP.RAPID_PREFLIGHT : EP.PREFLIGHT, { method: 'POST', body: JSON.stringify(body) })
  onProgress(job.done, job.total)
  while (job.status === 'running') {
    await pause(CHECK_POLL_MS)
    job = await api<CheckJob>(rapid ? EP.RAPID_PREFLIGHT_JOB(job.jobId) : EP.PREFLIGHT_JOB(job.jobId))
    onProgress(job.done, job.total)
  }
  if (job.status === 'failed' || !job.result) throw new ApiError(500, job.error?.code ?? 'CHECK_FAILED', job.error?.message ?? 'The checks stopped: please run them again')
  return job.result
}
export const postRun = (body: PunchBody, rapid = false) => api<{ runId: string; queued: number }>(rapid ? EP.RAPID_RUN : EP.RUN, { method: 'POST', body: JSON.stringify(body) })
export const getRuns = (signal?: AbortSignal) => api<RunRow[]>(EP.RUNS, { signal })
export const getRun = (id: string, signal?: AbortSignal) => api<RunDetail>(EP.RUN_ONE(id), { signal })
export const stopRun = (id: string) => api<{ stopping: boolean }>(EP.STOP(id), { method: 'POST' })
