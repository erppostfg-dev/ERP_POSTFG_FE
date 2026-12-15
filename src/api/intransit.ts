import { api, ApiError, apiUrl } from './client'
import { ERROR_CODE } from '../constants/auth'
import {
  DASH_ENDPOINTS, INPUTS_BOOK, INTRANSIT_ENDPOINT, mailFileName, PEPIMS_CONNECTOR, QC_FLOW, QC_TOTAL_INTRANSIT, type QcFlowType, type QcStatus, type RunStatus, type Source,
} from '../constants/intransit'
import * as P from '../dev/intransitPreview'

/* In-transit stock API (POST_FG src/routes/intransit.routes.ts). */

/** Where a stored input came from. */
export type InputOrigin = 'upload' | Source | typeof PEPIMS_CONNECTOR | 'restore' | 'edit' | 'migrated'

/** A master: kept once, replaced by uploading a new version (the old one is kept and can be restored). */
export interface MasterItem {
  name: string
  source: string
  /** daily = expected to be updated every day (Shipment_Status, PO_Format). */
  refresh: 'daily' | 'on-change'
  present: boolean
  updatedAt: string | null
  updatedBy: string | null
  via: InputOrigin | null
  size: number | null
  sha256: string | null
  /** A daily master last updated before the day. */
  stale: boolean
  versions: number
  problems: string[]
}

/** A daily file of the day: the day's own copy, an earlier day's copy, or none. */
export interface DailyItem {
  name: string
  /** upload = from a portal by hand; api = fetched by a connector */
  group: 'upload' | 'api'
  source: string
  /** 'pepims' = read from PEPIMS when the report is built (Shipment_Status, PO_Format). */
  connector: Source | typeof PEPIMS_CONNECTOR | null
  fetchable: boolean
  notFetchable: string | null
  on: 'date' | 'earlier' | 'missing'
  fileDate: string | null
  updatedAt: string | null
  updatedBy: string | null
  via: InputOrigin | null
  size: number | null
  problems: string[]
}

export interface FetchStep {
  source: Source
  only: string[]
  files: string[]
}

/** One day of the ribbon: how many of its daily files are its own, and its latest report. */
export interface DaySummary {
  date: string
  ofDate: number
  total: number
  report: { id: string; status: RunStatus } | null
}

/** GET /intransit/day?date=: everything the Daily run page shows for a day. */
export interface DayPlan {
  date: string
  today: string
  /** The last days, oldest first, ending with today. */
  days: DaySummary[]
  masters: { ok: number; total: number; items: MasterItem[] }
  daily: { ok: number; total: number; items: DailyItem[] }
  sources: { source: Source; configured: boolean; missingKeys: string[]; files: string[]; fetchable: string[] }[]
  build: {
    ready: boolean
    uses: { masters: number; ofDate: number; earlier: { name: string; date: string }[] }
    toFetch: FetchStep[]
    fetchRequired: string[]
    blockers: string[]
    warnings: string[]
    /** The day's files saved far apart (INTRANSIT_INPUT_SPREAD_WARN_HOURS): a report mixing two moments. */
    spread: string[]
  }
  /** The newest report run of the day, if any. */
  latestReport: IntransitRun | null
  /** Builds and fetches queued or running now. */
  running: IntransitRun[]
}

export interface MasterVersion {
  version: string
  at: string
  size: number
  byName: string | null
  source: InputOrigin | null
}

export interface SavedInput {
  name: string
  unchanged: boolean
}

/** One row of a build's WH table (the in-transit mail). */
export interface WhSummaryRow {
  wh: string
  gmv: number
  units: number
  cogs: number
  /** Share of the total COGS, 0..1. */
  cogsSplit: number
}

