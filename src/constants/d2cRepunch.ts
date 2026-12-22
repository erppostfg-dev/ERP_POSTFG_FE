/*
 * D2C Repunching (2026-12-17, PM Aadya): Abhiraj's Repunch Console rebuilt inside POST_FG. A D2C order that failed to
 * reach the customer (RTO, lost, damaged) gets a new Uniware sale order (code, then _1, then _2). Backend page keys in
 * POST_FG src/constants/auth.ts PAGES; role D2C Logistics (+ D2C Logistics: Rapid), admin / developer always.
 * Built step by step; until a page's step is done it shows what it will do.
 */

export type RepunchPageText = { title: string; sub: string; step: number; will: string[] }

export const REPUNCH_PAGES = {
  ANALYTICS: {
    title: 'D2C Repunching · Analytics',
    sub: 'Does repunching get the parcel delivered? Overview, breakdowns and original vs repunch',
    step: 3,
    will: [
      'Overview: how many repunches, how often, how they ended (delivered / RTO / still moving)',
      'Breakdowns by reason, courier group, requester, channel, attempt number and state',
      'Original vs Repunch: what happened to the original, and then to the repunch (RTO -> Delivered = rescued)',
      'Click a slice or a cell to see those orders in Explorer',
    ],
  },
  EXPLORER: {
    title: 'D2C Repunching · Explorer & Lookup',
    sub: 'Every repunch with its original side by side, and order lookup (one or many codes)',
    step: 4,
    will: [
      'Explorer: every repunch as a row, original and repunch shipment next to each other, with filters',
      'Order lookup: paste one or many order codes, see status, courier, shipments and whether it was already repunched',
      'Our copy first, Uniware only for the codes our copy does not have',
    ],
  },
  ENGINE: {
    title: 'D2C Repunch Engine',
    sub: 'Paste CODE + the date the list was made, run the checks, then repunch only the orders that pass',
    step: 5,
    will: [
      'Paste one order per line as CODE DATE (the date the list was made, not today)',
      'Run checks creates nothing: newer repunch since the list date, delivered, refunded, cooldown, _2 already used, unknown channel',
      'Repunch the eligible orders after a confirm; the run shows in Run Monitor',
      'Every check result, who ran it and the list date are kept (audit)',
    ],
  },
  RAPID: {
    title: 'Rapid Repunch',
    sub: 'A few codes from one known day: one date for the whole paste',
    step: 6,
    will: [
      'One list date for the whole paste',
      'Cooldown can be lowered or switched off (only "repunched very recently" is skipped less; every other check stays)',
      'Only for the people with the D2C Logistics: Rapid role',
    ],
  },
  RUNS: {
    title: 'D2C Repunching · Run Monitor',
    sub: 'Live progress of every repunch run, one row per order',
    step: 6,
    will: [
      'Each run: who, when, list date, how many created / skipped / failed',
      'Per order: the result and the sale order code made (code, _1 or _2)',
      'Stop a running run; a Uniware block stops it by itself',
    ],
  },
} satisfies Record<string, RepunchPageText>

/* Read pages (2026-12-17): Analytics + Explorer & Lookup read our night copy (backend routes/d2c-repunch.routes.ts). */
export const REPUNCH_ENDPOINTS = {
  META: '/d2c-repunch/meta',
  SUMMARY: '/d2c-repunch/summary',
  EXPLORER: '/d2c-repunch/explorer',
  ORDER: (code: string) => `/d2c-repunch/order/${encodeURIComponent(code)}`,
  LOOKUP: '/d2c-repunch/lookup',
} as const

