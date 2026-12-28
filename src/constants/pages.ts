import { MASTER_TABS } from '../lib/data'

/*
 * Sidebar groups and pages. Every path is a backend page key (POST_FG src/constants/auth.ts PAGES): /auth/me returns
 * the user's access for each of them.
 */

export type NavItem = { path: string; label: string }
export type NavGroup = { key: string; label: string; items: NavItem[] }

export const PATHS = {
  LOGIN: '/login',
  MASTERS: '/masters',
  PEP_SKUS: '/masters/pep-skus',
  CHANNEL_SKUS: '/masters/channel-skus',
  CHANNEL_CUSTOMERS: '/masters/channel-customers',
  CHANNEL_LOCATIONS: '/masters/channel-locations',
  WAREHOUSES: '/masters/warehouses',
  /** D2C internal transfer routes (2026-11-03); its own backend page key since 2026-11-26 (Users & Roles > Roles). */
  TRANSFER_ROUTES: '/masters/transfer-routes',
  /** Open PO Working's masters (2026-12-28, PM POSTFG-64 item 5); own backend page key. */
  PO_WORKING_MASTERS: '/masters/po-working',
  OPERATIONS: '/operations',
  PO_OVERVIEW: '/operations/po-overview',
  PO_REVIEW: '/operations/po-review',
  PO_WORKING: '/operations/po-working',
  /** D2C internal transfers (2026-11-03): backend page key /operations/d2c-transfers. */
  D2C_TRANSFERS: '/operations/d2c-transfers',
  /** Channel Pulls (2026-10-30; was Amazon Inbound, same URL + page key): channels pulled by API / robot + Amazon's inbound tabs. */
  AMAZON_INBOUND: '/operations/amazon-inbound',
  SKUS_SHORT: '/operations/skus-short',
  OPS_ANALYTICS: '/operations/analytics',
  PLANNING: '/planning',
  INVENTORY: '/planning/inventory',
  DRR_AGING: '/planning/drr-aging',
  INTRANSIT_STOCK: '/planning/intransit-stock',
  PLANNING_ANALYTICS: '/planning/analytics',
  /** D2C Repunching (2026-12-17): Abhiraj's Repunch Console inside POST_FG (constants/d2cRepunch.ts). */
  D2C_REPUNCH: '/d2c-repunch',
  REPUNCH_ANALYTICS: '/d2c-repunch/analytics',
  REPUNCH_EXPLORER: '/d2c-repunch/explorer',
  REPUNCH_ENGINE: '/d2c-repunch/engine',
  REPUNCH_RAPID: '/d2c-repunch/rapid',
  REPUNCH_RUNS: '/d2c-repunch/runs',
  APPROVALS: '/approvals',
  /** Users & Roles (2026-10-15): backend page key /admin (admin / developer). */
  ADMIN: '/admin',
  /** Feedback (2026-10-29): open to every signed-in person (backend OPEN_PAGES). */
  FEEDBACK: '/feedback',
} as const

/**
 * Pages whose data comes from the API. Every other page still shows the design's sample data, and in dev it is tinted
 * amber with a "Dummy data" strip (see .dummy-data in index.css). Add a page here once it is wired to the backend.
 */
const LIVE_PAGES: ReadonlySet<string> = new Set<string>([
  PATHS.PO_REVIEW, // Processed tab live; In Review and Manual Upload still marked inside the page
  PATHS.ADMIN, // GET /admin/users + /admin/roles
  PATHS.APPROVALS, // GET /approvals/po-reviews (PO reviews only; other approval types not built, hidden)
  PATHS.PEP_SKUS, // GET /masters/pep-skus; fields with no DB column show NOT_IN_DB
  PATHS.CHANNEL_SKUS, // GET /masters/channel-skus; status has no DB column (NOT_IN_DB)
  PATHS.PO_OVERVIEW, // GET /po-overview/shipments + /lines + /filter-options (our POs)
  PATHS.PO_WORKING, // GET /po-working/open-pos + /stock + /masters (2026-12-07); SKU short / Table capacity = empty states until steps 5 / 8
  PATHS.CHANNEL_CUSTOMERS, // GET /masters/channel-customers; legal name, type, GSTIN, terms, margin, PO source = NOT_IN_DB
  PATHS.CHANNEL_LOCATIONS, // GET /masters/channel-locations (details_channels)
  PATHS.WAREHOUSES, // GET /masters/warehouses/pep; no warehouse table, so most PEP facility fields = NOT_IN_DB
  PATHS.TRANSFER_ROUTES, // GET /masters/transfer-routes (d2c_transfer_routes)
  PATHS.PO_WORKING_MASTERS, // GET /po-working/masters/:type
  PATHS.AMAZON_INBOUND, // GET /amazon/inbound/* (inbound plans + shipments)
  PATHS.INVENTORY, // GET /intransit/snapshot (the Daily Snapshot's Sheet35(2), worked out in the browser); DRR / aging / WoW not available yet
  PATHS.INTRANSIT_STOCK, // /intransit: input files, API fetches, report builds
  PATHS.FEEDBACK, // GET /feedback (2026-10-29)
  PATHS.OPS_ANALYTICS, // GET /analytics/po-received (2026-12-15)
  PATHS.PLANNING_ANALYTICS, // GET /intransit/dashboard/* + Sheet35(2) worked out in the browser (2026-12-16)
  PATHS.D2C_TRANSFERS, // GET /d2c-transfers (+ /counts, /options, /:id); Uniware columns empty until phase 4-6
  // D2C Repunching (2026-12-17): no sample data, each page says what it will do until its step is built
  PATHS.REPUNCH_ANALYTICS, PATHS.REPUNCH_EXPLORER, PATHS.REPUNCH_ENGINE, PATHS.REPUNCH_RAPID, PATHS.REPUNCH_RUNS,
])

