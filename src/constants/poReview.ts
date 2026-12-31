/* PO review API (POST_FG GET /po-review): statuses, limits and how the screens show its values. */

export const PO_REVIEW_ENDPOINT = '/po-review'
/** The PO's original file, streamed from S3 (opens in a browser tab: PDF, sheet, an API's JSON). */
export const PO_FILE_PATH = (uploadId: string) => `${PO_REVIEW_ENDPOINT}/${encodeURIComponent(uploadId)}/file`

/** po_uploads.status values the screens ask for. */
export const PO_STATUS = {
  NEEDS_REVIEW: 'needs_review',
  COMPLETED: 'completed',
  REJECTED: 'rejected',
  FAILED: 'failed',
  /** Submitted for approval (Approvals page). */
  PENDING_APPROVAL: 'pending_approval',
} as const

/**
 * Rejected & Failed tab (2026-11-02, user): the tag of a failed PO = the pipeline step that failed (POST_FG
 * PIPELINE_STEP, kept in po_uploads.error_details.step).
 */
export const FAIL_STEP_LABEL: Record<string, string> = {
  ocr: 'OCR failed',
  processing: 'Reading failed',
  save_po: 'Saving the PO failed',
  uniware_csv: 'Uniware CSV failed',
  release: 'Held PO not found',
}
export const FAIL_STEP_HINT: Record<string, string> = {
  ocr: 'The PO file could not be read (OCR / download of the PO file). Upload it again from Manual Upload, or ask to re-run it.',
  processing: 'The PO was read but could not be turned into the PO format (an unknown layout or a missing field).',
  save_po: 'Every check passed but saving the PO rows failed; it can be re-run.',
  uniware_csv: 'The PO is saved; only the Uniware CSV (S3) failed; it can be re-run.',
  release: 'A PO held by PO intake was released but its stored files were gone.',
}
export const REJECTED_FROM_LABEL: Record<'review' | 'approval', string> = { review: 'PO review (reviewer)', approval: 'Approvals (approver)' }
export const ENDED_TEXT = {
  TAB: 'Rejected & Failed',
  REJECTED: 'Rejected',
  FAILED: 'Failed',
  REJECTED_SUB: 'POs rejected by a reviewer (PO review) or an approver (Approvals): no PO and no sale order were made; their files are kept.',
  FAILED_SUB: 'POs the system could not finish, with the step that failed and why. Nothing was sent anywhere.',
  NO_REASON: 'no reason saved',
  OPEN_HINT: 'Click a rejected PO to see why it was rejected and reopen it for review.',
  WHY_TITLE: 'Why it was rejected',
  ERRORS_TITLE: 'Errors rejected with it',
  FIXES_TITLE: 'What the reviewer had changed (rejected by the approver)',
  REOPENS_TITLE: 'Reopened before',
  REOPEN: 'Reopen for review',
  REOPEN_HINT: 'It goes back to In Review: the checks run again against today\'s masters, then fix it there and submit it for approval (tagged Reopened).',
  REOPEN_REMARK: 'Why are you reopening it? (required)',
  REOPENED: (po: string, n: number) => `PO ${po} reopened: it is in In Review with ${n} issue(s) to check.`,
  TAG: 'Reopened',
} as const

/** The backend's largest page; the lists load every PO in pages of this size. */
export const PO_REVIEW_MAX_PAGE_SIZE = 500
/** Most pages one list load reads (500 x 40 = 20,000 POs), so a runaway loop can never hang the screen. */
export const PO_REVIEW_MAX_PAGES = 40

/** Rows per page on the Processed and In Review tables (user, 2026-10-26). */
export const LIST_PAGE_SIZE = 50

/** Processed tab (2026-10-26): every PO by default; the date range is in the Filters panel. */
export const PROCESSED_FILTER = {
  FROM: 'Processed from',
  TO: 'Processed to',
  NONE: 'No processed POs yet.',
} as const

/**
 * Processed + In Review lists (2026-10-29, user): Newest / Oldest first from the PO Date and Processed At headers (no
 * date ranges), and "Sort by" Channel in the Filters panel (all POs of a channel together, A-Z; the header's order, else
 * the list's own, inside each channel).
 */
export const LIST_FILTER = {
  /** The PO Date column, and its one from - to range field in the Filters panel (Processed + In Review, 2026-11-03). */
  PO_DATE: 'PO Date',
  PROCESSED_AT: 'Processed At',
  SORT: 'Sort by',
  SORT_CHANNEL: 'Channel (grouped, A–Z)',
  /** What '' means on each tab (the server's order). */
  SORT_DEFAULT_PROCESSED: 'Newest processed first',
  SORT_DEFAULT_REVIEW: 'Oldest first (as they came in)',
  /** The chip of a header sort. */
  DATE_SORT: 'Sorted',
  DATE_SORT_OPTIONS: [
    { value: 'poDate:newest', label: 'PO Date, newest first' }, { value: 'poDate:oldest', label: 'PO Date, oldest first' },
    { value: 'processedAt:newest', label: 'Processed At, newest first' }, { value: 'processedAt:oldest', label: 'Processed At, oldest first' },
  ],
} as const
export const LIST_SORT = { CHANNEL: 'channel' } as const

/**
 * Processed loads a window of days from the server (2026-12-09, user: "pull only what is needed"): was every processed PO
 * (~3,000 on prod, growing). POs not yet uploaded into Uniware always come, whatever the window (server rule). A PO Date
 * filter older than the window widens it by itself; a search goes to the server across all dates and any other filter
 * loads all dates (user, 2026-12-09: "search / filter on all the data").
 */
export const PROCESSED_WINDOW = {
  OPTIONS: [{ key: '7', label: '7 days', days: 7 }, { key: '30', label: '30 days', days: 30 }, { key: '90', label: '90 days', days: 90 }, { key: 'all', label: 'All', days: 0 }],
  DEFAULT: '7',
  ALL: 'all',
  LABEL: 'Processed in the last',
  NOTE: 'Older POs not yet in Uniware are always listed.',
  WIDENED: (from: string) => `Widened to ${from} for the PO Date filter.`,
  /** A search goes to the server across all dates (PO number, sale order, file, channel, ingest ID). */
  SEARCHING_ALL: 'Search: all dates.',
  /** Any other filter (Channel, Brand, Source, Uniware, Check, In Uniware) = all dates, so counts are right. */
  FILTERS_ALL: 'Filters on: all dates.',
  /** Wait after the last key before asking the server. */
  SEARCH_DEBOUNCE_MS: 400,
} as const
export type ProcessedWindow = (typeof PROCESSED_WINDOW.OPTIONS)[number]['key']

/** Dates and times are shown in Indian time. */
export const DISPLAY_TIME_ZONE = 'Asia/Kolkata'