/** Filter keys = the backend's whitelist; label for the filter bar. '(none)' picks empty values. */
/** Bulk lookup: field -> column title (his Order_details sheet's fields, same order). */
export const REPUNCH_LOOKUP_COLUMNS = [
  ['order_code', 'Order code'], ['is_repunched', 'Repunched'], ['latest_so_code', 'Latest sale order'], ['channel', 'Channel'],
  ['order_time', 'Order time'], ['phone_number', 'Phone'], ['customer_name', 'Customer'], ['shipping_address_name', 'Ship to'],
  ['shipping_address', 'Shipping address'], ['status', 'Status'],
] as const
export const REPUNCH_LOOKUP_UI = {
  TITLE: 'Many orders at once',
  HINT: 'Paste up to 2,000 display order codes (one per line or comma separated)',
  FILL: 'Ask Uniware for codes not in the night copy (max 150, one call each)',
  LIVE: 'Fetch live phone, customer name and street address (max 50, a few Uniware calls each)',
  GO: 'Look up all',
  GOING: 'Looking up…',
  EXCEL: 'Excel',
  SOURCE: (src: string, asked: number, calls: number) => (src === 'copy' ? 'From the night copy (no Uniware call)' : `Night copy + Uniware: ${asked} code(s) asked, ${calls} call(s)`),
  LIVE_ONLY: 'Phone, customer, ship-to name and street come only with the live fetch.',
} as const

export const REPUNCH_FILTER_DEFS = [
  { key: 'channel', label: 'Channel' },
  { key: 'reason', label: 'Reason' },
  { key: 'courier', label: 'Courier group' },
  { key: 'status', label: 'Repunch status' },
  { key: 'origStatus', label: 'Original status' },
  { key: 'requester', label: 'Requested by' },
  { key: 'source', label: 'Punched via' },
  { key: 'origin', label: 'Found in' },
] as const
export type RepunchFilterKey = (typeof REPUNCH_FILTER_DEFS)[number]['key']
export const REPUNCH_NONE = '(none)'

export const REPUNCH_GRAINS = [{ key: 'day', label: 'Day' }, { key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }] as const
export type RepunchGrain = (typeof REPUNCH_GRAINS)[number]['key']

export const REPUNCH_TABS = {
  ANALYTICS: [{ key: 'overview', label: 'Overview' }, { key: 'breakdowns', label: 'Breakdowns' }, { key: 'compare', label: 'Original vs Repunch' }],
  EXPLORER: [{ key: 'explorer', label: 'Explorer' }, { key: 'lookup', label: 'Order lookup' }],
} as const

export const REPUNCH_STALE_MS = 60_000
export const REPUNCH_PAGE_SIZE = 50
export const REPUNCH_TOP = 8

/** The courier feed's own status words (backend REPUNCH_STATUS). */
export const REPUNCH_STATUS = { DELIVERED: 'Delivered', RTO: 'RTO' } as const

export const REPUNCH_READ_TEXT = {
  EMPTY: 'No repunches yet: the night copy from the warehouse has not run (waiting for read access to the warehouse tables).',
  COPY_NEVER: 'Night copy: not run yet',
  COPY_AT: (when: string, newest: string | null) => `Night copy: ${when}${newest ? ` · newest order ${newest}` : ''}`,
  COPY_ERROR: (msg: string) => `Last night copy failed: ${msg} (pages show the last good copy)`,
  COPY_CHECKS_FAILED: (n: number, what: string) => `${n} night-copy check${n === 1 ? '' : 's'} failed: ${what}`,
  TWICE_TITLE: 'Delivered twice',
  TWICE_NOTE: 'Original AND repunch both delivered. Avoidable = the original was already delivered when the repunch was made (the checks should have stopped it); a race = it was delivered after (it really was undelivered when punched).',
  COPY_CHECKS_OK: (n: number) => `all ${n} night-copy checks passed`,
  LOOKUP_HINT: 'Type a display order code (as on the customer order) and press Enter',
  NOT_FOUND: (code: string) => `Nothing found for ${code}: no repunch, shipment or history`,
  SOURCE: { pipeline: 'Repunch pipeline', other: 'Other way' } as Record<string, string>,
  ORIGIN: { sale_orders: 'Sale-order export', tracking: 'Courier tracking only' } as Record<string, string>,
} as const