export interface IntransitRun {
  id: string
  /** qc_report: a build of the quick-commerce / B2B report (2026-12-02). */
  kind: 'report' | 'qc_report' | Source
  status: RunStatus
  asOf: string | null
  /** Report: { fetchFirst, toFetch, step: 'fetching <source>' | 'building' | 'done', progress: last log line }. Fetch: { date, only }. */
  options: Record<string, unknown> | null
  createdBy: { id: number; name: string } | null
  /** Who pressed Stop (POST_FG, 2026-11-02). */
  stoppedBy?: { id: number; name: string } | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  error: string | null
  timings: Record<string, number> | null
  /** Summary_Dashboard rows: Final Status, Shipments, Total Units, Updated Qty, Intransit?. */
  summary: Record<string, string | number>[] | null
  sheetRows: Record<string, number> | null
  /** Connector: { saved, rejected }. Report: { comboCheck, inputsUsed, fetched }. */
  result: {
    saved?: string[]; rejected?: Record<string, string[]>; comboCheck?: ComboCheck | null
    inputsUsed?: { masters: number; ofDate: string[]; earlier: { name: string; date: string }[] }
    fetched?: { source: Source | typeof PEPIMS_CONNECTOR; runId: string | null; status: string; files: string[]; error: string | null }[]
    /** Report: what a person should see about the build (e.g. an optional input with no copy). */
    warnings?: string[]
    /** Report: GMV / Units / COGS per warehouse row, the in-transit mail's table (POST_FG stages/wh-summary.ts). */
    whSummary?: WhSummaryRow[]
    /** Report: the same table of the Inventory Snapshot's unsynced (quarantined) stock, left out of the first (2026-12-02). */
    whSummaryUnsynced?: WhSummaryRow[]
    /** Report: SKUs whose missing MRP / COGS / name the build filled (product master, Uniware, 20% of MRP). */
    skuFills?: number
    /** Report: S3 keys of the files it saved (Inputs.xlsx among them when the input files workbook was made). */
    files?: Record<string, string> | null
    /** Connector: files uploaded by hand while it ran (kept, not replaced). */
    keptUploads?: string[]
  } | null
  hasReport: boolean
  /**
   * S3 store: the workbook is kept 90 days from its day (expired: the week's / month's copy holds the period's final
   * build); weekly / monthly = "FY26-27/W44", "FY26-27/October".
   */
  report?: { state: 'stored' | 'expired'; expiresOn: string; weekly: string; monthly: string } | null
  logTail?: string[]
}

/** One SKU / mapping issue a build waits on (options.pause.items while options.step = 'awaiting-answers'; POST_FG NewSku). */
export type IssueKind = 'sku' | 'code' | 'combo' | 'final-sku' | 'location'
export interface NewSku {
  kind: IssueKind
  /** sku / combo / final-sku: the SKU; code: the seller's SKU it is counted under; location: '' */
  sku: string
  /** code / location: the channel and its listing code / fulfilment centre */
  channel?: string
  code?: string
  /** combo: Uniware's parts; combo variant / final-sku: the base it maps to */
  components?: { sku: string; qty: number }[]
  base?: { sku: string; components: { sku: string; qty: number }[] }
  name: string
  mrp: number | null
  cogs: number | null
  units: number
  reasons: string[]
  channelTypes: string
}
export type IssueAction = 'consider' | 'not-consider' | 'ignore' | 'add-split1' | 'map' | 'set-location'
export type IssueAnswer = { kind: IssueKind; sku?: string; channel?: string; code?: string; action: IssueAction; location?: string }
/** What a paused build waits for (options.pause). */
export type BuildPause =
  | { kind: 'issues'; items: NewSku[]; locations: string[]; answerBy: string }
  | { kind: 'upload'; source: string; files: string[]; error: string | null; fetchRun: string; answerBy: string }

/**
 * Combos missing from Split1, checked after each build against Uniware's item master (Uniware BUNDLE among the SKUs of
 * "SKU not available in Split1").
 */
export interface ComboCheck {
  status: 'done' | 'skipped' | 'failed'
  reason?: string
  checked: number
  /** foundBy: uniware+code / uniware = Uniware BUNDLE (confirmed); code-only = CMB/SCMB/COMB in the code only. */
  combos: { sku: string; name: string; channelTypes: string; units: number; foundBy: 'uniware+code' | 'uniware' | 'variant' | 'code-only'; uniwareType: string; components: { sku: string; qty: number }[]; inSplit1?: boolean
    /** variant (CMB47B2b): its base combo (CMB47) with Uniware's components; mapped = in Final SKU Mapping by now. */
    base?: { sku: string; name: string; components: { sku: string; qty: number }[]; inSplit1?: boolean }; mapped?: boolean }[]
  unknownInUniware: number
  lookedUp: number
}

/** [sku, name, channel, channel type, location, soh, in-transit] */
export type InventoryRow = [string, string, string, string, string, number, number]

export interface InventoryView {
  runId: string | null
  asOf: string | null
  builtAt: string | null
  rows: InventoryRow[]
}

const E = INTRANSIT_ENDPOINT
const enc = encodeURIComponent

// DEV-ONLY: with the in-transit preview on (no backend / login), every call below is answered by src/dev/intransitPreview.ts.
const pv = () => P.preview.on

export const getDay = (date: string, signal?: AbortSignal) => pv() ? P.previewDay(date) : api<DayPlan>(`${E}/day?date=${date}`, { signal })

/**
 * POST /intransit/inputs/:name?date= (multipart "file"), with upload progress (0..1): a master replaces the current
 * one (unchanged when it is the same file), a daily file becomes the day's copy.
 */
