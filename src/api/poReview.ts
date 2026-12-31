import { api, apiUrl, apiWithMeta, ApiError } from './client'
import { ERROR_CODE } from '../constants/auth'
import { LINE_ITEMS, PO_REVIEW_ENDPOINT, PO_REVIEW_MAX_PAGE_SIZE, PO_REVIEW_MAX_PAGES, UNIWARE_ENDPOINT, type SoPart, type UniwareCreateStatus } from '../constants/poReview'
import type { PriceChoice } from '../constants/priceDifferences'
import type { OutsideFinding } from './uniwareOutside'

/* GET /po-review: one row per PO upload (API contract "PO review"). */

export type PoReviewItem = {
  uploadId: string
  poNumber: string | null
  channel: string | null
  status: string
  ocrStatus: string
  source: string
  /** Email subject; for an API PO the channel's name for it (Amazon: the shipment name). */
  subject: string | null
  /** Uniware hand-off (completed POs): first CSV download and the uploaded-into-Uniware mark. */
  csvDownloadedAt: string | null
  csvDownloadedBy: string | null
  uniwareUploadedAt: string | null
  uniwareUploadedBy: string | null
  fileName: string
  /** The PO's own date (YYYY-MM-DD): the saved PO's, else as read from the PO (In Review). */
  poDate: string | null
  receivedAt: string | null
  completedAt: string | null
  /** When the system processed it: completed = completedAt; else when the PO was read (OCR done) or the row was made. */
  processedAt: string | null
  brand: string | null
  saleOrderCode: string | null
  /** Processed POs (2026-12-24): the warehouse the saved PO ships from. */
  facility?: string | null
  lines: number | null
  units: number | null
  poValue: number | null
  openIssues: number
  issueTypes: string[]
  /** Failed POs (2026-11-02): the step that failed (FAIL_STEP), its code and reason, when; null otherwise. */
  failure?: { step: string | null; code: string | null; reason: string | null; at: string | null; ocrAttempts: number } | null
  /** Rejected POs: the latest rejection, by the reviewer (PO review) or the approver (Approvals). */
  rejection?: { by: string | null; byEmail: string | null; at: string | null; reason: string | null; from: 'review' | 'approval' } | null
  /** Processed POs (2026-11-03): the verification state comes with the list (no separate call with every id). */
  verify?: { state: string; required: boolean; by: string | null; at: string | null; remark: string | null } | null
  /** Processed POs (2026-11-03): the re-punch request waiting for approval (its submission id), else null. */
  repunchPending?: string | null
  /** Cancel / re-punch from POST FG (2026-12-16): the newest record (closed, or the old code waiting for its Uniware cancel). */
  soAction?: SoRecord | null
  /** Uniware says the current sale order is CANCELLED (cancelled there, outside POST FG). */
  uniwareCancelled?: { code: string; seenAt: string | null } | null
  /** Reopened after a rejection (2026-11-03): the latest reopen and the rejection it undid; null = never. */
  reopened?: { at: string; remark: string; rejectedReason: string | null; rejectedFrom: string | null; times: number } | null
  /** 2026-11-25: a Uniware order punched outside POST_FG for this PO (In Review / Rejected / Processed not uploaded); null = none. */
  uniwareOutside?: OutsideFinding | null
}

export type PoReviewListParams = {
  status: string
  channel?: string
  q?: string
  from?: string
  to?: string
  page?: number
  pageSize?: number
}

/*
 * Every PO of a status (+ from / to): GET /po-review page by page (500 each) until a short page (2026-10-26). 2026-12-09:
 * also the cursor of the FIRST page (the database clock before anything was read): live changes then ask only what
 * changed since it (listPoReviewChanges) instead of loading every row again.
 */
