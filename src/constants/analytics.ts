/*
 * Operations Analytics (2026-12-15, user): POs received in a period by channel or by SKU (qty, PO value, GMV).
 * Backend: GET /analytics/po-received (+ /options), viewer on /operations/analytics; routes/analytics.routes.ts.
 */
export const ANALYTICS_ENDPOINT = '/analytics/po-received'

export const ANALYTICS_VIEW = { CHANNEL: 'channel', SKU: 'sku', PO: 'po' } as const
export type AnalyticsView = (typeof ANALYTICS_VIEW)[keyof typeof ANALYTICS_VIEW]

/** Period presets; MTD (this month to today) is the default (user). */
export const PERIOD = { MTD: 'mtd', LAST_MONTH: 'last-month', LAST_7: 'last-7', TODAY: 'today', CUSTOM: 'custom' } as const
export type Period = (typeof PERIOD)[keyof typeof PERIOD]
export const PERIOD_OPTIONS: { key: Period; label: string }[] = [
  { key: PERIOD.MTD, label: 'Month to date' },
  { key: PERIOD.LAST_MONTH, label: 'Last month' },
  { key: PERIOD.LAST_7, label: 'Last 7 days' },
  { key: PERIOD.TODAY, label: 'Today' },
  { key: PERIOD.CUSTOM, label: 'Custom' },
]

/** PO groups shown by default (the B2C channel view); the filter adds the others. */
export const DEFAULT_PO_GROUPS = ['Channel']

/** Table rows per page, chart bars. */
export const ANALYTICS_PAGE_SIZE = 50
export const ANALYTICS_TOP_N = 10

/* PO list + Bulk orders (2026-12-15). */
export const PO_LIST_ENDPOINT = '/analytics/po-list'
export const BULK_ENDPOINT = '/analytics/bulk-orders'
/** PRD piece 5 (2026-12-24): POs shipped from another warehouse than the master's. */
export const FACILITY_EXCEPTIONS_ENDPOINT = '/analytics/facility-exceptions'
export const FACILITY_EXCEPTIONS_TEXT = {
  TITLE: 'Facility exceptions',
  SUB: (n: number, master: number) => `${n} PO${n === 1 ? '' : 's'} shipped from another warehouse than the location's master one; ${master} also updated the master`,
  SUB_EMPTY: "POs shipped from another warehouse than the location's master one",
  NONE_PERIOD: 'None in this period.',
  NONE: '—',
  REPEAT: 'Locations picked away 2+ times (fix the master)',
  BY_CHANNEL: 'By channel', BY_REASON: 'By reason', BY_MOVE: 'Master → picked', BY_PERSON: 'By person', BY_WEEK: 'By week (Monday)',
}

/** How a PO reached Uniware (same words as the backend's UNIWARE_HOW). */
export const UNIWARE_HOW = {
  OUTSIDE: 'Made outside POST_FG',
  D2C: 'D2C transfer',
  CREATED: 'Created by POST_FG',
  UPLOADED: 'Downloaded and uploaded',
  WAITING: 'Not in Uniware yet',
} as const
export const UNIWARE_HOWS: string[] = Object.values(UNIWARE_HOW)

export const BULK_TYPE_LABEL: Record<string, string> = { marketing: 'Marketing', head_office: 'Head office', institutional: 'Institutional' }
export const BULK_STATUS_LABEL: Record<string, string> = {
  pending_approval: 'Waiting approval', submitted: 'Submitted', approved: 'Approved', processing: 'Sale order made',
  dispatched: 'Dispatched', delivered: 'Delivered', rejected: 'Rejected', cancelled: 'Cancelled',
}
/** Every PO group, for downloads that should not be limited to channel POs. */
export const ALL_PO_GROUPS = ['Channel', 'D2C', 'Marketing', 'Institutional', 'Internal Transfer', 'Others']

/* Insights (2026-12-15): second view of the page, plain-language cards. */
export const INSIGHTS_ENDPOINT = '/analytics/insights'
export const PAGE_SHOW = { OVERVIEW: 'overview', INSIGHTS: 'insights', DEEP: 'deep' } as const
export type PageShow = (typeof PAGE_SHOW)[keyof typeof PAGE_SHOW]
/** Why a PO needed a person, in plain words (po_issues.issue_type). */
export const REVIEW_REASON_LABEL: Record<string, string> = {
  SKU_NOT_MAPPED: 'SKU not in our master',
  TOTAL_MISMATCH: 'PO total did not match',
  PRICE_MISMATCH: 'Price differs from ours',
  MRP_MISMATCH: 'MRP differs from ours',
  LOCATION_NOT_MAPPED: 'Delivery location unknown',
  OTHER: 'Missing or unclear data',
  DUPLICATE_PO: 'Same PO came again',
  PO_EXPIRED: 'PO already expired',
  QTY_MISMATCH: 'Quantity problem',
  ADDRESS_MISMATCH: 'Address is not ours',
}
/** What to do about each reason (shown under the review card). */
export const REVIEW_REASON_FIX: Record<string, string> = {
  SKU_NOT_MAPPED: 'Masters team: add these channel SKUs to Channel SKUs.',
  LOCATION_NOT_MAPPED: 'Masters team: add the missing delivery locations / pincodes.',
  PRICE_MISMATCH: 'Check the rates in Channel SKUs, or tell the channel (Price differences tab).',
  MRP_MISMATCH: 'Check MRPs in PEP SKUs.',
  TOTAL_MISMATCH: 'Usually rounding or a price line; follows the price fixes.',
  OTHER: 'Open the POs in review to see what was missing.',
}