/* Engine + Run Monitor (2026-12-17, backend modules/d2c-repunch/engine.ts). */
export const REPUNCH_ENGINE_ENDPOINTS = {
  CONFIG: '/d2c-repunch/engine/config',
  PREFLIGHT: '/d2c-repunch/engine/preflight',
  PREFLIGHT_JOB: (id: string) => `/d2c-repunch/engine/preflight/${encodeURIComponent(id)}`,
  RUN: '/d2c-repunch/engine/run',
  RUNS: '/d2c-repunch/engine/runs',
  RUN_ONE: (id: string) => `/d2c-repunch/engine/runs/${encodeURIComponent(id)}`,
  STOP: (id: string) => `/d2c-repunch/engine/runs/${encodeURIComponent(id)}/stop`,
  RAPID_PREFLIGHT: '/d2c-repunch/rapid/preflight',
  RAPID_PREFLIGHT_JOB: (id: string) => `/d2c-repunch/rapid/preflight/${encodeURIComponent(id)}`,
  RAPID_RUN: '/d2c-repunch/rapid/run',
} as const

export const REPUNCH_RUN_POLL_MS = 3_000

/** Plain words for each verdict (backend REPUNCH_OUTCOME). */
export const REPUNCH_VERDICT_LABEL: Record<string, string> = {
  WILL_PUNCH: 'Will repunch',
  SUCCESS: 'Created',
  SKIPPED_DELIVERED: 'Already delivered',
  SKIPPED_COOLDOWN: 'Repunched recently',
  SKIPPED_REFUNDED: 'Refunded',
  SKIPPED_MAX_SUFFIX: '_2 already used',
  SKIPPED_NO_ORDER: 'Not in Uniware',
  SKIPPED_UNKNOWN_CHANNEL: 'Unknown channel',
  SKIPPED_NEWER_EXISTS: 'Repunched after the list date',
  SKIPPED_BAD_DATE: 'Date unreadable',
  SKIPPED_IN_FLIGHT: 'Repunch still moving',
  SKIPPED_DUPLICATE_ROW: 'Listed twice',
  FAILED: 'Failed',
  BLOCKED_WAF: 'Uniware blocked',
}

export const REPUNCH_ENGINE_UI = {
  PASTE_HINT: 'One order per line: CODE and the date the list was made (DD-MM-YYYY), e.g. 7856648  15-12-2026',
  SHARED_DATE: 'Date for lines without one',
  REASON: 'Reason',
  CHECK: 'Run checks',
  CHECKING: 'Checking…',
  CHECKING_N: (done: number, total: number) => `Checking ${done} / ${total}…`,
  CHECKING_NOTE: 'Big lists take about a second per code that has to be asked in Uniware. You can stay on this page; it keeps checking.',
  REPUNCH: (n: number) => `Repunch ${n} order${n === 1 ? '' : 's'}`,
  CREATE_OFF: 'Creating repunches from POST FG is switched off until the old Repunch Console and the sheet stop. Checks work; the Repunch button stays off.',
  NO_LOGIN: 'The Uniware login for repunching is not set yet (Abhiraj\'s login goes into SSM). Checks need it.',
  CHECKS_NOTE: (n: number) => `Checks are good for ${n} minutes and only for this list, reason and person.`,
  REFUND_NOTE: 'Refund check uses last night\'s copy (refunds since then are not seen yet).',
  CONFIRM: (n: number) => `Create ${n} repunch order${n === 1 ? '' : 's'} in Uniware? This cannot be undone.`,
  STARTED: 'Run started: follow it in Run Monitor',
  RAPID_DATE: 'List date (for every order)',
  RAPID_HINT: 'One order code per line (a date on a line is ignored: the list date below counts for all)',
  COOLDOWN: 'Cooldown',
  COOLDOWN_LABEL: (d: number) => (d === 0 ? 'No cooldown' : `${d} day${d === 1 ? '' : 's'}`),
  COOLDOWN_NOTE: 'No cooldown only drops "repunched very recently". Delivered, refunded, repunched after the list date, _2 used and unknown channel still skip.',
  NOT_RAPID: 'Rapid repunch is only for the D2C Logistics: Rapid role (special permission "D2C Repunching: Rapid repunch"). Use the D2C Repunch Engine, which takes a date per order.',
} as const