export function uploadInput(name: string, file: File, date: string, onProgress?: (p: number) => void): Promise<SavedInput> {
  if (pv()) return P.previewUpload(name, file, date, onProgress)
  return xhrUpload<SavedInput>(`${E}/inputs/${enc(name)}?date=${date}`, file, onProgress)
}

/** A multipart upload ("file") with progress (0..1); the answer's data, or an ApiError with the server's details. */
function xhrUpload<T>(path: string, file: File, onProgress?: (p: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', apiUrl(path))
    xhr.withCredentials = true
    xhr.setRequestHeader('Accept', 'application/json')
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    xhr.onerror = () => reject(new ApiError(0, ERROR_CODE.NETWORK, 'Cannot reach the server'))
    xhr.onload = () => {
      let body: { data?: T; error?: { code: string; message: string; details?: unknown } } | null = null
      try { body = JSON.parse(xhr.responseText) } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300 && body?.data) return resolve(body.data)
      const err = body?.error
      reject(new ApiError(xhr.status, err?.code ?? `HTTP_${xhr.status}`, err?.message ?? xhr.statusText, err?.details))
    }
    const form = new FormData()
    form.append('file', file)
    xhr.send(form)
  })
}

/** DELETE /intransit/inputs/:name?date=: remove a daily file of the day (the day then uses an earlier copy). */
export const deleteInput = (name: string, date: string) => pv() ? P.previewDeleteInput(name, date) : api<void>(`${E}/inputs/${enc(name)}?date=${date}`, { method: 'DELETE' })
export const getMasterHistory = (name: string, signal?: AbortSignal) => pv() ? P.previewMasterHistory(name) : api<MasterVersion[]>(`${E}/inputs/${enc(name)}/history`, { signal })
export const restoreMaster = (name: string, version: string) =>
  pv() ? P.previewRestore(name, version) : api<SavedInput>(`${E}/inputs/${enc(name)}/restore`, { method: 'POST', body: JSON.stringify({ version }) })

export const listRuns = (kind?: string, signal?: AbortSignal) => pv() ? P.previewListRuns(kind) : api<IntransitRun[]>(`${E}/runs${kind ? `?kind=${kind}` : ''}`, { signal })
export const getRun = (id: string, signal?: AbortSignal) => pv() ? P.previewGetRun(id) : api<IntransitRun>(`${E}/runs/${id}`, { signal })
/** GET /intransit/runs/:id/log: the whole log as text (read again while the run goes on, for the live view). */
export async function getRunLog(id: string, signal?: AbortSignal): Promise<string> {
  if (pv()) return ((await P.previewGetRun(id)).logTail ?? []).join('\n')
  let res: Response
  try {
    res = await fetch(apiUrl(`${E}/runs/${id}/log`), { credentials: 'include', signal })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new ApiError(0, ERROR_CODE.NETWORK, 'Cannot reach the server')
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => null))?.error
    throw new ApiError(res.status, err?.code ?? `HTTP_${res.status}`, err?.message ?? res.statusText)
  }
  return res.text()
}
/** POST /intransit/runs: build the report of a day; fetchFirst fetches the API files not of that day first. */
export const startReport = (opts: { asOf: string; fetchFirst: boolean }) =>
  pv() ? P.previewStartReport(opts) : api<IntransitRun>(`${E}/runs`, { method: 'POST', body: JSON.stringify(opts) })
export const deleteRun = (id: string) => pv() ? P.previewDeleteRun(id) : api<void>(`${E}/runs/${id}`, { method: 'DELETE' })
/** POST /intransit/runs/:id/stop: stop a queued / running build or fetch (2026-11-02). */
export const stopRun = (id: string) => pv() ? P.previewStopRun(id) : api<IntransitRun>(`${E}/runs/${id}/stop`, { method: 'POST' })
/** POST /intransit/runs/:id/issues: a fix or Ignore for every SKU / mapping issue the build waits on. */
export const answerRunIssues = (id: string, answers: IssueAnswer[]) =>
  pv() ? P.previewAnswerIssues(answers) : api<{ fixed: number; ignored: number }>(`${E}/runs/${id}/issues`, { method: 'POST', body: JSON.stringify({ answers }) })
