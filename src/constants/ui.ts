/* App-shell settings (2026-10-14): data cache, sidebar, full view. */

/**
 * TanStack Query (the frontend data cache): data loaded once is shown at once when a page is opened again; data older
 * than STALE_MS is refetched quietly in the background (the screen keeps the old data meanwhile). Unused data is
 * dropped after GC_MS. Not the backend cache (that comes later).
 */
export const QUERY_CACHE = {
  STALE_MS: 2 * 60 * 1000,
  GC_MS: 15 * 60 * 1000,
  RETRY: 1,
} as const

/** Browser storage key: the sidebar stays collapsed / expanded across reloads (per browser). */
export const SIDEBAR_COLLAPSED_KEY = 'postfg.sidebar.collapsed'

/**
 * Height of a big table's own scroll area, so its header row and its sideways scrollbar are always on screen
 * (window height minus the page's top bar, title and toolbar).
 */
export const TABLE_HEIGHT = {
  PAGE: 'calc(100vh - 330px)',
  FULL_SCREEN: 'calc(100vh - 210px)',
} as const

/** Tables: how long the "Copied" chip stays on a clicked cell, and the hint under every table (user, 2026-10-15). */
export const COPIED_MS = 1_200
/** Old-style table toolbar (Columns / Filters / Density): shown on a button the page has not wired up. */
export const TOOLBAR_TEXT = { NOT_HERE: 'Not available on this table' } as const

/** DataGrid body texts (2026-12-01). */
export const GRID_TEXT = { NO_ROWS: 'No records match the current search & filters.', LOADING_PAGE: 'Loading this page…' } as const
export const GRID_HINT = { OPEN_AND_COPY: 'Click a code to copy · double-click a row to open', COPY: 'Click a code to copy' } as const
/**
 * Rows per page chosen by the person (user, 2026-11-02: "give it to the users to add how much they want"; 2026-11-16:
 * every table, inside a limit): any number from 1 to the table's limit (MAX unless the table sets a lower one, e.g. a
 * server list), with these suggestions; kept in this browser per table (STORE_KEY + the table's key).
 */
export const GRID_PAGE_SIZE = {
  LABEL: 'Rows per page', SUGGEST: [25, 50, 100, 200, 500], MAX: 1000, STORE_KEY: 'postfg.rowsPerPage.',
  LIMIT: (max: number) => `max ${max}`,
} as const
/**
 * Only these columns copy on click, in every table (user, 2026-10-19): codes and names people paste elsewhere.
 * Dates, quantities, amounts, statuses and remarks do not. Matched on the column title, any case.
 */
export const COPYABLE_COLUMNS: ReadonlySet<string> = new Set([
  'po number', 'channel', 'brand', 'sale order', 'source', 'po source',
  'sku', 'sku code', 'pep code', 'channel sku', 'channel sku code',
  'facility', 'location', 'location code',
  // Amazon Inbound (2026-10-19): plan and shipment ids, FC.
  'plan', 'fba id', 'fc',
])


/** The day / night switch (components/ThemeToggle.tsx, 2026-11-26). */
export const THEME_TEXT = {
  TO_DARK: 'Lights off 🌙 — switch to dark mode',
  TO_LIGHT: 'Good morning ☀️ — switch to light mode',
} as const
