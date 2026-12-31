import { api, apiWithMeta } from './client'
import { APPROVAL_BULK, APPROVALS_ENDPOINT, APPROVALS_PUTBACK, APPROVALS_PAGE_SIZE, APPROVAL_BULK_RESULT, MARGIN_ENDPOINT, TRANSFER_REQUEST_ENDPOINT, type ApprovalKind, type ApprovalStatus } from '../constants/poReview'
import type { PoReviewDetail, SoStageInfo } from './poReview'
import type { SoPart } from '../constants/poReview'

/** Re-punch v2 step 1 (2026-12-23): the stage at the request + each approver part. */
export type SoApproval = {
  stage: SoStageInfo; reason: string | null; reasonLabel: string | null
  parts: { part: SoPart; status: 'pending' | 'approved'; byId: number | null; by: string | null; at: string | null; remark: string | null }[]
  /** Step 2: asked from the Bulk portal; when the 24 h reminder went out. */
  portal?: boolean; remindedAt?: string | null
  /** Step 3: approved after picking started = the warehouse puts the stock back and ticks it. */
  putback?: { facility: string | null; packages: string[]; doneById: number | null; doneBy: string | null; doneAt: string | null } | null
}

/* Approvals page: PO reviews submitted for approval (POST_FG routes/approvals.routes.ts, 2026-10-15). */

export type ApprovalPerson = { name: string | null; email: string | null }

export type ApprovalItem = {
  id: string
  uploadId: string
  status: ApprovalStatus | 'returned'
  poNumber: string | null
  channel: string | null
  fileName: string | null
  submittedBy: ApprovalPerson
  submittedAt: string
  submitRemark: string | null
  /** From review, or it updates the master too (2026-11-02). */
  kind: ApprovalKind
  /** The errors the reviewer resolved, per issue type. */
  fixedIssues: { type: string; fixed: number; accepted: number }[]
  /** Price check lines that change the master on approval. */
  masterUpdates: number
  /** Submitted after a reopen from Rejected (2026-11-03): the tag + the rejection it undid. */
  reopened: { rejectedReason: string | null; rejectedFrom: string | null } | null
  /** Re-punch requests (2026-11-03): old -> new sale order code and why; null for the others. */
  repunch?: { fromCode: string; toCode: string; reason: string; note: string | null; codeOnly: boolean; removedLines: number } | null
  /** Cancel of the sale order (2026-12-16): the code, the PO Overview cancel status, note, Uniware's last status. */
  cancel?: { fromCode: string; status: string; note: string | null; uniwareStatus: string | null; reason?: string | null; reasonLabel?: string | null } | null
  /** Cancel / re-punch (re-punch v2): stage + parts (null = older request or a PO review); myParts = parts I may decide (list only). */
  soApproval?: SoApproval | null
  myParts?: SoPart[]
  /** Step 3: may I tick the put back of picked stock (list only). */
  canPutback?: boolean
  issueCount: number
  changeCount: number
  decidedBy: ApprovalPerson | null
  decidedAt: string | null
  decisionRemark: string | null
  saleOrderCode: string | null
  poUid: string | null
}