/**
 * Mark pages that still show sample data: on the laptop (npm run dev) and in builds with VITE_SHOW_DUMMY_MARK=true (the
 * dev deploy sets it, user 2026-10-29: "show the dummy part in dev too"); never in prod.
 */
export const SHOW_DUMMY_MARK = import.meta.env.DEV || import.meta.env.VITE_SHOW_DUMMY_MARK === 'true'

/** Query parameters that keep a page's tab / view in the address (lib/urlState.ts): kept on refresh, shareable. */
export const URL_PARAM = { TAB: 'tab', SECTION: 'section', VIEW: 'view', DAYS: 'days', TEAM: 'team', ITEM: 'item', WINDOW: 'window' } as const

export const isDummyPage = (path: string) => SHOW_DUMMY_MARK && !LIVE_PAGES.has(path)

/**
 * Pages that open with the sidebar collapsed to its rail (wide tables; user, 2026-10-14). Temporary: the person's own
 * expand / collapse choice is back on the other pages; hovering the rail peeks it, its expand button opens it.
 */
export const RAIL_PAGES: ReadonlySet<string> = new Set<string>([PATHS.PO_OVERVIEW, PATHS.D2C_TRANSFERS])

/** Open PO Working's tabs (2026-12-01): ?tab=skus-short = SKUs Short (was its own page). */
export const PO_WORKING_TAB_PARAM = 'tab'
export const PO_WORKING_TABS = { POS: 'pos', COMPLETE: 'complete', SKUS_SHORT: 'skus-short', PLANNING: 'planning', TRANSFERS: 'transfers', CAPACITY: 'capacity', STOCK: 'stock', MASTERS: 'masters' } as const
export type PoWorkingTab = (typeof PO_WORKING_TABS)[keyof typeof PO_WORKING_TABS]
export const PO_WORKING_TAB_LABEL: Record<PoWorkingTab, string> = { pos: 'PO level', complete: 'Complete Orders', 'skus-short': 'SKU short', planning: 'Planning requests', transfers: 'Transfers', capacity: 'Table capacity', stock: 'Daily stock', masters: 'Settings' }

/** Where the app opens after sign-in. */
export const HOME_PATH = PATHS.PO_OVERVIEW

/** Masters page tab per URL (the tab labels come from the design's MASTER_TABS). */
export const MASTER_TAB_BY_PATH: Record<string, string> = {
  [PATHS.PEP_SKUS]: MASTER_TABS[0],
  [PATHS.CHANNEL_SKUS]: MASTER_TABS[1],
  [PATHS.CHANNEL_CUSTOMERS]: MASTER_TABS[2],
  [PATHS.CHANNEL_LOCATIONS]: MASTER_TABS[3],
  [PATHS.WAREHOUSES]: MASTER_TABS[4],
  [PATHS.TRANSFER_ROUTES]: MASTER_TABS[5],
  [PATHS.PO_WORKING_MASTERS]: MASTER_TABS[6],
}

/*
 * Every page has its OWN backend page key (2026-11-26, user: "Transfer Routes in Roles, and dynamic: whatever page comes
 * later must be there"). No page borrows another page's access any more (Transfer Routes used Warehouses'): a page
 * the backend does not know gets no access (hidden), so a new page shows up only once it is in the backend's PAGES,
 * and then it is in Users & Roles > Roles by itself.
 */

export const NAV_GROUPS: NavGroup[] = [
  {
    key: PATHS.MASTERS,
    label: 'Masters',
    items: Object.entries(MASTER_TAB_BY_PATH).map(([path, label]) => ({ path, label })),
  },
  {
    key: PATHS.OPERATIONS,
    label: 'B2B/B2C Operations',
    items: [
      // PO Processing & Review first, then PO Overview (user, 2026-10-26).
      { path: PATHS.PO_REVIEW, label: 'PO Processing & Review' },
      // Renamed 2026-12-01 (user); addresses unchanged.
      { path: PATHS.PO_OVERVIEW, label: 'PO Overview (PEP IMS)' },
      { path: PATHS.PO_WORKING, label: 'Open PO Working' },
      { path: PATHS.D2C_TRANSFERS, label: 'D2C Internal Transfers' },
      { path: PATHS.AMAZON_INBOUND, label: 'Channel Pulls' },
      // SKUs Short: a tab of Open PO Working since 2026-12-01 (user); its old address opens that tab.
      { path: PATHS.OPS_ANALYTICS, label: 'Analytics' },
    ],
  },
  {
    key: PATHS.PLANNING,
    label: 'Demand Planning',
    items: [
      { path: PATHS.INVENTORY, label: 'Inventory Calculation' },
      { path: PATHS.INTRANSIT_STOCK, label: 'In-transit Stock' },
      { path: PATHS.DRR_AGING, label: 'DRR & Aging' },
      { path: PATHS.PLANNING_ANALYTICS, label: 'Analytics' },
    ],
  },
  {
    key: PATHS.D2C_REPUNCH,
    label: 'D2C Repunching',
    items: [
      { path: PATHS.REPUNCH_ANALYTICS, label: 'Analytics' },
      { path: PATHS.REPUNCH_EXPLORER, label: 'Explorer & Lookup' },
      { path: PATHS.REPUNCH_ENGINE, label: 'D2C Repunch Engine' },
      { path: PATHS.REPUNCH_RAPID, label: 'Rapid Repunch' },
      { path: PATHS.REPUNCH_RUNS, label: 'Run Monitor' },
    ],
  },
  { key: PATHS.APPROVALS, label: 'Approvals', items: [] },
  { key: PATHS.ADMIN, label: 'Users & Roles', items: [] },
  { key: PATHS.FEEDBACK, label: 'Feedback', items: [] },
]