/** POST /intransit/runs/:id/continue: a build waiting for a failed fetch's files goes on with the earlier copies. */
export const continueRun = (id: string) => pv() ? P.previewGetRun(id) : api<IntransitRun>(`${E}/runs/${id}/continue`, { method: 'POST' })
/** POST /intransit/robots/:source/login: a portal login from this browser (ERP Robot Login extension), then a check fetch. */
export interface SavedRobotLogin {
  portal: string
  cookies: number
  check: IntransitRun | null
  checkError: string | null
  /** Nykaa (2026-12-14): today's CAPTCHA stop lifted once by this login, or it came again after one lift. */
  blockNote?: 'lifted' | 'still-blocked' | null
}
export const saveRobotLogin = (
  source: 'myntra' | 'nykaa',
  login: { cookies: unknown[]; localStorage: { name: string; value: string }[]; sessionStorage?: { name: string; value: string }[] },
) =>
  api<SavedRobotLogin>(`${E}/robots/${source}/login`, { method: 'POST', body: JSON.stringify(login) })
/** POST /intransit/connectors/:source: fetch its files for a day (a past day: only those fetchable for any day). */
export const startConnector = (source: Source, opts: { date: string; only?: string[] }) =>
  pv() ? P.previewStartConnector(source, opts) : api<IntransitRun>(`${E}/connectors/${source}`, { method: 'POST', body: JSON.stringify(opts) })

/**
 * GET /intransit/snapshot?day=: the Daily Snapshot of the newest day <= day with a final build (Inventory Calculation).
 * latestMissing: the asked day has none, so an earlier build is shown.
 */
export interface SnapshotView {
  requested: string
  shown: { day: string; runId: string; builtAt: string } | null
  latestMissing: boolean
  files: { name: string; key: string; etag: string; size: number }[]
}
export const getSnapshot = (day?: string, signal?: AbortSignal) =>
  pv() ? P.previewSnapshot(day) : api<SnapshotView>(`${E}/snapshot${day ? `?day=${day}` : ''}`, { signal })

/** One snapshot CSV; 'not-modified' when the browser's copy (etag) is still current. */
export async function getSnapshotFile(key: string, etag: string | null, signal?: AbortSignal): Promise<{ text: string; etag: string } | 'not-modified'> {
  if (pv()) return P.previewSnapshotFile(key)
  let res: Response
  try {
    res = await fetch(apiUrl(`${E}/snapshot/file?key=${enc(key)}`), { credentials: 'include', signal, headers: etag ? { 'If-None-Match': `"${etag}"` } : {} })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    throw new ApiError(0, ERROR_CODE.NETWORK, 'Cannot reach the server')
  }
  if (res.status === 304) return 'not-modified'
  if (!res.ok) {
    const e = (await res.json().catch(() => null))?.error
    throw new ApiError(res.status, e?.code ?? `HTTP_${res.status}`, e?.message ?? res.statusText, e?.details)
  }
  return { text: await res.text(), etag: (res.headers.get('ETag') ?? '').replace(/"/g, '') }
}

/** A weekly / monthly copy of the period's final workbook (kept forever). */
export interface PeriodCopy {
  kind: 'weekly' | 'monthly'
  fy: string
  label: string
  /** The period's first day: sort by this (W01 comes after W53 within an FY). */
  from: string | null
  key: string
  size: number
  modified: string
}
export const listPeriods = (signal?: AbortSignal) => pv() ? P.previewPeriods() : api<PeriodCopy[]>(`${E}/periods`, { signal })
export const downloadPeriod = (p: PeriodCopy) => saveFrom(`${E}/periods/download?key=${enc(p.key)}`, `Intransit_Stock_Report_${p.fy}_${p.label}.xlsx`)

// ---- weekly Uniware facility check (POST_FG facility-check.service.ts, 2026-10-30) ------------------------------

export interface CheckedNewFacility {
  code: string
  name: string | null
  /** It has a Warehouses row already (else Add creates one). */
  inMaster: boolean
  /** The bucket its code suggests, or null. */
  guess: string | null
}
export interface CheckedDisabledFacility {
  code: string
  name: string | null
  group: string | null
  exported: boolean
}
export interface FacilityCheck {
  checkedAt: string | null
  attemptedAt: string | null
  error: string | null
  newFacilities: CheckedNewFacility[]
  disabled: CheckedDisabledFacility[]
  ignored: string[]
  buckets: { group: string; type: string; label: string }[]
}
const NO_CHECK: FacilityCheck = { checkedAt: null, attemptedAt: null, error: null, newFacilities: [], disabled: [], ignored: [], buckets: [] }
const facilityAction = (action: 'add' | 'ignore' | 'stop', body: { code: string; group?: string }) =>
  api<FacilityCheck>(`${E}/facility-check/${action}`, { method: 'POST', body: JSON.stringify(body) })

export const getFacilityCheck = (signal?: AbortSignal) => pv() ? Promise.resolve(NO_CHECK) : api<FacilityCheck>(`${E}/facility-check`, { signal })
export const addCheckedFacility = (code: string, group: string) => facilityAction('add', { code, group })
export const ignoreCheckedFacility = (code: string) => facilityAction('ignore', { code })
export const stopCheckedFacility = (code: string) => facilityAction('stop', { code })

/** Fetch a protected file (the session cookie goes along) and hand it to the browser as a download. */
/**
 * Save a file the server sends. Asked with link=1 (user, 2026-10-29): a file kept in S3 comes back as a 5-minute S3
 * link and the browser downloads it from S3 directly (not through the server); anything else is the file itself.
 */
async function saveFrom(path: string, fallbackName: string): Promise<void> {
  if (pv()) return P.previewDownload()
  let res: Response
  try {
    res = await fetch(apiUrl(`${path}${path.includes('?') ? '&' : '?'}link=1`), { credentials: 'include' })
  } catch {
    throw new ApiError(0, ERROR_CODE.NETWORK, 'Cannot reach the server')
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => null))?.error
    throw new ApiError(res.status, err?.code ?? `HTTP_${res.status}`, err?.message ?? res.statusText, err?.details)
  }
  if (res.headers.get('Content-Type')?.includes('application/json')) {
    const link = (await res.json().catch(() => null))?.data as { url?: string } | undefined
    if (!link?.url) throw new ApiError(res.status, `HTTP_${res.status}`, 'The server sent no download link')
    // S3 answers with Content-Disposition: attachment, so this saves the file and the page stays
    const a = document.createElement('a')
    a.href = link.url
    a.rel = 'noopener'
    a.click()
    return
  }
  const name = /filename="?([^";]+)"?/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? fallbackName
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const downloadReport = (id: string) => saveFrom(`${E}/runs/${id}/report`, `Intransit_Stock_Report_run${id}.xlsx`)