export async function listAllPoReview(params: Omit<PoReviewListParams, 'page' | 'pageSize'>, signal?: AbortSignal) {
  const all: PoReviewItem[] = []
  let cursor: string | null = null
  for (let page = 1; page <= PO_REVIEW_MAX_PAGES; page++) {
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries({ ...params, page, pageSize: PO_REVIEW_MAX_PAGE_SIZE })) if (v !== undefined && v !== '') qs.set(k, String(v))
    const r = await apiWithMeta<PoReviewItem[], { cursor?: string }>(`${PO_REVIEW_ENDPOINT}?${qs}`, { signal })
    cursor ??= r.meta?.cursor ?? null
    all.push(...r.data)
    if (r.data.length < PO_REVIEW_MAX_PAGE_SIZE) break
  }
  return { items: all, cursor }
}

/** GET /po-review?changedSince: the POs of this list changed since the cursor, the ones that left it, the next cursor. */
export async function listPoReviewChanges(params: Omit<PoReviewListParams, 'page' | 'pageSize'>, since: string, signal?: AbortSignal) {
  const qs = new URLSearchParams({ changedSince: since })
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') qs.set(k, String(v))
  const r = await apiWithMeta<PoReviewItem[], { cursor: string; removed: string[]; full: boolean }>(`${PO_REVIEW_ENDPOINT}?${qs}`, { signal })
  return { items: r.data, removed: r.meta.removed, full: r.meta.full, cursor: r.meta.cursor }
}

/* GET /po-review/:uploadId: one PO for the review panel. A number field is "" when the PO doesn't have it. */

export type Num = number | ''

export type PoReviewLocation = {
  detailsChannelId: string
  locationCode: string | null
  customerCode: string | null
  facilityCode: string | null
  address: string | null
  pincode: string | null
}

export type PoReviewLine = {
  lineNo: Num
  channelSkuCode: string
  ean: string
  description: string
  qty: Num
  freeQty: Num
  poMrp: Num
  poUnitPrice: Num
  poLineValue: Num
  /** The line's values as READ from the PO (2026-11-05): what click-to-find looks for (poUnitPrice is with tax). */
  printed: { unitCost: Num; landingRate: Num; lineTotal: Num }
  pepCode: string
  /** The code the sale order is punched with: the _S code of a combo when our master has it, else pepCode. */
  punchCode: string
  /** A freebie (_F code, 2026-11-30): pepCode keeps _F (PO Overview), punched as punchCode at the PO's own token price. */
  freebie?: boolean
  skuName: string
  ourMrp: Num
  ourRate: Num
}

export type PoReviewIssue = {
  issueId: string
  type: string
  field: string | null
  lineNo: number | null
  details: string | null
  originalValues: Record<string, unknown> | null
  status: string
  canAccept: boolean
}

export type PoReviewDetail = {
  upload: {
    uploadId: string
    status: string
    channel: string | null
    source: string
    fileName: string
    emailFrom: string | null
    emailSubject: string | null
    receivedAt: string | null
  }
  po: {
    poNumber: string
    poDate: string
    expiryDate: string
    poType: string
    revised: boolean
    deliveryFacility: string
    shippingAddress: string
    pincode: string
    deliveryGstin: string
    totalQty: Num
    poValue: Num
    netAmount: Num
  }
  location: PoReviewLocation | null
  locationCandidates: PoReviewLocation[]
  /** Facility selection (2026-12-24): the channel's switch, our GSTIN on the PO, warehouses to pick from (switch on only). */
  facility?: { pickOn: boolean; billedGstin: string | null; options: { code: string; name: string | null }[] }
  lines: PoReviewLine[]
  totals: { poValue: Num; ourValue: Num; difference: Num }
  issues: PoReviewIssue[]
  warnings: { code: string; message: string }[]
  /** The channel's SKUs a line can be mapped to. */
  skuOptions: PoReviewSkuOption[]
  /** The latest approval round of this PO (e.g. returned to In Review by the system, with the reason). */
  lastSubmission: LastSubmission | null
  /** Short-lived download links (15 min); null when the file is not in S3. */
  files: {
    /** Opens in the browser tab. */
    poFile: string | null
    /** The same file, saved by the browser instead of opened. */
    poFileDownload: string | null
    poFileType: string | null
    processedJson: string | null
    uniwareCsv: string | null
  }
}