export type ReviewFixes = {
  location: { from: string | null; to: string | null } | null
  /** Ships from another warehouse than before (facility selection / re-punch). */
  facility?: { from: string | null; to: string; reasonLabel: string; note: string | null } | null
  lines: { lineNo: string; channelSku: string | null; description: string | null; changes: { field: string; from: unknown; to: unknown }[] }[]
  issues: { issueId: string; type: string; lineNo: string | null; field: string | null; message: string | null; how: 'fixed' | 'accepted'; remark: string | null }[]
  /** Price check (2026-10-30): per decided line + field, ours or the channel's, and whether the master changes. */
  choices?: { lineNo: string; channelSku: string | null; description: string | null; field: string; from: string; ours: number; channel: number; updateMaster: boolean }[]
  /** Cancel of the sale order (2026-12-16). */
  cancel?: { status: string; note: string | null; fromCode: string; fromPoUid: string; uniwareStatus: string | null }
  /** Re-punch of a processed PO's sale order (2026-11-03). */
  repunch?: {
    reason: string; reasonLabel: string; note: string | null; fromCode: string; toCode: string; attempt: number; fromPoUid: string
    removedLines: { lineNo: string; channelSku: string | null; description: string | null }[]; codeOnly: boolean
    /** Re-punch v2 step 2: a bulk order's lines lowered / removed (asked from the Bulk portal); to null = removed. */
    bulkChange?: { lineNo: number; pepCode: string; from: number; to: number | null }[]
    /** 2026-12-31: a bulk order's Uniware channel old -> new. */
    channelChange?: { from: string; to: string }
    /** Re-punch v2 step 3: only the warehouse changes on an order still CREATED = same code moved in Uniware. */
    switchFacility?: { from: string; to: string; result?: 'switched' | 'fallback'; why?: string | null; at?: string }
  }
}

export type ApprovalDetail = ApprovalItem & { fixes: ReviewFixes | null; review: PoReviewDetail }

export type ApprovalListMeta = {
  page: number; pageSize: number; total: number; counts: Partial<Record<string, number>>; canDecide: boolean
  /** May decide at least one listed sale order cancel / re-punch part (re-punch v2: by the order's stage). */
  canDecideSo?: boolean
  /** The Filters panel's choices for this tab. */
  filterOptions?: { channels: string[]; submitters: { email: string; name: string | null }[] }
}

/** The list's filters as query values (APPROVAL_FILTER keys; lists are sent comma-separated = any of them). */
export type ApprovalFilters = Partial<Record<string, string | string[]>>

export const listApprovals = (status: ApprovalStatus, q: string, filters: ApprovalFilters = {}, signal?: AbortSignal, page = 1) => {
  // page (2026-12-01, audit K3): the tabs page through the server's total (was the newest APPROVALS_PAGE_SIZE only)
  const p = new URLSearchParams({ status, pageSize: String(APPROVALS_PAGE_SIZE), page: String(page) })
  if (q.trim()) p.set('q', q.trim())
  for (const [k, v] of Object.entries(filters)) {
    const s = Array.isArray(v) ? v.join(',') : v
    if (s) p.set(k, s)
  }
  return apiWithMeta<ApprovalItem[], ApprovalListMeta>(`${APPROVALS_ENDPOINT}?${p}`, { signal })
}

export type BulkResult = (typeof APPROVAL_BULK_RESULT)[keyof typeof APPROVAL_BULK_RESULT]
export type BulkItemResult = { id: string; poNumber: string | null; channel: string | null; result: BulkResult; saleOrderCode?: string; message?: string }

/** Approve several (2026-11-02); confirmMasterUpdates after the person saw the master-update warning. */
export const bulkApprove = (ids: string[], opts: { remark?: string; confirmMasterUpdates?: boolean } = {}) =>
  api<BulkItemResult[]>(APPROVAL_BULK.APPROVE, { method: 'POST', body: JSON.stringify({ ids, ...opts }) })

export const bulkReject = (ids: string[], remark: string) =>
  api<BulkItemResult[]>(APPROVAL_BULK.REJECT, { method: 'POST', body: JSON.stringify({ ids, remark }) })

/** Just the number of PO reviews waiting for an approver (the sidebar badge). */
export const countPendingApprovals = (signal?: AbortSignal) =>
  apiWithMeta<ApprovalItem[], ApprovalListMeta>(`${APPROVALS_ENDPOINT}?status=pending&pageSize=1`, { signal }).then((r) => r.meta.counts.pending ?? 0)

export const getApproval = (id: string, signal?: AbortSignal) => api<ApprovalDetail>(`${APPROVALS_ENDPOINT}/${encodeURIComponent(id)}`, { signal })