// ---- the quick-commerce / B2B report (POST_FG 2026-12-02, /intransit/qc/...) ----------------------------------------

/** One QC file for a day (GET /intransit/qc/day). */
export interface QcFile {
  name: string
  channel: string
  /** soh = the portal's stock on hand (a copy per day); grn = the GRN history (merged from every file / mail). */
  kind: 'soh' | 'grn'
  /** soh: date = the day's own copy, earlier = an earlier day's (day), missing; grn: history | missing. */
  state: 'date' | 'earlier' | 'history' | 'missing'
  day: string | null
  at: string | null
  byName: string | null
  /** upload | mail | build ... */
  source: string | null
  /** grn: rows in the history. */
  rows: number | null
  /** grn: the subject of the mail it comes by (read at each build for today), null = uploaded by hand. */
  mail: string | null
  required: string[]
}

export interface QcDay {
  date: string
  today: string
  files: QcFile[]
  days: { date: string; run: { id: string; status: RunStatus } | null }[]
  latestRun: IntransitRun | null
  running: IntransitRun[]
  /** The portal robots (POST_FG 2026-12-03, R2); absent from an older server. */
  portals?: QcPortalsDay
}

/** How a portal report ended in a build (result.portals[].status). */
export type QcPortalStatus = 'fetched' | 'already' | 'waiting' | 'login_needed' | 'failed' | 'skipped'

/** The portal robots for a day (GET /intransit/qc/day portals). */
export interface QcPortalsDay {
  /** enabled = they run on this server; else reason says why not (dev server, laptop, setting off). */
  robots: { enabled: boolean; reason: string | null; lookOnly: boolean }
  reports: {
    portal: string
    report: 'soh' | 'grn'
    file: string
    /** From the day's ledger: when it was requested on the portal and downloaded. */
    requestedAt: string | null
    downloadedAt: string | null
    rows: number | null
    /** How the day's latest build ended for it. */
    status: QcPortalStatus | null
    message: string | null
  }[]
  /** A person's login for a robot (Connect Nykaa, 2026-12-14); absent on an older server. Never the token. */
  logins?: { nykaa: QcPersonLogin }
}

/** The Nykaa robot's login, connected by a person (GET /intransit/qc/day portals.logins.nykaa). */
export interface QcPersonLogin {
  state: 'connected' | 'stopped' | 'missing' | 'blocked'
  connectedAt: string | null
  connectedBy: string | null
  workedAt: string | null
  deadAt: string | null
  blockedAt: string | null
  reopenedAt: string | null
}

