/* PO Overview API (POST_FG routes/po-overview.routes.ts): endpoints, paging, query names. */

export const PO_OVERVIEW_ENDPOINT = {
  SHIPMENTS: '/po-overview/shipments',
  SHIPMENT: (uid: string) => `/po-overview/shipments/${encodeURIComponent(uid)}`,
  LINES: '/po-overview/lines',
  FILTER_OPTIONS: '/po-overview/filter-options',
  COLUMNS: '/po-overview/columns',
  HISTORY: (uid: string) => `/po-overview/shipments/${encodeURIComponent(uid)}/history`,
  EDIT_OPTIONS: '/po-overview/edit-options',
  EVENTS: '/po-overview/events',
  CHANGES: '/po-overview/changes',
  /** Uniware sale order status (2026-11-06): GET last run, POST Sync now. */
  UNIWARE_SYNC: '/po-overview/uniware-sync',
  /** The sync's ON / OFF switch (2026-12-01): GET state, PUT { enabled } (admin / developer). */
  UNIWARE_SYNC_SETTINGS: '/po-overview/uniware-sync/settings',
  /** Download every row of the filtered list (2026-12-07): ?check=1 = { rows } first, then the file (streamed by the server). */
  SHIPMENTS_EXPORT: '/po-overview/shipments/export',
  LINES_EXPORT: '/po-overview/lines/export',
  /** PEPIMS -> POST_FG sync (2026-11-16): GET last run; POST start (admin / developer). */
} as const

/**
 * Rows per page on both tables (2026-11-16, user): the person types 1..MAX (MAX = the most one request may return,
 * backend PO_OVERVIEW_LIST.MAX_PAGE_SIZE); a request loads exactly their number (2026-11-27; was at least 200).
 */
export const PO_OVERVIEW_ROWS = { DEFAULT: 50, MAX: 500 } as const

/*
 * Light on the database (2026-11-27, prod jam: every open PO Overview re-read its whole line list on every change by
 * anyone). Lists reload at most once per LIVE_LIST_REFRESH_MS after changes, and only while PO Overview is on screen;
 * more than LIVE_ROW_BURST changed rows at once = one list reload instead of one request per row.
 */
export const LIVE_LIST_REFRESH_MS = 60_000
export const LIVE_ROW_BURST = 10

/** The download note under the toolbar stays this long (2026-12-07). */
export const EXPORT_NOTE_MS = 15_000

/** Wait this long after typing before searching. */
export const SEARCH_DELAY_MS = 350

/** notAssigned=<value>: dates still empty. */
export const NOT_ASSIGNED_DATES = ['workingDate', 'dispatchDate', 'appointmentDate', 'rtsDate'] as const

/** The first tab of the Shipment Status: every column, view only. */
export const OVERVIEW_TAB = { KEY: 'overview', LABEL: 'Overview' } as const
/**
 * What Uniware says (2026-12-01, user: "PEPIMS structure unchanged; Uniware only by a tab / filter"): its own tab at the
 * end (the PO key columns + the read-only Uniware columns); Overview and the team tabs show no Uniware columns.
 */
export const UNIWARE_TAB = { KEY: 'uniware', LABEL: 'Uniware' } as const

/** Shown under the team tabs for a facility-limited person (warehouse / logistics). */
export const FACILITY_SCOPE_NOTE = {
  /** A tab where the person edits; the Facility filter is exactly their facilities. */
  MINE: (codes: string[]) => `Showing your facilities (${codes.join(', ')}). You can edit the rows marked ✎. Clear the Facility filter to see other warehouses, read only.`,
  /** A tab where the person edits; the filter was cleared or changed, so other warehouses' rows are on screen too. */
  OTHERS: (codes: string[]) => `Showing more than your facilities. You can edit only ${codes.join(', ')} (the rows marked ✎).`,
  /** A view-only tab (another team's), filtered to the person's facilities. */
  VIEW_MINE: (codes: string[]) => `Showing your facilities (${codes.join(', ')}).`,
  /** A view-only tab, filter cleared or changed. */
  VIEW_OTHERS: 'Showing all warehouses.',
  NONE: 'No facility is given to you yet: you can view shipments but not edit them.',
  SHOW_MINE: 'Show only mine',
} as const

/**
 * The status popup (2026-11-06, user: "same status as PEPIMS, a pop up with all the statuses"): PEPIMS's ⓘ at the row's
 * end opens "Final Status - PO: …" with the three stages and the final status. An empty stage counts as Confirmed (as
 * PEPIMS and our backend's STATUS_WHEN_EMPTY); a combination with no row in the final status master = NO_MAPPING.
 */