export const approveSubmission = (id: string, remark?: string) =>
  api<{ status: string; poUid: string; saleOrderCode: string; uniwareCsv: string; waitingFor?: SoPart[] }>(`${APPROVALS_ENDPOINT}/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
    body: JSON.stringify(remark ? { remark } : {}),
  })

export const putbackDone = (id: string) =>
  api<{ submissionId: string; doneAt: string; doneBy: string }>(APPROVALS_PUTBACK(id), { method: 'POST', body: '{}' })

export const rejectSubmission = (id: string, remark: string) =>
  api<{ status: string }>(`${APPROVALS_ENDPOINT}/${encodeURIComponent(id)}/reject`, { method: 'POST', body: JSON.stringify({ remark }) })

/* Margin changes (2026-11-06; backend modules/masters/margin-approval.service.ts): a change to a channel SKU's margin % /
 * rate = Operations Manager (layer 1) then Admin (layer 2); a new channel SKU = ONE approval (layer 1, 2026-11-10). */
export type MarginPerson = { id: number; name: string; email: string }
export type MarginStatus = 'pending_l1' | 'pending_l2' | 'applied' | 'rejected'
export type MarginRequest = {
  id: string; kind: 'edit' | 'add'; source: 'masters' | 'price_check'; status: MarginStatus; channelSkuId: string | null
  /** 1 = new channel SKU (the first approval adds it), 2 = change to an existing row. */
  approvalsNeeded: 1 | 2
  channel: string; channelCode: string; pepCode: string
  oldMarginPercent: number | null; newMarginPercent: number | null; oldRate: number | null; newRate: number | null
  row: Record<string, unknown> | null; remark: string | null
  requestedBy: MarginPerson | null; requestedAt: string
  l1: { by: MarginPerson | null; at: string; remark: string | null } | null
  l2: { by: MarginPerson | null; at: string; remark: string | null } | null
  rejected: { by: MarginPerson | null; at: string; reason: string | null } | null
  canDecide: boolean; whyNot: string | null
}
export type MarginList = { items: MarginRequest[]; counts: { waitingL1: number; waitingL2: number; open: number } }
const MARGIN = MARGIN_ENDPOINT
export const listMarginRequests = (status: 'open' | 'applied' | 'rejected', signal?: AbortSignal) => api<MarginList>(`${MARGIN}?status=${status}`, { signal })
export const approveMarginRequest = (id: string, remark?: string) =>
  api<MarginRequest>(`${MARGIN}/${encodeURIComponent(id)}/approve`, { method: 'POST', body: JSON.stringify(remark ? { remark } : {}) })
export const rejectMarginRequest = (id: string, remark: string) =>
  api<MarginRequest>(`${MARGIN}/${encodeURIComponent(id)}/reject`, { method: 'POST', body: JSON.stringify({ remark }) })

/** Approvals > Transfers (2026-12-28): Open PO Working transfers waiting for Planning. */
export type TransferRequestStatus = 'open' | 'created' | 'rejected'
export interface TransferRequest {
  id: number; from: string; to: string; sameCity: boolean; skus: { sku: string; productName: string | null; qty: number; pos: number }[]; units: number; valueSaved: number
  status: string; error: string | null; requestedBy: string | null; requestedAt: string; decidedBy: string | null; decidedAt: string | null; remark: string | null
  transferCode: string | null; reference: string | null; canDecide: boolean; whyNot: string | null
}
export const listTransferRequests = (status: TransferRequestStatus, signal?: AbortSignal) =>
  api<{ items: TransferRequest[]; open: number }>(`${TRANSFER_REQUEST_ENDPOINT}?status=${status}`, { signal })
export const approveTransferRequest = (id: number, remark: string) =>
  api<TransferRequest>(`${TRANSFER_REQUEST_ENDPOINT}/${id}/approve`, { method: 'POST', body: JSON.stringify({ remark }) })
export const rejectTransferRequest = (id: number, remark: string) =>
  api<TransferRequest>(`${TRANSFER_REQUEST_ENDPOINT}/${id}/reject`, { method: 'POST', body: JSON.stringify({ remark }) })