/** A channel of a QC build (result.channels). */
export interface QcChannelRow {
  channel: string
  sohUnits: number
  /** Allocated in-transit units (every Stock Type but Unallocated). */
  intransitUnits: number
  /** Units per Stock Type: QC_FLOW keys from 2026-12-11 (layout 2), QcStatus keys on builds of 2026-12-10; read with qcFlowUnits. */
  statusUnits?: Partial<Record<QcStatus | QcFlowType, number>>
  /** Working + RTS + Dispatched (layout 2). */
  totalIntransitUnits?: number
  /** POs counted as Manual Check (layout 2). */
  manualCheckPos?: number
  /** Unallocated (Uniware) units (builds from 2026-12-10 on). */
  openPoUnits?: number
  /** SOH + in transit + unallocated (older builds: SOH + in transit). */
  units: number
  gmv: number
  cogs: number
  cogsSplit: number
  unpricedUnits: number
  /** 2 = the flow layout of 2026-12-11. */
  layout?: number
}

/** A channel's units per flow Stock Type, for builds of 2026-12-10 too (Intransit -> Dispatched, Open PO -> Unallocated). */
export const qcFlowUnits = (r: QcChannelRow): Record<QcFlowType, number> => {
  const st = r.statusUnits ?? {}
  if (r.layout === 2) return Object.fromEntries(QC_FLOW.map((s) => [s, st[s] ?? 0])) as Record<QcFlowType, number>
  return {
    'Unallocated (Uniware)': r.openPoUnits ?? 0, Working: st.Working ?? 0, 'Working Hold': st['Working Hold'] ?? 0, RTS: st.RTS ?? 0,
    Dispatched: st.Intransit ?? 0, 'Manual Check': st['Manual Check'] ?? 0,
  }
}
export const qcTotalIntransit = (f: Record<QcFlowType, number>): number => QC_TOTAL_INTRANSIT.reduce((t, s) => t + f[s], 0)

/** What a QC build used (result.inputsUsed). */
export interface QcInputUsed { name: string; from: 'date' | 'earlier' | 'history' | 'pepims' | 'uniware' | 'missing'; day: string | null; at: string | null }

const NO_QC_DAY = (date: string): QcDay => ({ date, today: date, files: [], days: [], latestRun: null, running: [], portals: { robots: { enabled: false, reason: 'preview', lookOnly: false }, reports: [] } })

export const getQcDay = (date: string, signal?: AbortSignal) => pv() ? Promise.resolve(NO_QC_DAY(date)) : api<QcDay>(`${E}/qc/day?date=${date}`, { signal })
/** POST /intransit/qc/inputs/:name?date=: CSV or xlsx; a GRN file is merged into its history. */
export const uploadQcInput = (name: string, file: File, date: string, onProgress?: (p: number) => void) =>
  xhrUpload<{ name: string; rows: number; historyRows: number | null }>(`${E}/qc/inputs/${enc(name)}?date=${date}`, file, onProgress)
/** portals: false = skip the portal robots in this build (2026-12-03). */
export const startQcReport = (asOf: string, portals = true) => api<IntransitRun>(`${E}/qc/runs`, { method: 'POST', body: JSON.stringify({ asOf, portals }) })
export const listQcRuns = (signal?: AbortSignal) => pv() ? Promise.resolve([] as IntransitRun[]) : api<IntransitRun[]>(`${E}/qc/runs`, { signal })
export const downloadQcReport = (id: string, asOf: string | null) =>
  saveFrom(`${E}/runs/${id}/report`, `QC_InTransit_SOH_Report_${(asOf ?? '').replace(/-/g, '')}_run${id}.xlsx`)
/** GET /intransit/runs/:id/mail: the build's in-transit mail as it will be sent (opened in a new tab); a B2B build: its channel table. */
export const runMailUrl = (id: string) => apiUrl(`${E}/runs/${id}/mail`)
/**
 * POST /intransit/runs/:id/mail/send: that mail, with the build's Stock / B2C workbooks, to the "In-transit daily report"
 * list; a B2B build: its channel table and page link, no attachments, to the "B2B daily report" list (2026-12-10).
 */
export const sendRunMail = (id: string) =>
  api<{ to: string[]; cc: string[]; bcc: string[]; attachments: string[] }>(`${E}/runs/${id}/mail/send`, { method: 'POST' })
/** One of the mail's workbooks of a build, under the name it is mailed with. */
export const downloadMailFile = (id: string, file: string, asOf: string) =>
  saveFrom(`${E}/runs/${id}/files/${enc(file)}/download`, mailFileName(file, asOf))
/** A build's input files workbook (Inputs.xlsx), named by its day. */
export const downloadInputsBook = (id: string, asOf: string | null) =>
  saveFrom(`${E}/runs/${id}/files/${enc(INPUTS_BOOK.FILE)}/download`, `Intransit_Inputs_${(asOf ?? '').replace(/-/g, '')}_run${id}.xlsx`)