export type LastSubmission = {
  id: string
  type: string
  status: string
  submittedBy: string | null
  submittedAt: string
  decidedBy: string | null
  decidedAt: string | null
  remark: string | null
}

export type PoReviewSkuOption = {
  pepCode: string
  skuName: string | null
  channelSkuCode: string | null
  mrp: number | null
  rate: number | null
}

const one = (uploadId: string) => `${PO_REVIEW_ENDPOINT}/${encodeURIComponent(uploadId)}`

export function getPoReview(uploadId: string, signal?: AbortSignal) {
  return api<PoReviewDetail>(one(uploadId), { signal })
}

/* GET /po-review/:uploadId/file: the PO file's bytes, passed on from S3 by the backend (for the PDF viewer). */
export async function getPoFile(uploadId: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  let res: Response
  try {
    res = await fetch(apiUrl(`${one(uploadId)}/file`), { credentials: 'include', signal })
  } catch {
    throw new ApiError(0, ERROR_CODE.NETWORK, 'Cannot reach the server')
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => null))?.error
    throw new ApiError(res.status, err?.code ?? `HTTP_${res.status}`, err?.message ?? res.statusText, err?.details)
  }
  return res.arrayBuffer()
}

/*
 * POST /po-review/:uploadId/submit (2026-10-15, replaces /resubmit): corrections + accepts -> validated again -> must
 * pass completely -> pending_approval; an approver creates the PO on the Approvals page.
 */

export type LineCorrection = {
  lineNo: string; pepCode?: string; qty?: number; mrp?: number; rate?: number
  /** Price check (2026-10-30): a price / MRP mismatch decided by a click; updateMaster with a channel choice. */
  priceFrom?: PriceChoice; mrpFrom?: PriceChoice; updateMaster?: boolean
}

export type ResubmitBody = {
  location?: { detailsChannelId: string }
  lines?: LineCorrection[]
  accept?: { issueId: string; remark?: string }[]
  /** 2026-11-23: accept a PO total difference that only the price check choices bring up (needs remark) */
  acceptTotal?: boolean
  remark?: string
  /** Facility selection (2026-12-24): ship this PO from another warehouse. */
  facility?: { code: string; reason?: string; note?: string; updateMaster?: boolean }
}

export type SubmitResult = { status: string; submissionId: string }

/** details of a REVIEW_INCOMPLETE error: what is still failing after the corrections. */
export type StillOpen = { openIssues: { type: string; field: string; lineNo: number | null; message: string }[] }

export function submitPo(uploadId: string, body: ResubmitBody) {
  return api<SubmitResult>(`${one(uploadId)}/submit`, { method: 'POST', body: JSON.stringify(body) })
}

/* POST /po-review/:uploadId/reject: the reviewer rejects directly; the PO leaves the list (who / why kept). */
export function rejectPo(uploadId: string, remark: string) {
  return api<{ status: string; rejectedIssues: string[] }>(`${one(uploadId)}/reject`, { method: 'POST', body: JSON.stringify({ remark }) })
}

/* Create in Uniware (2026-11-09): POST /po-review/uniware-create queues the ticked POs; the states call gives the latest
   request of each + whether the button is switched on (UNIWARE_CREATE_ENABLED on the server). */
export interface UniwareCreateState {
  uploadId: string; saleOrderCode: string; status: UniwareCreateStatus; attempts: number; error: string | null
  items: number | null; orderValue: number | null; requestedAt: string; finishedAt: string | null
}
export function createInUniware(uploadIds: string[]) {
  return api<{ queued: string[]; refused: { uploadId: string; reason: string }[] }>(UNIWARE_ENDPOINT.CREATE, { method: 'POST', body: JSON.stringify({ uploadIds }) })
}
export function uniwareCreateStates(uploadIds: string[]) {
  /** csvLoses = bulk orders on a channel where a CSV line keeps only 1 unit. */
  return api<{ enabled: boolean; csvLoses: string[]; items: UniwareCreateState[] }>(UNIWARE_ENDPOINT.CREATE_STATES, { method: 'POST', body: JSON.stringify({ uploadIds }) })
}