/** Browser keeps analytics answers this long (the server caches too; user 2026-12-15: low load). */
export const ANALYTICS_STALE_MS = 5 * 60_000
/** Insights sections, each asked for on its own when it scrolls into view. */
export const INSIGHTS_PART = { GROWTH: 'growth', RISK: 'risk', SPEED: 'speed' } as const
export type InsightsPart = (typeof INSIGHTS_PART)[keyof typeof INSIGHTS_PART]
/** Night insights (worked out once a night on the server). */
export const NIGHT_ENDPOINT = '/analytics/insights/night'
export const WEEKDAY_LABEL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
export const WEEKDAY_NAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

/** Deep dive: what to do about each data gap (keys = the server's DATA_GAP texts). */
export const DATA_GAP_FIX: Record<string, string> = {
  'Dispatched, no invoice': 'Accounts: add the invoice number, date and value in PO Overview.',
  'Dispatched, no dispatch date': 'Logistics: fill the dispatch date, or the PO counts as late in every report.',
  'Invoiced, no dispatch date': 'Logistics: these have an invoice, so they went out; add the dispatch date.',
  'Open after the PO expired': 'Planning: dispatch now with a new appointment, or close / cancel them.',
  'Open, no expiry date': 'Planning: add the PO expiry date so deadlines can be tracked.',
  'Open, no appointment': 'COPT: book the appointment; this channel needs one for delivery.',
  'Invoice value looks wrong': 'The invoice value is far above the PO value: check the source (D2C transfers) and correct it.',
}
export const OPEN_STAGE_ORDER = ['Not in Uniware yet', 'In Uniware, not picked', 'Picking', 'Packed', 'Ready to ship'] as const

/** Deep dive: sections and cards a viewer can show / hide (kept in their browser only). */
export const DEEP_SECTIONS = [
  { key: 'glance', title: 'At a glance', cards: [{ key: 'groups', label: 'PO groups summary' }] },
  { key: 'a', title: 'A · How POs move', cards: [
    { key: 'journey', label: 'PO journey (days per step)' }, { key: 'deadlines', label: 'Dispatched before expiry' },
    { key: 'appointments', label: 'Appointments moved' }, { key: 'open', label: 'Open POs by age and stage' },
  ] },
  { key: 'b', title: 'B · Money', cards: [
    { key: 'invoice', label: 'Invoiced vs ordered' }, { key: 'cancelled', label: 'Cancelled POs' }, { key: 'invoiceSpeed', label: 'PO date to invoice' },
  ] },
  { key: 'c', title: 'C · Channels and SKUs', cards: [
    { key: 'quiet', label: 'Channels that went quiet' }, { key: 'pace', label: 'This month vs usual pace' },
    { key: 'newLost', label: 'New and lost SKUs' }, { key: 'whitespace', label: 'Top SKUs a channel does not order' },
    { key: 'steady', label: 'SKUs up / down 3 months' }, { key: 'concentration', label: 'Depends on a few SKUs' },
    { key: 'weekdays', label: 'Which days POs arrive' },
  ] },
  { key: 'd', title: 'D · Team and data', cards: [
    { key: 'team', label: 'Team updates' }, { key: 'lateEntry', label: 'Dates typed late' }, { key: 'gaps', label: 'Data gaps to fix' },
  ] },
] as const
export type DeepCardKey = (typeof DEEP_SECTIONS)[number]['cards'][number]['key']
/** Quick views: the cards each one shows. */
export const DEEP_PRESETS: { key: string; label: string; cards: DeepCardKey[] | null }[] = [
  { key: 'all', label: 'Everything', cards: null },
  { key: 'ops', label: 'Operations', cards: ['groups', 'journey', 'deadlines', 'appointments', 'open', 'gaps'] },
  { key: 'money', label: 'Money', cards: ['groups', 'invoice', 'cancelled', 'invoiceSpeed', 'deadlines'] },
  { key: 'sales', label: 'Sales / KAM', cards: ['quiet', 'pace', 'newLost', 'whitespace', 'concentration', 'cancelled'] },
  { key: 'planning', label: 'Planning', cards: ['steady', 'newLost', 'pace', 'weekdays', 'open'] },
  { key: 'team', label: 'Team and data', cards: ['team', 'lateEntry', 'gaps'] },
]
export const DEEP_HIDDEN_STORE_KEY = 'postfg.analytics.deep.hidden'