/** po_uploads.source -> the label the design uses. */
export const SOURCE_LABELS: Record<string, 'API' | 'Webhook' | 'Email' | 'Manual' | 'Bulk order'> = {
  api: 'API',
  email: 'Email',
  manual: 'Manual',
  /** 2026-11-12: a Bulk Orders portal order our team turned into a sale order (no Verify step). */
  bulk: 'Bulk order',
}

/** po_issues.status */
export const ISSUE_STATUS = { OPEN: 'open' } as const

/** An accepted Address Mismatch needs a remark (backend REMARK_REQUIRED_ISSUE_TYPES, 2026-11-06). */
/** Facility selection (2026-12-24, PRD): ship a PO from another warehouse than its location's master one. */
export const FACILITY_REASONS: Record<string, string> = {
  wrong_master: 'The master maps this location to the wrong warehouse',
  billed_other: 'The PO is billed / shipped from another warehouse',
  stock_elsewhere: 'The stock is in another warehouse',
  channel_asked: 'The channel asked for another warehouse',
  other: 'Other',
}
export const FACILITY_TEXT = {
  LABEL: 'Ship from (facility)',
  MASTER_MARK: ' (master)',
  MASTER: (code: string) => `Master: ${code}`,
  BILLED: (gstin: string) => `PO billed / shipped from GSTIN ${gstin}`,
  DIFFERS: (from: string, to: string) => `This PO ships from ${to} instead of ${from} (this PO only)`,
  REASON: 'Why',
  PICK_REASON: 'Pick the reason…',
  NOTE: 'Note',
  NOTE_PH: 'Optional (required for Other)',
  UPDATE_MASTER: 'Also update the channel master for this location',
  UPDATE_MASTER_SUB: 'Next POs of this location ship from here too (in review: applied when the PO is approved)',
  MASTER_ROLE_ONLY: 'Only an Operations Manager, admin or developer can update the master here',
  REASON_NEEDED: 'Pick why the PO ships from another warehouse',
  SETTINGS_TITLE: 'Pick the facility on each PO',
  SETTINGS_SUB: 'Per channel. On = the reviewer may ship a PO from another warehouse than its location\'s master one (with a reason), and a processed PO\'s warehouse may change until its CSV is downloaded or it is sent to Uniware. For Flipkart Qcom it also checks the warehouse printed on the PO (Shipped From GSTIN). Off = nothing changes.',
  LAST_CHANGE: (by: string, at: string) => `Last change by ${by} on ${at}`,
}

/** Processed PO side panel (PRD pieces 4 + 9, 2026-12-24). */
export const PO_PANEL_TEXT = {
  TITLE: (po: string, channel: string) => `PO ${po} · ${channel}`,
  SUB: (code: string) => `Sale order ${code}`,
  LOADING: 'Loading…',
  LOCATION: 'Location', CUSTOMER: 'Customer code', FACILITY: 'Ships from', MASTER_FACILITY: 'Master warehouse', PO_DATE: 'PO date', UNITS: 'Units',
  FILE: 'Original file:',
  EDIT_TITLE: 'Edit facility',
  LOCKED: (why: string) => `The warehouse cannot change here: ${why}.`,
  REPUNCH: 'Re-punch for wrong facility',
  SAVE: 'Save facility',
  SAVED: (po: string, from: string, to: string) => `PO ${po}: ships from ${to} now (was ${from}); a new CSV was made`,
  LINES: (n: number) => `Lines (${n})`, SKU: 'SKU', NAME: 'Name', QTY: 'Qty', VALUE: 'Value',
  UNIWARE: 'Uniware (last read by POST FG)', NO_UNIWARE: 'Not read from Uniware yet',
  TIMELINE: 'Timeline', NO_EVENTS: 'Nothing yet',
  COLUMN_FACILITY: 'Facility',
}

export const ADDRESS_REMARK = 'Write a remark: why ship from another warehouse than the PO is billed to'

/** po_issues.issue_type -> what the reviewer reads. */
export const ISSUE_LABELS: Record<string, string> = {
  OCR_ISSUE: 'OCR problem',
  DUPLICATE_PO: 'Duplicate PO',
  LOCATION_NOT_MAPPED: 'Location not mapped',
  SKU_NOT_MAPPED: 'SKU not mapped',
  PRICE_MISMATCH: 'Price mismatch',
  MRP_MISMATCH: 'MRP mismatch',
  QTY_MISMATCH: 'Qty mismatch',
  TOTAL_MISMATCH: 'Total mismatch',
  PO_EXPIRED: 'PO expired',
  OTHER: 'Other',
  // billed to one of our warehouses (its GSTIN), location mapped to another (2026-11-06)
  ADDRESS_MISMATCH: 'Address Mismatch',
}

/** po_issues.field_name of header issues -> the review panel field they belong to. */
export const ISSUE_FIELD = {
  DELIVERY_LOCATION: 'delivery_location',
  PO_NUMBER: 'po_number',
  EXPIRY_DATE: 'expiry_date',
  PO_TYPE: 'po_type',
  PO_VALUE: 'po_value',
} as const

/** Error codes the review panel acts on (POST_FG constants/errors.ts). */
export const REVIEW_ERROR = {
  /** Corrections sent, but issues are still open: details.openIssues lists them. */
  INCOMPLETE: 'REVIEW_INCOMPLETE',
  /** Someone else already resubmitted or rejected this PO. */
  NOT_IN_REVIEW: 'UPLOAD_NOT_IN_REVIEW',
} as const

/**
 * File types the in-app viewer shows (components/FileViewer, 2026-10-21, user: view every file without downloading).
 * SHEET is read by SheetJS 0.20.3 (vendor/xlsx-0.20.3.tgz), which goes by the bytes, so a CSV saved as ".XLS" still
 * opens. JSON is shown as tables (CSV-like). The rest are offered as a download.
 */
export const PREVIEW_TYPES = {
  PDF: ['pdf'],
  SHEET: ['xlsx', 'xlsm', 'xlsb', 'xls', 'csv', 'tsv', 'ods'],
  JSON: ['json'],
  HTML: ['html', 'htm'],
  IMAGE: ['png', 'jpg', 'jpeg', 'gif', 'webp'],
  TEXT: ['txt', 'xml', 'log', 'eml'],
} as const

/** Sheet / JSON tables: at most this many rows and columns are drawn (the rest are counted, not shown). */
export const FILE_VIEWER = { MAX_ROWS: 2000, MAX_COLS: 100, DETAILS: 'Details', RAW: 'Raw JSON' } as const