/* POST /po-review/uniware-uploaded: mark POs uploaded into Uniware (or undo); they then show in PO Overview. */
export function markUniwareUploaded(uploadIds: string[], undo = false) {
  return api<{ changed: string[] }>(`${PO_REVIEW_ENDPOINT}/uniware-uploaded`, { method: 'POST', body: JSON.stringify({ uploadIds, undo }) })
}


/* POST /po-review/line-items (2026-10-26): every line of the ticked processed POs (DB lines + the PO's JSON in S3),
   for the line items CSV / Excel. Read only. */
type LineNum = number | '' | null
export interface LineItemRow {
  uploadId: string
  poNumber: string | null
  poDate: string | null
  channel: string | null
  location: string | null
  facility: string | null
  saleOrderCode: string | null
  processedAt: string | null
  srNo: string | null
  lineNo: LineNum
  pepSkuCode: string | null
  channelSkuCode: string | null
  ean: string | null
  skuName: string | null
  description: string | null
  brand: string | null
  hsn: string | null
  qty: number | null
  freeQty: LineNum
  channelMrp: LineNum
  ourMrp: number | null
  ourRate: number | null
  landingRate: LineNum
  unitCost: LineNum
  gstPercent: LineNum
  lineTotal: LineNum
  margin: LineNum
  gmv: number | null
  poValue: number | null
  /** True only when the PO was verified. */
  isVerified: boolean
  /** The PO's JSON could not be read from S3: only the DB columns are filled. */
  s3Missing: boolean
  /** 2026-12-17: Discontinued on the shared SKU list (a label only). */
  discontinued?: boolean
  // Finance verification file (2026-12-22): missing on an older backend
  uniwareCustomerCode?: string | null
  fromState?: string | null
  toState?: string | null
  /** GST % used for the split: our PEP SKU master's, else the PO line's. */
  taxPercent?: number | null
  cgst?: number | null; sgst?: number | null; igst?: number | null
  puWithTax?: number | null; puWithoutTax?: number | null
  poValueWithTax?: number | null; poValueWithoutTax?: number | null
  /** What could not be filled (state missing, GST unknown). */
  gaps?: string[]
}

/** The server takes LINE_ITEMS.MAX POs per call: more are asked in parts, one after another (no burst), joined in order. */
async function inParts<T>(uploadIds: string[], ask: (ids: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < uploadIds.length; i += LINE_ITEMS.MAX) out.push(...await ask(uploadIds.slice(i, i + LINE_ITEMS.MAX)))
  return out
}

export function getLineItems(uploadIds: string[]) {
  return inParts(uploadIds, (ids) => api<LineItemRow[]>(LINE_ITEMS.ENDPOINT, { method: 'POST', body: JSON.stringify({ uploadIds: ids }) }))
}


/* POST /po-review/recheck (2026-10-22): re-check every PO in review against today's master now; issues the master
   fixed close, POs with nothing left pass (sale order + CSV). The server also does it every 30 min and after a master
   load. */
export function recheckReview() {
  return api<{ checked: number; issuesClosed: number; completed: { uploadId: string; poNumber: string | null; saleOrder: string }[]; partly: number; failed: number }>(
    `${PO_REVIEW_ENDPOINT}/recheck`, { method: 'POST' },
  )
}

/* Rejected POs (2026-11-03): why it was rejected, and reopen it for review (POST_FG po-review-reopen.service). */
export type RejectionDetail = {
  uploadId: string; poNumber: string | null; channel: string | null; status: string
  rejection: { from: 'review' | 'approval'; by: string | null; byEmail: string | null; at: string | null; reason: string | null } | null
  rejectedIssues: { type: string; lineNo: number | null; field: string | null; details: string | null; values: Record<string, unknown> | null }[]
  reviewerFixes: {
    location: { from: string | null; to: string | null } | null
    lines: { lineNo: string; channelSku: string | null; description: string | null; changes: { field: string; from: unknown; to: unknown }[] }[]
  } | null
  reopens: { at: string; by: string | null; remark: string; rejectedReason: string | null }[]
}
export const getRejection = (uploadId: string, signal?: AbortSignal) => api<RejectionDetail>(`${one(uploadId)}/rejection`, { signal })
export const reopenPo = (uploadId: string, remark: string) =>
  api<{ status: string; openIssues: number }>(`${one(uploadId)}/reopen`, { method: 'POST', body: JSON.stringify({ remark }) })