export const downloadLog = (id: string) => saveFrom(`${E}/runs/${id}/log`, `intransit_run${id}.log`)

// ---- CSV viewer ----------------------------------------------------------------------------------------------------

/** A page of a table in the viewer (worked out in this browser from the whole file, lib/csvTable.ts). */
export interface CsvPage {
  name: string
  size: number
  modified: string
  columns: string[]
  rows: string[][]
  /** Rows matching the search (all rows when there is none). */
  total: number
  totalRows: number
  offset: number
  limit: number
}

/**
 * Which table the viewer shows: an input (a master, or the daily file used for `date`), a file a connector run
 * fetched (saved or refused), or a sheet of a built report (e.g. Sheet35(2)).
 */
export type CsvTarget =
  | { kind: 'input'; name: string; date?: string }
  | { kind: 'run'; runId: string; name: string }
  | { kind: 'sheet'; runId: string; name: string }

const csvBase = (t: CsvTarget) =>
  t.kind === 'input' ? `${E}/inputs/${enc(t.name)}`
    : t.kind === 'run' ? `${E}/runs/${t.runId}/files/${enc(t.name)}`
    : `${E}/runs/${t.runId}/sheets/${enc(t.name)}`

const dateQs = (t: CsvTarget): Record<string, string> => (t.kind === 'input' && t.date ? { date: t.date } : {})

/** Preview mode only: the made-up page (the real viewer pages the whole file here, lib/csvTable.ts). */
export const isPreview = (): boolean => pv()
export const previewCsvPage = (t: CsvTarget, page: { offset: number; limit: number; q: string }): Promise<CsvPage> => P.previewCsv(t.name, page)

/** Where a table's whole file is read from (GET .../table): also its key in this browser's cache. */
export const csvTableUrl = (t: CsvTarget): string => {
  const qs = new URLSearchParams(dateQs(t)).toString()
  return `${csvBase(t)}/table${qs ? `?${qs}` : ''}`
}

/** UTF-8, else cp1252 (Sheet35(2) and Shipment_Status come in cp1252), as the server reads them. */
const decodeCsv = (buf: ArrayBuffer): string => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    return new TextDecoder('windows-1252').decode(buf)
  }
}

/**
 * GET .../table: the whole file (gzip on the wire), or 'not-modified' when `etag` is still its version (the browser's
 * copy is current: nothing is downloaded).
 */