export const STATUS_POPUP = {
  COLUMN: 'Status',
  TITLE: (po: string) => `Final Status - PO: ${po}`,
  OPEN: 'See all statuses',
  WHEN_EMPTY: 'Confirmed',
  EMPTY_NOTE: 'not set, counts as Confirmed',
  NO_MAPPING: 'No mapping available!',
  FINAL: 'Final Status',
  STAGES: [
    { key: 'statusPlanning', label: 'Status (Planning)' },
    { key: 'statusWarehouse', label: 'Status (Warehouse)' },
    { key: 'statusLogistics', label: 'Status (Logistics)' },
  ],
  CLOSE: 'Close',
} as const

/** The Uniware sale order sync (2026-11-06): every 30 min on the server, read-only on Uniware. */
export const UNIWARE_SYNC_TEXT = {
  BUTTON: 'Sync from Uniware',
  RUNNING: 'Syncing…',
  NEVER: 'Uniware: not synced yet',
  AGO: (min: number) => `Uniware · synced ${min === 0 ? 'just now' : `${min} min ago`}`,
  STARTED: 'Reading the sale orders from Uniware: rows update as it goes.',
  FAILED: (why: string) => `Uniware sync: ${why}`,
  HINT: 'Reads the sale order of each PO from Uniware (read-only) into the Uniware columns. Your team\'s columns are never changed by it: fix them yourself where "Differs from Uniware" says so.',
  /** The switch (2026-12-01, admin / developer). */
  OFF: 'Uniware sync is OFF',
  OFF_BY: (by: string | null, at: string | null) => `Switched off${by ? ` by ${by}` : ''}${at ? ` at ${at}` : ''}. Nothing is read from Uniware; the Uniware columns keep their last values.`,
  TURN_OFF: 'Turn off',
  TURN_ON: 'Turn on',
  CONFIRM_OFF: 'Turn off the Uniware sync for everyone? Nothing will be read from Uniware until it is turned on again. Your team\'s columns are not affected.',
  /** The button is shared by the whole team: once per 30 min (2026-11-09). */
  WAIT: (min: number) => `Next sync in ${min} min`,
  WAIT_HINT: (by: string | null, at: string) => `Synced from this button${by ? ` by ${by}` : ''} at ${at}. The button works once every 30 minutes for the whole team; the server also syncs every 30 minutes by itself.`,
} as const
export const UNIWARE_SYNC_REFRESH_MS = 30_000


/** Group header labels of the grid. */
export const COLUMN_GROUP_LABEL = { KEY: 'PO', SHIPMENT: 'Shipment', UNIWARE: 'Uniware (read only)' } as const
/** Who may switch the Uniware sync on / off (as the server: USER_ADMIN_ROLES). */
export const UNIWARE_SYNC_SWITCH_ROLES: readonly string[] = ['admin', 'developer']

/*
 * Live updates (self-healing): SSE first; when no message (not even the server's 25 s ping) arrives for
 * LIVE_SILENT_MS, or the connection errors, the screen polls "changes since" every LIVE_POLL_MS until SSE is back.
 * Hidden tabs don't poll; they catch up when shown again.
 */
export const LIVE_SILENT_MS = 60_000
export const LIVE_POLL_MS = 60_000
export const LIVE_WATCHDOG_MS = 10_000
/** How long a row changed by someone else stays highlighted. */
export const LIVE_FLASH_MS = 2_500
/** SSE event names (POST_FG constants LIVE). */
export const LIVE_EVENT = { SHIPMENT: 'shipment', PING: 'ping' } as const
/** Action of a new shipment (lists reload instead of a row swap). */
const CREATED_ACTION = 'created'
/** Actions that add a shipment to PO Overview or take it out (uploaded into Uniware / mark removed): lists reload. */
export const LIST_ACTIONS: readonly string[] = [CREATED_ACTION, 'uniware_uploaded', 'uniware_upload_undone']

/** History: how each shipment_logs action and source reads on screen (POST_FG SHIPMENT_LOG_ACTION / _SOURCE). */
export const LOG_ACTION_LABEL: Record<string, string> = {
  created: 'Created the shipment',
  field_changed: 'Updated',
  bulk_update: 'Bulk update',
  line_qty_requested: 'Requested a line quantity change',
  line_qty_approved: 'Approved a line quantity change',
  line_qty_rejected: 'Rejected a line quantity change',
  uniware_uploaded: 'Uploaded to Uniware',
  uniware_upload_undone: 'Uniware upload mark removed',
}
export const LOG_SOURCE_LABEL: Record<string, string> = {
  screen: 'PO Overview',
  bulk_csv: 'Bulk CSV',
  pipeline: 'Email pipeline',
  review: 'PO Review',
  script: 'Script',
}