/** In-app file viewer texts. */
export const FILE_VIEWER_TEXT = {
  IMAGE_FULL: 'Click to zoom in (move the mouse to look around)',
  IMAGE_FIT: 'Click to zoom out',
  LOADING: 'Loading the file…',
  FAILED: 'Could not read this file here. Download it to view it.',
  EMPTY: 'This sheet is empty.',
  NO_MATCH: 'No rows match.',
  FIND: 'Find in this table…',
  CAPPED: (shown: number, total: number) => `Showing the first ${shown.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} rows.`,
  ROWS: (n: number) => `${n.toLocaleString('en-IN')} row${n === 1 ? '' : 's'}`,
  SAVE_CSV: 'Download this table as CSV',
  DOWNLOAD: 'Download the original file',
  OPEN_TAB: 'Open in a new tab',
  CLOSE: 'Close (Esc)',
  CHILD_ROWS: (n: number) => `${n} row${n === 1 ? '' : 's'} →`,
  FIND_PDF: 'Find in this PDF…',
  FIND_TEXT: 'Find in this file…',
  FIND_IMAGE: 'Images cannot be searched',
  PDF_NO_TEXT: 'No text to search (scanned PDF)',
  SEARCHING: 'Searching…',
  NO_MATCHES: 'No matches',
  MATCH: (n: number, total: number) => `${n} of ${total}`,
  PREV: 'Previous match (Shift+Enter)',
  NEXT: 'Next match (Enter)',
} as const

/**
 * The page-by-page PDF viewer: zoom steps are multiples of "fit to width" (1 = the page fills the box's width);
 * padding is the gap in px around the page.
 */
export const PDF_VIEWER = { ZOOM_STEPS: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4], FIT: 1, PADDING: 16 } as const

/** The full-screen "View" opens PDFs at 50% of fit-to-width, so the whole page shows at once (user, 2026-10-21). */
export const FULL_SCREEN_PDF_ZOOM = 0.5
/** A bulk order document in its window (2026-11-13): a whole A4 page shows at once. */
export const DOCUMENT_PDF_ZOOM = 0.75
/** An image click zooms it this much in place (2026-11-13: full size was far too big); the window leaves after this many ms. */
export const IMAGE_ZOOM = 1.8
export const DIALOG_OUT_MS = 180

/** Search in the viewer: waits this long after the last key before searching. */
export const FIND_DEBOUNCE_MS = 250

/** Review panel texts. */
export const REVIEW_TEXT = {
  INTRO: 'Check the parsed fields against the original, resolve every issue and fill every field, then submit it for approval.',
  VIEW_ONLY: 'View only: ask an admin for editor access to submit or reject POs.',
  SUBMIT: 'Submit for approval',
  REJECT: 'Reject PO',
  /** Under a line's Qty / MRP / Rate box: the PO's own value, click = find it on the PO + copy (2026-11-05). */
  ON_PO: 'on PO',
  /** After the PO's printed price when the channel prints it BEFORE GST (Nykaa, Reliance ...; 2026-11-23): how it
   *  becomes the with-GST price compared with ours, e.g. "on PO 247.31 + 18% GST = 291.83". */
  PLUS_GST: (pct: number, withGst: string) => `+ ${pct}% GST = ${withGst}`,
  PLUS_GST_TIP: 'The channel prints this price before GST; ours is with GST, so the PO price + GST is what is compared',
  /** Combos / gift kits / M_Tools go to Uniware with their _S code when our master has it (2026-10-30). */
  PUNCHED_AS: (code: string) => `Punched as ${code}`,
  FREEBIE_PUNCHED_AS: (code: string) => `Freebie · punched as ${code}`,
  FREEBIE_TIP: 'Free item (_F code): PO Overview shows the _F code so the warehouse stickers it; Uniware gets the code without _F at the PO price',
  PUNCHED_AS_TIP: 'Combos, gift kits and M_Tools are punched in Uniware with their _S code (sale order CSV + PO Overview)',
  REJECT_PROMPT: 'Why is this PO rejected? (required, kept with the PO)',
  REMARK: 'Remark (optional, kept with the PO)',
  DUPLICATE_ONLY_REJECT: 'A duplicate PO can only be rejected.',
  NO_FILE: 'The PO file is not in S3.',
  NO_PREVIEW: 'This file type cannot be shown here. Download it to view it.',
  PDF_LOADING: 'Loading the PO file…',
  PDF_FAILED: 'Could not show the PO file here. Open it in a new tab or download it.',
  SUBMITTED: (po: string) => `PO ${po} sent for approval: it is now on the Approvals page.`,
  RETURNED: (at: string, reason: string) => `Sent back to review by the system on ${at}: ${reason}`,
  RESOLVED: 'Resolved',
  GONE: 'Someone else has just submitted or rejected this PO: it is no longer in review. Close this panel.',
  TO_RESOLVE: 'To resolve',
  REJECTED: (po: string) => `PO ${po} rejected.`,
} as const

/** Issue types that can only be rejected (never corrected or accepted). */
export const REJECT_ONLY_ISSUES = ['DUPLICATE_PO']
/** Price check (2026-10-30): decided by a click in the review panel (ours / the channel's). */
export const PRICE_ISSUES = { PRICE_MISMATCH: 'price', MRP_MISMATCH: 'mrp' } as Record<string, 'price' | 'mrp'>

/* ---- Approvals page: PO reviews waiting for an approver (2026-10-15) ---- */

export const APPROVALS_ENDPOINT = '/approvals/po-reviews'
/** Re-punch v2 step 3: the Warehouse Manager ticks the put back of picked stock. */
export const APPROVALS_PUTBACK = (id: string) => `${APPROVALS_ENDPOINT}/${encodeURIComponent(id)}/putback-done`

/** Margin changes, two-layer approval (2026-11-06): Operations Manager (layer 1), then Admin (layer 2). */
export const MARGIN_ENDPOINT = '/approvals/margin-changes'
export const APPROVALS_VIEW = { PO: 'po', MARGIN: 'margin', TRANSFER: 'transfer' } as const
export type ApprovalsView = (typeof APPROVALS_VIEW)[keyof typeof APPROVALS_VIEW]
export const MARGIN_TABS: { key: 'open' | 'applied' | 'rejected'; label: string }[] = [
  { key: 'open', label: 'Waiting' }, { key: 'applied', label: 'Applied' }, { key: 'rejected', label: 'Rejected' },
]
/**
 * Status in plain words (user 2026-11-12: no "layer 1 / layer 2" on screen). A new channel SKU has one approval
 * ("Waiting for approval", also an old add still at pending_l2); a change has two steps (Operations Manager, then Admin).
 */