export async function getCsvTable(t: CsvTarget, etag: string | null, signal?: AbortSignal): Promise<{ text: string; etag: string; size: number; modified: string } | 'not-modified'> {
  let res: Response
  try {
    res = await fetch(apiUrl(csvTableUrl(t)), { credentials: 'include', signal, headers: etag ? { 'If-None-Match': `"${etag}"` } : {} })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    throw new ApiError(0, ERROR_CODE.NETWORK, 'Cannot reach the server')
  }
  if (res.status === 304) return 'not-modified'
  if (!res.ok) {
    const e = (await res.json().catch(() => null))?.error
    throw new ApiError(res.status, e?.code ?? `HTTP_${res.status}`, e?.message ?? res.statusText, e?.details)
  }
  const text = decodeCsv(await res.arrayBuffer())
  return {
    text,
    etag: (res.headers.get('ETag') ?? '').replace(/"/g, ''),
    size: Number(res.headers.get('X-File-Size') ?? text.length),
    modified: new Date(res.headers.get('Last-Modified') ?? Date.now()).toISOString(),
  }
}

/** POST /intransit/final-sku/variants: map combo variants to their base in Final SKU Mapping (a base not in Split1 is added there). */
export const mapVariants = (variants: { variant: string; base: string; components?: { sku: string; qty: number }[] }[]) =>
  pv() ? P.previewMapVariants(variants) : api<{ mapped: { variant: string; base: string }[]; skipped: { variant: string; reason: string }[]; split1: { added: { combo: string; rows: number }[]; skipped: { combo: string; reason: string }[] } }>(`${E}/final-sku/variants`, { method: 'POST', body: JSON.stringify({ variants }) })

/** POST /intransit/split1/rows: append flagged combos (with their components) to Split1.csv on the server. */
export const addToSplit1 = (combos: { combo: string; components: { sku: string; qty: number }[] }[]) =>
  pv() ? P.previewAddToSplit1(combos) : api<{ added: { combo: string; rows: number }[]; skipped: { combo: string; reason: string }[] }>(`${E}/split1/rows`, { method: 'POST', body: JSON.stringify({ combos }) })

export const downloadCsvFile = (t: CsvTarget) => {
  const qs = new URLSearchParams(dateQs(t)).toString()
  return saveFrom(`${csvBase(t)}/download${qs ? `?${qs}` : ''}`, t.kind === 'sheet' ? `${t.name}_run${t.runId}.csv` : t.name)
}

// ---- In-transit Dashboard (POST_FG /intransit/dashboard/..., 2026-12-13) ---------------------------------------------

/** The final build shown for a day: the newest final build on or before it (Day = the report's day, as_of). */
export interface DashShown { day: string; runId: string; finishedAt: string | null }

/** GET /intransit/dashboard/day b2c: the B2C build's stored figures. */
export interface DashDayB2c {
  shown: DashShown | null
  /** The asked day has no final build: an earlier one is shown. */
  latestMissing: boolean
  /** Summary_Dashboard rows (Final Status, Shipments, Total Units, Updated Qty, Intransit?). */
  summary: Record<string, string | number>[]
  whSummary: WhSummaryRow[]
  whSummaryUnsynced: WhSummaryRow[] | null
  sheetRows: Record<string, number>
  warnings: string[]
  inputsEarlier: { name: string; date: string }[]
  fetchedErrors: { source: string; error: string }[]
}

/** A sheet a B2B build saved beside its workbook (sheets/*.csv.gz; builds from the dashboard release on). */
export interface DashFile { name: string; key: string; etag: string; size: number }

/** GET /intransit/dashboard/day b2b: the B2B build's stored figures. */
export interface DashDayB2b {
  shown: DashShown | null
  latestMissing: boolean
  channels: QcChannelRow[]
  sheetRows: Record<string, number>
  inputsUsed: QcInputUsed[]
  /** How each portal report ended in the build (result.portals). */
  portals: { portal: string; report: string; status: QcPortalStatus | string }[] | null
  warnings: string[]
  files: DashFile[]
}

export interface DashDay { requested: string; b2c: DashDayB2c; b2b: DashDayB2b }

/** A rule change drawn on the trend (POST_FG DASH_RULE_CHANGES): kind report = B2C, qc_report = B2B. */
export interface DashMarker { kind: string; day: string; text: string }

export interface DashTrendB2c {
  runId: string
  units: number
  gmv: number
  cogs: number
  byWh: WhSummaryRow[]
  unsyncedUnits: number | null
  issues: Record<string, number>
}
export interface DashTrendChannel { channel: string; units: number; gmv: number; cogs: number; soh: number; totalIntransit: number }
export interface DashTrendB2b {
  runId: string
  units: number
  gmv: number
  cogs: number
  soh: number
  totalIntransit: number
  /** Units per flow Stock Type; null before the flow layout (2026-12-11). */
  flow: Record<string, number> | null
  byChannel: DashTrendChannel[]
  issues: Record<string, number>
}
export interface DashTrendDay { day: string; b2c: DashTrendB2c | null; b2b: DashTrendB2b | null }
/** GET /intransit/dashboard/trend?days=: each day's final builds' totals (null = none that day: a gap). */
export interface DashTrend { from: string; to: string; markers: DashMarker[]; days: DashTrendDay[] }

export const getDashDay = (date: string, signal?: AbortSignal) =>
  pv() ? P.previewDashDay(date) : api<DashDay>(`${E}${DASH_ENDPOINTS.DAY}?date=${date}`, { signal })
export const getDashTrend = (days: number, signal?: AbortSignal) =>
  pv() ? P.previewDashTrend(days) : api<DashTrend>(`${E}${DASH_ENDPOINTS.TREND}?days=${days}`, { signal })

/** GET /intransit/dashboard/brands: CSV SKU Code, Brand, Brand from; 'not-modified' when `etag` is still current. */
export async function getDashBrands(etag: string | null, signal?: AbortSignal): Promise<{ text: string; etag: string } | 'not-modified'> {
  if (pv()) return P.previewDashBrands()
  let res: Response
  try {
    res = await fetch(apiUrl(`${E}${DASH_ENDPOINTS.BRANDS}`), { credentials: 'include', signal, headers: etag ? { 'If-None-Match': `"${etag}"` } : {} })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    throw new ApiError(0, ERROR_CODE.NETWORK, 'Cannot reach the server')
  }
  if (res.status === 304) return 'not-modified'
  if (!res.ok) {
    const e = (await res.json().catch(() => null))?.error
    throw new ApiError(res.status, e?.code ?? `HTTP_${res.status}`, e?.message ?? res.statusText, e?.details)
  }
  return { text: await res.text(), etag: (res.headers.get('ETag') ?? '').replace(/"/g, '').replace(/^W\//, '') }
}