/* POST /po-review/review-line-items (2026-11-03): lines of POs in review (as read) with each line's open issues. */
export type ReviewIssueText = { type: string; details: string | null }
export type ReviewLineItemRow = {
  uploadId: string; poNumber: string | null; poDate: string | null; channel: string | null; receivedAt: string | null
  lineNo: Num | null; channelSkuCode: string | null; ean: string | null; description: string | null; hsn: string | null
  qty: Num | null; freeQty: Num | null; channelMrp: Num | null; landingRate: Num | null; unitCost: Num | null; gstPercent: Num | null; lineTotal: Num | null
  issues: ReviewIssueText[]; poIssues: ReviewIssueText[]; s3Missing: boolean
}
export function getReviewLineItems(uploadIds: string[]) {
  return inParts(uploadIds, (ids) => api<ReviewLineItemRow[]>(LINE_ITEMS.REVIEW_ENDPOINT, { method: 'POST', body: JSON.stringify({ uploadIds: ids }) }))
}

/* Failed + Rejected, many at once (2026-11-04): Try again / Dismiss failed POs, Reopen rejected POs (1-50 per call). */
export type BulkEndedResult = { uploadId: string; result: 'queued' | 'done' | 'skipped'; reason: string }
export const bulkRetryFailed = (uploadIds: string[]) =>
  api<BulkEndedResult[]>(`${PO_REVIEW_ENDPOINT}/bulk-retry`, { method: 'POST', body: JSON.stringify({ uploadIds }) })
export const bulkDismissFailed = (uploadIds: string[], remark: string) =>
  api<BulkEndedResult[]>(`${PO_REVIEW_ENDPOINT}/bulk-dismiss`, { method: 'POST', body: JSON.stringify({ uploadIds, remark }) })
export const bulkReopenRejected = (uploadIds: string[], remark: string) =>
  api<BulkEndedResult[]>(`${PO_REVIEW_ENDPOINT}/bulk-reopen`, { method: 'POST', body: JSON.stringify({ uploadIds, remark }) })
/** Read again, no OCR (2026-11-04): POs in review / failed rebuilt from their stored OCR output with today's reader. */
export const bulkRereadUploads = (uploadIds: string[]) =>
  api<BulkEndedResult[]>(`${PO_REVIEW_ENDPOINT}/bulk-reread`, { method: 'POST', body: JSON.stringify({ uploadIds }) })
/*
 * Re-punch a processed PO's sale order (2026-11-03): GET /po-review/:id/repunch (the sale order now, the next code,
 * history), POST .../repunch/check (what the edits give, nothing saved), POST .../repunch (-> Approvals, kind repunch).
 */