export const marginStatusLabel = (status: string, approvalsNeeded: number): string => {
  if (status === 'applied') return approvalsNeeded === 1 ? 'Added' : 'Applied'
  if (status === 'rejected') return 'Rejected'
  if (approvalsNeeded === 1) return 'Waiting for approval'
  return status === 'pending_l2' ? 'Waiting for Admin (step 2 of 2)' : 'Waiting for Operations Manager (step 1 of 2)'
}
export const MARGIN_TEXT = {
  VIEW_PO: 'PO reviews',
  VIEW_MARGIN: 'Margin changes',
  SUB: 'A new channel SKU needs one approval (Operations Manager or Admin): it is added at once. A margin % / rate change on an existing SKU needs two: Operations Manager first, then Admin; nothing changes in the master until both approve.',
  EMPTY: 'Nothing here.',
  KIND: { edit: 'Margin / rate change', add: 'New channel SKU' } as Record<string, string>,
  SOURCE: { masters: 'Masters page', price_check: 'Price check (PO approval)' } as Record<string, string>,
  APPROVE_L1: 'Approve (step 1 of 2)',
  APPROVE_L2: 'Final approval: apply to master',
  APPROVE_ADD: 'Approve and add',
  /** History lines of a card. */
  APPROVED_BY: 'Approved by',
  STEP1_BY: 'Step 1 (Operations Manager) approved by',
  STEP2_BY: 'Final approval (Admin) by',
  /** Waiting tab summary, counted from the cards shown. */
  WAITING_SUMMARY: (adds: number, step1: number, step2: number) =>
    `${adds} new SKU${adds === 1 ? '' : 's'} waiting for approval · ${step1} change${step1 === 1 ? '' : 's'} waiting for Operations Manager · ${step2} waiting for Admin`,
  NEEDS: { 1: '1 approval', 2: '2 approvals' } as Record<number, string>,
  REJECT: 'Reject',
  REMARK: 'Remark (required to reject)',
  REMARK_NEEDED: 'Write why it is rejected',
  APPROVED_L1: (id: string) => `Request #${id} approved (step 1 of 2): now waiting for an Admin's final approval.`,
  APPLIED: (id: string) => `Request #${id} finally approved and applied to the master.`,
  ADDED: (id: string) => `Request #${id} approved: the channel SKU is added to the master.`,
  REJECTED: (id: string) => `Request #${id} rejected.`,
} as const