export type RepunchLine = {
  lineNo: string; channelSkuCode: string; description: string; pepCode: string; punchCode: string; skuName: string
  qty: number | ''; rate: number | ''; mrp: number | ''; lineValue: number | ''; removed: boolean
}
export type RepunchIssue = { type: string; field: string | null; lineNo: string | null; message: string; canAccept: boolean; accepted: boolean }
export type RepunchResult = {
  location: PoReviewLocation | null
  /** The warehouse it ships from (2026-12-28). */
  shipFrom?: string | null
  lines: RepunchLine[]
  totals: { poValue: number | ''; ourValue: number | ''; difference: number | '' }
  issues: RepunchIssue[]
}
/** Cancel / re-punch of a sale order from POST FG (2026-12-16): the old code's Uniware cancel (uniware_cancels). */
export type SoRecord = {
  id: string; action: 'cancel' | 'repunch'; status: 'queued' | 'cancelling' | 'by_hand' | 'cancelled' | 'not_needed'
  how: 'api' | 'seen_in_uniware' | 'ticked_by_hand' | null; code: string; newCode: string | null; error: string | null
  requestedAt: string; cancelledAt: string | null
}
/** Settings > Sale orders (2026-12-16): Re-punch / Cancel on-off and whether each needs approval (B2B + bulk). */
export type SoSettingKey = 'repunchEnabled' | 'repunchApproval' | 'cancelEnabled' | 'cancelApproval' | 'notifyBell' | 'notifyEmail' | 'portalRequests' | 'autoCreateRepunch' | 'createEnabled'
export type SoSettings = Record<SoSettingKey, boolean> & {
  /** Create in Uniware (2026-12-31): why it is off; whether this server may create at all. */
  createReason: string | null; createOnServer: boolean
  updatedBy: string | null; updatedAt: string | null; history: { field: SoSettingKey; to: boolean; by: string; at: string; reason?: string }[]
}
/** Facility selection (2026-12-24): the per-channel switch. */
export type FacilityPickSettings = {
  channels: { channel: string; label: string; on: boolean }[]
  updatedBy: string | null; updatedAt: string | null
  history: { channel: string; to: boolean; by: string; at: string }[]
}
export const getFacilityPick = (signal?: AbortSignal) => api<FacilityPickSettings>(`${PO_REVIEW_ENDPOINT}/facility-pick/settings`, { signal })
export const saveFacilityPick = (channel: string, on: boolean) =>
  api<FacilityPickSettings>(`${PO_REVIEW_ENDPOINT}/facility-pick/settings`, { method: 'PUT', body: JSON.stringify({ channel, on }) })
/** A processed PO ships from another warehouse (CSV never downloaded / not in Uniware). */
export const editPoFacility = (uploadId: string, body: { facilityCode: string; reason: string; note?: string; updateMaster?: boolean }) =>
  api<{ uploadId: string; from: string | null; to: string; csvUrl: string; masterUpdated: boolean }>(
    `${PO_REVIEW_ENDPOINT}/${encodeURIComponent(uploadId)}/facility`, { method: 'POST', body: JSON.stringify(body) })
/** GET /po-review/:uploadId/panel (2026-12-24): the Processed PO side panel. */
export type PoPanel = {
  uploadId: string; status: string; channel: string | null; source: string; fileName: string
  po: { poUid: string; poNumber: string | null; saleOrderCode: string | null; location: string | null; locationCode: string | null; customerCode: string | null
    facility: string | null; masterFacility: string | null; poDate: string | null; units: number | null; brand: string | null } | null
  lines: { id: string; sku: string | null; name: string | null; channelSku: string | null; qty: number | null; value: number | null }[]
  uniware: Record<string, string | number | null> | null
  facilityEdit: { pickOn: boolean; lock: string | null; options: { code: string; name: string | null }[]; canUpdateMaster: boolean }
  timeline: { at: string; kind: string; title: string; detail: string | null; by: string | null }[]
}
export const getPoPanel = (uploadId: string, signal?: AbortSignal) => api<PoPanel>(`${PO_REVIEW_ENDPOINT}/${encodeURIComponent(uploadId)}/panel`, { signal })
export const getSoSettings = (signal?: AbortSignal) => api<SoSettings>(`${PO_REVIEW_ENDPOINT}/so-settings`, { signal })
export const saveSoSettings = (body: Partial<Record<SoSettingKey, boolean>> & { createReason?: string }) =>
  api<SoSettings>(`${PO_REVIEW_ENDPOINT}/so-settings`, { method: 'PUT', body: JSON.stringify(body) })
/** Re-punch v2 step 1 (2026-12-23): the order's stage in Uniware at the request (who approves) or why it is blocked. */
export type SoStageInfo = {
  source: 'live' | 'sync' | 'not_in_uniware'; readAt: string; soStatus: string | null
  packages: { code: string; status: string }[]; parts: SoPart[]; facility: string | null
}
export type RepunchView = RepunchResult & {
  settings?: SoSettings
  uploadId: string; poNumber: string | null; channel: string | null; fileName: string; fileType: string | null
  currentCode: string; nextCode: string; attempt: number; max: number
  blocked: { code: string; message: string } | null
  /** 2026-12-16: why a cancel is not possible now (null = it is); Uniware's last word; PO Overview cancel statuses; bulk = code only. */
  cancelBlocked: { code: string; message: string } | null
  uniware: { seen: boolean; status: string | null; cancelled: boolean; dispatched: boolean }
  cancelStatuses: string[]
  bulk: boolean
  /** A one-receiver bulk order's Uniware channel (null = cannot be changed here) + the ones to pick from (2026-12-31). */
  uniwareChannel?: string | null
  channelOptions?: string[]
  pendingSubmissionId: string | null
  reasons: { value: string; label: string }[]
  /** Re-punch v2: the cancel's own reason list + the order's stage now (null when blocked: `blocked` says why). */
  cancelReasons: { value: string; label: string }[]
  stage: { info: SoStageInfo; blocked: string | null } | null
  locations: PoReviewLocation[]
  skuOptions: PoReviewSkuOption[]
  /** Re-punch v2 step 3: the PO's other sale orders from POST FG records; the warehouse it is in now. */
  linked?: { uploadId: string; poNumber: string | null; saleOrderCode: string | null; facility: string | null; receiverNo: number | null; receiverName: string | null }[]
  facility?: string | null
  /** Active warehouses to ship from (empty for bulk). */
  facilityOptions?: { code: string; name: string | null }[]
  history: { submissionId: string; action?: 'cancel' | 'repunch'; status: string; fromCode: string; toCode: string; reason: string; note: string | null; by: string | null; at: string; decidedBy: string | null; decidedAt: string | null; remark: string | null }[]
}
export type RepunchChange = { field: string; from: unknown; to: unknown }
export type RepunchCheck = RepunchResult & {
  nextCode: string
  changes: { location: { from: string | null; to: string | null } | null; facility?: { from: string | null; to: string } | null; lines: { lineNo: string; channelSku: string | null; description: string | null; changes: RepunchChange[] }[]; removed: RepunchLine[] }
}
export type RepunchBody = {
  reason: string
  note: string
  location?: { detailsChannelId: string }
  facility?: { code: string }
  uniwareChannel?: string
  lines?: { lineNo: string; pepCode?: string; qty?: number; rate?: number; mrp?: number }[]
  removeLines?: string[]
  accept?: { type: string; lineNo: string | null; field: string | null; remark: string }[]
}
export const getRepunch = (uploadId: string, signal?: AbortSignal) => api<RepunchView>(`${one(uploadId)}/repunch`, { signal })
export const checkRepunch = (uploadId: string, body: RepunchBody) =>
  api<RepunchCheck>(`${one(uploadId)}/repunch/check`, { method: 'POST', body: JSON.stringify(body) })
export const requestRepunch = (uploadId: string, body: RepunchBody) =>
  api<{ status: string; submissionId: string; nextCode: string; direct?: boolean; saleOrderCode?: string }>(`${one(uploadId)}/repunch`, { method: 'POST', body: JSON.stringify(body) })
/** POST /po-review/:id/cancel (2026-12-16): ask to cancel the sale order with a PO Overview cancel status -> Approvals. */
export const requestSoCancel = (uploadId: string, body: { status: string; reason: string; note: string }) =>
  api<{ status: string; submissionId: string; direct?: boolean; saleOrderCode?: string }>(`${one(uploadId)}/cancel`, { method: 'POST', body: JSON.stringify(body) })
/** POST /po-review/so-cancels/:id/cancelled-by-hand: the old code was cancelled in Uniware by hand (COPT / admin / developer). */
export const soCancelledByHand = (id: string) =>
  api<{ id: string; saleOrderCode: string; newCode: string | null; status: string }>(`${PO_REVIEW_ENDPOINT}/so-cancels/${encodeURIComponent(id)}/cancelled-by-hand`, { method: 'POST' })