/** po_review_submissions.status shown as the page's tabs. */
export const APPROVAL_STATUS = { PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected' } as const
export type ApprovalStatus = (typeof APPROVAL_STATUS)[keyof typeof APPROVAL_STATUS]
export const APPROVAL_TABS: { key: ApprovalStatus; label: string; danger?: boolean }[] = [
  { key: APPROVAL_STATUS.PENDING, label: 'Pending', danger: true },
  { key: APPROVAL_STATUS.APPROVED, label: 'Approved' },
  { key: APPROVAL_STATUS.REJECTED, label: 'Rejected' },
]
/** Rows per load of an Approvals tab. */
export const APPROVALS_PAGE_SIZE = 200
/** The sidebar's pending-approvals badge re-reads its count this often (and at once when the Approvals page changes). */
export const APPROVALS_BADGE_REFRESH_MS = 60_000

/** Names of the line fields a reviewer can change (po_review_submissions.fixes). */
export const FIX_FIELD_LABEL: Record<string, string> = { pepCode: 'Internal SKU', qty: 'Qty', mrp: 'MRP', rate: 'Rate' }

/** po_review_submissions.status when the system sent a PO back to In Review (it no longer passed at approval). */
export const SUBMISSION_RETURNED = 'returned'

export const APPROVAL_ERROR = {
  /** The PO no longer passed the checks when approved: it went back to In Review by itself. */
  RETURNED: 'REVIEW_RETURNED',
  NOT_PENDING: 'SUBMISSION_NOT_PENDING',
  /** A bulk approve holds approvals that update the master and the person has not confirmed it yet. */
  MASTER_NOT_CONFIRMED: 'MASTER_UPDATE_NOT_CONFIRMED',
} as const

/**
 * What kind of approval a submission is (POST_FG APPROVAL_KIND, 2026-11-02): from review = only this PO changes;
 * master update = a price check line changes our master (channel SKU rate / MRP) on approval. More kinds come later.
 */
export const APPROVAL_KIND = { REVIEW: 'review', MASTER_UPDATE: 'master_update', REPUNCH: 'repunch', CANCEL: 'cancel' } as const
export type ApprovalKind = (typeof APPROVAL_KIND)[keyof typeof APPROVAL_KIND]
export const APPROVAL_KIND_LABEL: Record<ApprovalKind, string> = { review: 'From review', master_update: 'Master update', repunch: 'Re-punch', cancel: 'Cancel sale order' }

/*
 * Cancel / re-punch a sale order from POST FG (2026-12-16, user: "we create the sale order here, so re-punch or cancel
 * both from POST FG, for bulk and B2B"): asked from Processed / the bulk order, decided by COPT (or admin / developer).
 * The old code must be cancelled in Uniware (by POST FG when switched on, else by hand); until then a re-punched code
 * stays locked. Cancel closes the PO with the chosen PO Overview status.
 */
export const SO_DECIDER_ROLES = ['admin', 'developer'] as const
export const SO_DECIDER_TEAM = 'copt'
export const SO_OPEN_STATUSES = ['queued', 'cancelling', 'by_hand'] as const
/** Re-punch v2 step 1 (2026-12-23, backend constants/so-actions.ts): who approves which part of a cancel / re-punch. */
export type SoPart = 'ops' | 'warehouse'
export const SO_PART_LABEL: Record<SoPart, string> = { ops: 'Operations Manager', warehouse: 'Warehouse Manager' }
export const SO_STAGE_TEXT = {
  TITLE: 'Uniware now',
  SOURCE: { live: 'read just now', sync: 'last sync (Uniware not read now)', not_in_uniware: 'not in Uniware' } as Record<string, string>,
  ORDER: (s: string | null) => `Order: ${s ?? 'not in Uniware'}`,
  PACKAGES: (n: number) => `${n} package${n === 1 ? '' : 's'}`,
  NO_PACKAGES: 'No packages yet',
  APPROVES: (who: string) => `Approves: ${who}`,
  PARTS: 'Approval',
  WAITING: 'waiting',
  APPROVED_BY: (by: string) => `approved by ${by}`,
  YOUR_PART: (p: string) => `Your part: ${p}`,
  NOT_YOURS: (who: string) => `Waiting for ${who}: you can see it, not decide it`,
  PART_DONE: (po: string, waiting: string) => `PO ${po}: your part approved; waiting for ${waiting}`,
  REASON_PICK: 'Pick the reason',
  NOTE_REQUIRED: 'A remark is required',
  NOTE: 'Remark (required)',
  FROM_PORTAL: 'Asked from the Bulk portal',
  /** Re-punch v2 step 3 (2026-12-24). */
  SWITCH_PLANNED: (from: string, to: string) => `Only the warehouse changes (${from} → ${to}): if the order is still CREATED in Uniware it is moved there under the same code; otherwise it is re-punched`,
  SWITCHED: (from: string, to: string) => `Moved from ${from} to ${to} in Uniware (same code)`,
  SWITCH_FALLBACK: (why: string) => `Facility switch not possible (${why}): re-punched instead`,
  PUTBACK_TITLE: 'Put back the picked stock',
  PUTBACK_SUB: (facility: string) => `Picking had started at ${facility}: put the picked items back in Uniware, then tick it here.`,
  PUTBACK_PACKAGES: (codes: string) => `Packages: ${codes}`,
  PUTBACK_BUTTON: 'Put back done',
  PUTBACK_DONE: (by: string, at: string) => `Put back done by ${by} on ${at}`,
  PUTBACK_WAITING: 'Waiting for the Warehouse Manager to put the stock back',
  PUTBACK_TOAST: (po: string) => `PO ${po}: put back ticked`,
  LINKED_TITLE: 'Other sale orders of this PO',
  LINKED_SUB: 'From POST FG records (Uniware does not list them together). Open one to cancel / re-punch it separately.',
  LINKED_RECEIVER: (no: number, name: string) => `Receiver ${no}: ${name}`,
  SWITCH_HINT: (from: string, to: string) => `Other warehouse (${from} → ${to}): for this PO only. If nothing else changes and picking has not started, the order may be moved in Uniware under the same code; otherwise it goes in under the new code`,
}
export const SO_TEXT = {
  COLUMN: 'Cancel / Re-punch',
  BUTTON: 'Cancel / Re-punch',
  BUTTON_HINT: 'Cancel this sale order, or re-punch it under a new code: goes for approval (Operations Manager / Warehouse Manager by its stage in Uniware)',
  MODE_REPUNCH: 'Re-punch',
  MODE_CANCEL: 'Cancel sale order',
  CANCEL_TITLE: 'Cancel sale order',
  CODE: 'Sale order code',
  CANCEL_STATUS: 'Cancel status (PO Overview)',
  CANCEL_STATUS_PICK: 'Pick the cancel status',
  NOTE: 'Note',
  CANCEL_NOTE_PLACEHOLDER: 'Why it is cancelled (channel cancelled the PO, low value…)',
  CANCEL_HINT: 'After approval (Operations Manager / Warehouse Manager by the order stage): the PO closes with this status, and the sale order is cancelled in Uniware (by POST FG when switched on, else by hand).',
  SEND_CANCEL: 'Send cancel for approval',
  SENDING: 'Sending…',
  CANCEL_SENT: (po: string) => `Cancel of PO ${po} sent for approval`,
  CANCEL_APPROVED: (po: string, code: string) => `PO ${po}: sale order ${code} cancelled in POST FG`,
  UNIWARE_LINE: (u: { seen: boolean; status: string | null; cancelled: boolean; dispatched: boolean }) =>
    !u.seen ? 'Uniware: not seen yet' : u.dispatched ? `Uniware: ${u.status ?? ''}, dispatched` : `Uniware: ${u.status ?? 'found'}`,
  REPUNCH_RULE: 'The old code is cancelled in Uniware first; the new code unlocks once that is done.',
  BULK_NOTE: 'Bulk order: the re-punch keeps the same lines and address, only the code (and the Uniware channel, if you pick another) changes.',
  CLOSED: 'Cancelled',
  CLOSED_HINT: (code: string) => `Sale order ${code} was cancelled from POST FG`,
  WAITING_CANCEL: 'Waiting for Uniware cancel',
  WAITING_CANCEL_HINT: (old: string, next: string | null) => `${old} must be cancelled in Uniware${next ? ` before ${next} can go in` : ''}. Cancel it in Uniware, then tick "Cancelled in Uniware".`,
  HAND_DONE: 'Cancelled in Uniware',
  HAND_DONE_CONFIRM: (code: string) => `Did you cancel ${code} in Uniware? The new code unlocks.`,
  HAND_DONE_OK: (code: string) => `${code} marked as cancelled in Uniware`,
  UNIWARE_CANCELLED: 'Cancelled in Uniware',
  UNIWARE_CANCELLED_HINT: (code: string) => `${code} is cancelled in Uniware (not from POST FG): pick Re-punch or Cancel`,
  PORTAL_CANCELLED: 'The sale order was cancelled in Uniware; our team is checking it.',
  BUTTON_REPUNCH: 'Re-punch',
  BUTTON_CANCEL: 'Cancel sale order',
  REPUNCH_NOW: 'Re-punch now',
  CANCEL_NOW: 'Cancel now',
  DIRECT_HINT: 'Approval is switched off in Settings: this applies at once.',
  ALL_OFF: 'Re-punch and Cancel are switched off (Users & Roles > Settings > Sale orders).',
  REPUNCH_DONE: (po: string, code: string) => `PO ${po}: re-punched as ${code}`,
  CANCEL_DONE: (po: string) => `PO ${po}: sale order cancelled`,
} as const

/** Users & Roles > Settings > Sale orders (2026-12-16). */
export const SO_SETTINGS_TEXT = {
  SUB: 'Re-punch and Cancel of sale orders made by POST FG (channel POs and bulk orders). Off = the button is hidden and the request is refused. Approval off = COPT / admin / developer act at once; anyone else still sends it to Approvals. The old code must still be cancelled in Uniware before a re-punched code unlocks.',
  REPUNCH: 'Re-punch',
  REPUNCH_SUB: 'Give the sale order a new code (_1 to _5); B2B may change lines or location, bulk keeps its lines.',
  CANCEL: 'Cancel sale order',
  CANCEL_SUB: 'Close the PO with a PO Overview cancel status; the sale order is cancelled in Uniware.',
  APPROVAL: 'Needs approval',
  APPROVAL_ON: 'Goes to Approvals; COPT (or admin / developer) decides.',
  APPROVAL_OFF: 'COPT / admin / developer apply it at once; others still ask.',
  LAST: (by: string, at: string) => `Last changed by ${by} · ${at}`,
  DEFAULTS: 'Not changed yet: everything on, approval needed.',
  TURNED_ON: 'turned on', TURNED_OFF: 'turned off',
  FIELD: { repunchEnabled: 'Re-punch', repunchApproval: 'Re-punch approval', cancelEnabled: 'Cancel', cancelApproval: 'Cancel approval', notifyBell: 'Bell messages', notifyEmail: 'Email messages', portalRequests: 'Bulk portal requests', autoCreateRepunch: 'Auto-create re-punched orders', createEnabled: 'Create in Uniware' } as Record<string, string>,
  /** Re-punch v2 step 2 (2026-12-23). */
  MESSAGES: 'Messages',
  MESSAGES_SUB: 'Who hears about a cancel / re-punch: the approvers when asked (and a reminder after 24 h), the requester at each step, COPT and Operations Managers when decided.',
  BELL: 'Bell (in POST FG and the Bulk portal)', EMAIL: 'Email (one email, everyone in BCC)',
  /** PRD piece 7 (2026-12-24). */
  AUTO_CREATE: 'Create re-punched orders in Uniware automatically',
  AUTO_CREATE_SUB: 'Once the old code is confirmed cancelled in Uniware (or was never there), the new code is sent to Create in Uniware by itself. Needs Create in Uniware on; the same checks apply (verified, not marked uploaded). Off = the team downloads the CSV or presses Create as today. Keep it off for channels the team still punches by CSV.',
  /** 2026-12-31 (user). */
  CREATE: 'Create in Uniware',
  CREATE_SUB: 'Sends sale orders straight into Uniware (channel POs, bulk orders, re-punched orders; not D2C transfers). Off = the button is greyed out, waiting orders are taken out, and the team is told to use the CSV upload. Nothing goes out by itself when it is on again.',
  CREATE_WHY: 'Reason shown to the team (optional)', CREATE_WHY_PLACEHOLDER: 'Uniware is down, back by 4 PM',
  CREATE_SWITCH_OFF: 'Switch off', CREATE_CANCEL: 'Cancel', CREATE_REASON: (r: string) => `Reason: ${r}`,
  CREATE_NOT_HERE: 'Not allowed on this server (test / laptop): this switch has no effect here.',
  PORTAL: 'Bulk portal: Request cancellation / change',
  PORTAL_SUB: 'The team that placed a bulk order (or its approver) asks here after the sale order is made; it comes to Approvals like a request from POST FG.',
} as const

/*
 * Re-punch a processed PO's sale order (2026-11-03, user): Uniware refused it, so it goes in again under the same code
 * + _1 .. _5 (added by the system), with edits where needed (location; per line SKU, qty, sale price, MRP, or remove
 * the line; no new lines). The same checks as review run; then Approvals (kind Re-punch).
 */
export const REPUNCH_TEXT = {
  BUTTON: 'Re-punch',
  BUTTON_HINT: 'Uniware refused this sale order: give it a new code (and fix lines if needed), then send it for approval',
  WAITING: 'Re-punch waiting',
  WAITING_HINT: 'A re-punch of this sale order waits on the Approvals page; its CSV is locked until it is decided',
  IN_UNIWARE_HINT: 'Marked as uploaded into Uniware: undo that mark first to re-punch',
  TITLE: 'Re-punch sale order',
  LOADING: 'Loading the sale order…',
  CODE: 'Sale order code',
  CODE_HINT: (n: number, max: number) => `Added by the system: re-punch ${n} of ${max}`,
  REASON: 'Reason',
  REASON_PICK: 'Pick the reason',
  NOTE: 'Remark (required)',
  NOTE_PLACEHOLDER: 'What Uniware said (paste the error), what you changed…',
  NOTE_REQUIRED: 'A remark is required',
  LOCATION: 'Delivery location', UNIWARE_CHANNEL: 'Uniware channel',
  FACILITY: 'Ship from (warehouse)',
  FACILITY_NOW: (code: string) => `${code} (now)`,
  FACILITY_MASTER: (code: string) => `The master's warehouse for this location is ${code}`,
  LINES: 'Lines (as the sale order goes to Uniware)',
  NO_ADD: 'Lines can be changed or removed, not added.',
  COLS: ['#', 'Channel SKU', 'Our SKU', 'Qty', 'Sale price', 'MRP', 'Value', ''] as const,
  REMOVE: 'Remove line',
  RESTORE: 'Keep line',
  REMOVED: 'removed',
  CHECK: 'Check',
  CHECKING: 'Checking…',
  CHECK_HINT: 'Runs the same checks as review on your changes (nothing is saved)',
  SEND: 'Send for approval',
  SENDING: 'Sending…',
  NEEDS_CHECK: 'Check the changes first',
  ISSUES: (n: number) => `${n} issue(s) to fix before sending`,
  NO_ISSUES: 'Checks passed',
  ACCEPT: 'Accept with remark',
  ACCEPT_PLACEHOLDER: 'Why it is fine',
  CHANGES: 'What changes',
  CODE_ONLY: 'Only the code changes (same lines, location and warehouse): a verified PO stays verified.',
  NEEDS_VERIFY: 'Lines, location or warehouse change: the PO must be verified again after approval.',
  TOTAL: 'Sale order value',
  HISTORY: 'Earlier re-punches',
  SENT: (po: string, code: string) => `Re-punch of PO ${po} sent for approval (new code ${code})`,
  STATUS: { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected', returned: 'Returned' } as Record<string, string>,
} as const

/** The Approvals Filters panel's keys = the list's query names (POST_FG APPROVAL_QUERY / PO_REVIEW_QUERY). */
export const APPROVAL_FILTER = { CHANNEL: 'channel', KIND: 'kind', ISSUE: 'issue', SUBMITTED_BY: 'submittedBy', FROM: 'from', TO: 'to', REOPENED: 'reopened' } as const
/** The Approval type filter's extra choice: only POs submitted after a reopen from Rejected (2026-11-03). */
export const APPROVAL_REOPENED_LABEL = 'Reopened (was rejected)'

/** Bulk approve / reject (POST_FG APPROVAL_BULK): up to MAX per call; each one decided like the single action. */
export const APPROVAL_BULK = {
  APPROVE: '/approvals/po-reviews/bulk-approve',
  REJECT: '/approvals/po-reviews/bulk-reject',
  MAX: 50,
} as const
export const APPROVAL_BULK_RESULT = { APPROVED: 'approved', REJECTED: 'rejected', RETURNED: 'returned', FAILED: 'failed' } as const

export const APPROVAL_TEXT = {
  SUB: 'PO reviews submitted by the reviewers wait here for an approver. Approving creates the PO, the sale order and the Uniware CSV.',
  APPROVE: 'Approve & create PO',
  REJECT: 'Reject',
  REJECT_PROMPT: 'Why is this PO rejected? (required)',
  APPROVE_REMARK: 'Note (optional)',
  APPROVED: (po: string, code: string) => `PO ${po} approved: sale order ${code}, Uniware CSV saved in S3.`,
  REJECTED: (po: string) => `PO ${po} rejected.`,
  VIEW_ONLY: 'Only admins and developers can approve or reject.',
  BULK_APPROVE: (n: number) => `Approve selected (${n})`,
  BULK_REJECT: (n: number) => `Reject selected (${n})`,
  BULK_APPROVE_TITLE: (n: number) => `Approve ${n} PO review(s)?`,
  BULK_APPROVE_SUB: 'Each one is approved exactly like Approve on its own: checks run again, then the PO, sale order and Uniware CSV are made.',
  BULK_MASTER_WARN: (n: number) => `${n} of them UPDATE THE MASTER when approved (the channel SKU's rate / MRP changes for every later PO of that channel):`,
  BULK_MASTER_CONFIRM: 'I checked these master changes: approve them too',
  BULK_REJECT_TITLE: (n: number) => `Reject ${n} PO review(s)?`,
  BULK_TOO_MANY: (max: number) => `Select at most ${max} at a time.`,
  BULK_DONE: (parts: string) => `Done: ${parts}.`,
} as const


/** Remarks are stored as varchar 500 (POST_FG PO_REVIEW_REMARK_MAX). */
export const PO_REVIEW_REMARK_MAX = 500

/** Live PO Review + Approvals (POST_FG REVIEW_LIVE): SSE at <base>/events, version for polling at <base>/live-state. */
export const REVIEW_LIVE = { EVENTS: '/events', STATE: '/live-state', EVENT_CHANGE: 'review', PO_REVIEW_BASE: '/po-review', APPROVALS_BASE: '/approvals' } as const

/* ---- Uniware hand-off on the Processed tab (2026-10-19): download the sale order CSV, then mark it uploaded ---- */
export const UNIWARE_ENDPOINT = {
  ONE: (uploadId: string) => `${PO_REVIEW_ENDPOINT}/${encodeURIComponent(uploadId)}/uniware-csv`,
  MANY: `${PO_REVIEW_ENDPOINT}/uniware-csv`,
  MARK: `${PO_REVIEW_ENDPOINT}/uniware-uploaded`,
  /** Create in Uniware (2026-11-09, POST_FG UNIWARE_CREATE): queue the ticked POs / the latest request of each. */
  CREATE: `${PO_REVIEW_ENDPOINT}/uniware-create`,
  CREATE_STATES: `${PO_REVIEW_ENDPOINT}/uniware-create/states`,
} as const

/** Days waiting (since processed, not yet in Uniware): from WARN yellow, from CRIT red, before that grey (user, 2026-10-19). */
export const UNIWARE_AGE = { WARN_DAYS: 5, CRIT_DAYS: 10 } as const

export const UNIWARE_STATE = { PENDING: 'pending', DOWNLOADED: 'downloaded', UPLOADED: 'uploaded' } as const
export type UniwareState = (typeof UNIWARE_STATE)[keyof typeof UNIWARE_STATE]
/** The Uniware filter's options (labels the person sees). */
export const UNIWARE_STATE_LABEL: Record<UniwareState, string> = {
  pending: 'Not downloaded',
  downloaded: 'Downloaded, not in Uniware',
  uploaded: 'In Uniware',
}

export const UNIWARE_TEXT = {
  COLUMN: 'Uniware',
  NOT_DOWNLOADED: 'Not downloaded',
  NOT_DOWNLOADED_HINT: 'Sale order CSV not downloaded yet: tick the row and click "Download sale order CSV". Until it is in Uniware it does not show in PO Overview.',
  WAITING_UPLOAD: 'Not in Uniware',
  IN_UNIWARE: 'In Uniware',
  MARK_UPLOADED: 'Mark uploaded',
  AGE_HINT: 'Days since the PO was processed: yellow from 5 days, red from 10',
  SORT_HINT: 'Sort: ↓ waiting longest first (in Uniware last) · ↑ the reverse · click again to clear',
  DOWNLOADED_BY: 'Downloaded by',
  UPLOADED_BY: 'Marked uploaded by',
  /** No person: the Uniware sync found the sale order in Uniware and marked it (2026-11-09). */
  FOUND_BY_SYNC: 'Found in Uniware by the sync',
  BULK_DOWNLOAD: (n: number) => `Download sale order CSV (${n})`,
  BULK_MARK: (n: number) => `Mark uploaded (${n})`,
  DOWNLOADED: (n: number) => (n === 1 ? 'Sale order CSV downloaded. Upload it into Uniware, then click "Mark uploaded".' : `One CSV with ${n} sale orders downloaded. Upload it into Uniware, then mark them uploaded.`),
  MARKED: (n: number) => `${n} PO${n === 1 ? '' : 's'} marked uploaded into Uniware: now in PO Overview.`,
  UNDONE: (n: number) => `Upload mark removed from ${n} PO${n === 1 ? '' : 's'}: back to waiting, out of PO Overview.`,
  SUMMARY: (pending: number, downloaded: number) => `${pending} not downloaded · ${downloaded} downloaded, not in Uniware`,
} as const

/* ---- Create in Uniware (2026-11-09): the sale order is created through the Uniware API, no CSV download / upload ---- */
/** POST_FG UNIWARE_CREATE_STATUS. */
export const UNIWARE_CREATE_STATUS = { QUEUED: 'queued', CREATING: 'creating', CREATED: 'created', EXISTS: 'exists', FAILED: 'failed' } as const
export type UniwareCreateStatus = (typeof UNIWARE_CREATE_STATUS)[keyof typeof UNIWARE_CREATE_STATUS]
/** POST_FG LOSES_QUANTITY_CHANNELS: a CSV line with a quantity keeps only 1 unit there. */
export const LOSES_QUANTITY_CHANNELS: readonly string[] = ['Marketing', 'HYP_Marketing', 'DND_MARKETING']
export const UNIWARE_CREATE_TEXT = {
  BUTTON: (n: number) => `Create in Uniware (${n})`,
  BUTTON_HINT: 'Creates the sale orders in Uniware through its API: no CSV download / upload. Only verified POs not in Uniware yet.',
  CONFIRM_TITLE: (n: number) => `Create ${n} sale order${n === 1 ? '' : 's'} in Uniware?`,
  CONFIRM_BODY: 'These are REAL sale orders in Uniware. Each one is checked first: one Uniware already has is not sent again. Nothing in Uniware is ever changed or cancelled from here.',
  CONFIRM: 'Create in Uniware',
  CANCEL: 'Cancel',
  QUEUED: (n: number, refused: string[]) => `${n} PO${n === 1 ? '' : 's'} being created in Uniware.${refused.length ? ` Not sent: ${refused.join('; ')}` : ''}`,
  CREATING: 'Creating in Uniware…',
  FAILED: 'Create failed',
  FAILED_HINT: (error: string | null, attempts: number) => `${error ?? 'Uniware did not create it'} (${attempts} tr${attempts === 1 ? 'y' : 'ies'}). Fix it and create again, or download the CSV.`,
  /** Max POs in one click (POST_FG UNIWARE_CREATE.MAX_IDS). */
  MAX: 50,
  TOO_MANY: (max: number) => `Tick at most ${max} POs to create in Uniware at once.`,
  /** Switched off in Settings > Sale orders (2026-12-31, user): what to do instead. */
  OFF: (why: string) => `Create in Uniware is off right now. Please use the upload option: download the CSV, upload it in Uniware, then mark it uploaded.${why ? ` Reason: ${why}` : ''}`,
  /** Bulk marketing orders on a channel where a CSV line keeps only 1 unit. */
  OFF_WAIT: (n: number) => `${n === 1 ? '1 bulk order' : `${n} bulk orders`}: please wait until Create in Uniware is on. Don't upload the CSV: on this Uniware channel only 1 unit of a line is kept.`,
  /** How often the screen checks while some are being created. */
  POLL_MS: 4000,
} as const

/* ---- Line items download on the Processed tab (2026-10-26): every line of the ticked POs as CSV or Excel ---- */
/** POST_FG LINE_ITEMS: route + most POs per download (keeps it under ~2 s). */
export const LINE_ITEMS = {
  ENDPOINT: `${PO_REVIEW_ENDPOINT}/line-items`, MAX: 100,
  /** Line items for up to this many POs in one download (asked MAX per call, one call after another; 2026-12-16). */
  ALL_MAX: 2000, FILE: 'po_line_items', SHEET: 'Line items',
  /** In Review (2026-11-03): lines as read + their open issues. */
  REVIEW_ENDPOINT: `${PO_REVIEW_ENDPOINT}/review-line-items`, REVIEW_FILE: 'in_review_line_items', REVIEW_POS_FILE: 'in_review_pos',
} as const

export const LINE_ITEMS_TEXT = {
  /** The one Download button: its main click = the POs (the table) as Excel; line items under the arrow (user, 2026-10-26). */
  POS_BUTTON: (n: number) => `Download POs (${n})`,
  POS_HINT: 'Excel of the POs: the ticked ones, or all shown. Arrow: CSV, or the line items of these POs.',
  TABLE_BUTTON: 'Download',
  CSV: 'CSV',
  EXCEL: 'Excel',
  HINT: 'Excel with every line of these POs, one row per line (arrow: CSV, or the table). Read only: nothing is marked.',
  TABLE_ONLY_HINT: 'Excel of all rows shown, or only the ticked ones (arrow: CSV)',
  GROUP_LINES: (n: number, ticked: boolean) => `Line items of ${n} ${ticked ? 'ticked' : 'shown'} PO${n === 1 ? '' : 's'}`,
  GROUP_TABLE: (n: number, ticked: boolean) => `This table: ${n} ${ticked ? 'ticked' : 'shown'} row${n === 1 ? '' : 's'}`,
  TOO_MANY: (max: number, n: number, ticked: boolean) =>
    ticked
      ? `Line items go up to ${max} POs at a time: ${n} ticked, untick ${n - max}.`
      : `${n} POs shown: line items go up to ${max} at a time. Filter (e.g. Processed from / to) or tick up to ${max} POs. The table itself is under the arrow.`,
  DONE: (pos: number, lines: number) => `${lines} line${lines === 1 ? '' : 's'} of ${pos} PO${pos === 1 ? '' : 's'} downloaded.`,
  S3_MISSING: (n: number) => ` ${n} PO${n === 1 ? '' : 's'}: the PO file could not be read, so EAN / MRP / rate / HSN / GST are empty there.`,
} as const


/** In Review: re-check after a master fix (2026-10-22; also automatic every 30 min and after a master load). */
export const RECHECK_TEXT = {
  BUTTON: 'Re-check now',
  BUSY: 'Re-checking…',
  HINT: "Checks every PO in review against today's master: problems fixed in the master close, POs with nothing left pass (sale order + CSV). Also runs by itself every 30 minutes and after a master load.",
  RESULT: (closed: number, passed: number, partly: number) =>
    closed || passed
      ? `Re-checked: ${closed} problem${closed === 1 ? '' : 's'} fixed in the master closed, ${passed} PO${passed === 1 ? '' : 's'} passed to Processed${partly ? `, ${partly} still need a review for something else` : ''}.`
      : 'Re-checked: nothing new fixed in the master yet.',
} as const

/** Failed + Rejected, many at once (2026-11-04). */
export const BULK_ENDED_TEXT = {
  MAX: 50,
  RETRY: (n: number) => `Try again (${n})`,
  RETRY_HINT: 'Each PO goes on from the step it failed at, one after another in the background. A PO that failed at the OCR is read by the OCR again (OCR cost, at most 3 tries). A PO that came again meanwhile is not made twice.',
  DISMISS: (n: number) => `Dismiss (${n})`,
  DISMISS_HINT: 'Off the Failed list, with who / when / why; nothing is deleted.',
  REOPEN: (n: number) => `Reopen (${n})`,
  REOPEN_HINT: 'Back to In Review, each with one issue to accept (like Reopen on one PO); then fixed and approved again.',
  REREAD: (n: number) => `Read again, no OCR (${n})`,
  REREAD_ONE: 'Read again (no OCR)',
  REREAD_HINT: 'Rebuilt from the OCR output we already stored, with today’s reader (after a reader fix), then checked again: no OCR cost. A PO without a stored OCR output needs Try again.',
  REREAD_QUEUED: (po: string) => `PO ${po} is being read again from its stored OCR output; it moves to Processed or stays here with its new issues.`,
  REMARK: 'Why (required)',
  GO: 'Go',
  CANCEL: 'Cancel',
  TOO_MANY: (max: number) => `At most ${max} at once: tick fewer.`,
  RESULT: (done: number, skipped: number, what: string) => `${done} ${what}${skipped ? `, ${skipped} not: ` : ''}`,
} as const

/** Approvals > Transfers (2026-12-28, POSTFG-64): transfers from Open PO Working asked for by people who are not Planning. */
export const TRANSFER_REQUEST_ENDPOINT = '/approvals/transfer-requests'
export const TRANSFER_APPROVAL_TABS: { key: 'open' | 'created' | 'rejected'; label: string }[] = [
  { key: 'open', label: 'Waiting' }, { key: 'created', label: 'Draft made' }, { key: 'rejected', label: 'Rejected' },
]
export const TRANSFER_APPROVAL_TEXT = {
  VIEW: 'Transfers',
  SUB: 'Stock transfers asked for in Open PO Working by the warehouse or another team. Approving makes the draft in D2C Internal Transfers; the sale order is still created there.',
  EMPTY: 'Nothing here.',
  STATUS: { pending: 'Waiting for approval', creating: 'Making the draft', created: 'Draft made', rejected: 'Rejected', failed: 'Draft refused' } as Record<string, string>,
  DRAFT: 'D2C draft', DECIDED_BY: 'Decided by', REMARK: 'Remark (needed to reject)', REMARK_NEEDED: 'Write why you reject it', APPROVE: 'Approve and make the draft', REJECT: 'Reject',
  APPROVED: (code: string) => `Approved: draft ${code} is in D2C Internal Transfers`, REJECTED: (id: number) => `Request #${id} rejected`,
} as const
