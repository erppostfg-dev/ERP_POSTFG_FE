/*
 * In-transit stock (Demand Planning > In-transit Stock, Inventory Calculation's data). Backend: POST_FG
 * src/routes/intransit.routes.ts.
 */

export const INTRANSIT_ENDPOINT = '/intransit'

/** How often a queued / running build or fetch is re-read. */
export const INTRANSIT_POLL_MS = 3000

/** stopped: by a person (Stop), or a build nobody answered the new-SKU question for (POST_FG, 2026-11-02). */
export const RUN_STATUS = { QUEUED: 'queued', RUNNING: 'running', SUCCEEDED: 'succeeded', FAILED: 'failed', STOPPED: 'stopped' } as const
export type RunStatus = (typeof RUN_STATUS)[keyof typeof RUN_STATUS]

export const RUN_STATUS_LABEL: Record<RunStatus, string> = { queued: 'Queued', running: 'Running', succeeded: 'Done', failed: 'Failed', stopped: 'Stopped' }
export const RUN_STATUS_TONE: Record<RunStatus, 'info' | 'warn' | 'ok' | 'crit' | 'neutral'> = { queued: 'info', running: 'warn', succeeded: 'ok', failed: 'crit', stopped: 'neutral' }

/** A build's steps (options.step) besides 'fetching <source>' (POST_FG INTRANSIT_STEP). */
export const BUILD_STEP = {
  BUILDING: 'building', AWAITING_ANSWERS: 'awaiting-answers', AWAITING_UPLOAD: 'awaiting-upload', INPUTS_BOOK: 'saving the input files', SAVING: 'saving to S3',
} as const

/** Stop a build or fetch (POST_FG POST /intransit/runs/:id/stop, 2026-11-02). */
export const STOP_TEXT = {
  BUTTON: 'Stop',
  BUILD_BUTTON: 'Stop build',
  BUSY: 'Stopping…',
  CONFIRM_FETCH: (what: string) => `Stop the ${what} fetch? You can then upload its file by hand. A build waiting for it stops too.`,
  CONFIRM_BUILD: 'Stop this build? Nothing of it is saved; build again when ready.',
  ASKED: 'Stop asked: it stops within a few seconds (unless it is already saving its files).',
  BY: (name: string | null) => `Stopped by ${name ?? 'someone'}`,
} as const

/** The input files workbook of a build (POST_FG INPUTS_BOOK_FILE): every daily input, a dated tab each; the mail links to it. */
export const INPUTS_BOOK = {
  FILE: 'Inputs.xlsx',
  BUTTON: 'Input files',
  TITLE: 'Every input file of this build in one workbook, a dated tab each',
  /** The mail's link: /planning/intransit-stock?run=<id>&get=inputs */
  PARAM_RUN: 'run',
  PARAM_GET: 'get',
  GET_VALUE: 'inputs',
  DOWNLOADING: (id: string) => `Downloading the input files of build #${id}…`,
  GONE: (id: string, why: string) => `The input files of build #${id} could not be downloaded: ${why}`,
} as const

/** SKU / mapping issues a build stopped to ask about (POST_FG sku-fill.ts / POST /intransit/runs/:id/issues, 2026-11-02). */
export const NEW_SKU_TEXT = {
  STEP: (n: number) => `Waiting for your answer on ${n} SKU / mapping issue${n === 1 ? '' : 's'}`,
  TITLE: (n: number) => `${n} SKU / mapping issue${n === 1 ? '' : 's'} to decide`,
  SUB: (mins: number) => `Fix each one, or Ignore it for this build (it is counted as before and asked again next time). Fixes are saved to the masters. The build carries on once all are answered; with no answer it stops in ${mins} min.`,
  VIEW_ONLY: 'An editor of In-transit Stock answers these.',
  SUBMIT: 'Save answers and continue',
  SAVING: 'Saving…',
  ALL_IGNORE: 'Ignore all for now',
  SAVED: (fixed: number, ignored: number) => `Saved: ${fixed} fixed, ${ignored} ignored for this build. The build carries on.`,
  KIND: { sku: 'SKU', code: 'Marketplace code', combo: 'Combo not in Split1', 'final-sku': 'Final SKU code missing', location: 'Location not found' } as Record<string, string>,
  ACTION: {
    consider: 'Consider', 'not-consider': "Don't consider", ignore: 'Ignore', 'add-split1': 'Add to Split1', map: 'Map to base', 'set-location': 'Set location',
  } as Record<string, string>,
  PICK_LOCATION: 'Pick a city…',
  AUTO: 'filled by the build (20% of MRP when no COGS)',
} as const

/** A fetch of a build failed: upload its files by hand or go on with the earlier copies (POST_FG awaiting-upload, 2026-11-02). */
export const UPLOAD_PAUSE_TEXT = {
  STEP: (source: string) => `Waiting: upload the ${source} files by hand`,
  TITLE: (source: string) => `The ${source} fetch did not bring every file`,
  SUB: (mins: number) => `Upload them by hand below: the build carries on by itself once they are in. Or continue with the earlier copies. With nothing done it stops in ${mins} min.`,
  CONTINUE: 'Continue with the earlier copies',
  CONTINUING: 'Continuing…',
  IN: 'uploaded',
} as const

export const SOURCES = ['amazon', 'uniware', 'flipkart', 'myntra'] as const
export type Source = (typeof SOURCES)[number]

/** Shipment_Status / PO_Format: read from PEPIMS's tracker when the report is built (POST_FG PEPIMS_CONNECTOR). */
export const PEPIMS_CONNECTOR = 'pepims'
export const PEPIMS_TEXT = {
  LABEL: 'PEPIMS',
  ON: 'Read when you build (last 90 days)',
  FILE: 'read from PEPIMS when you build',
  STEP: 'Reading POs from PEPIMS',
} as const

/** What each connector fetches, and the one-export choices it takes ("only"). */
export const SOURCE_INFO: Record<Source, { label: string; sub: string; only: { key: string; label: string }[] }> = {
  amazon: {
    label: 'Amazon SP-API',
    sub: 'Amazon_SOH.csv (FBA ledger, latest full day) and Amazon_GRN.csv (inbound shipments of Shipment_Status). A few minutes.',
    only: [{ key: 'soh', label: 'SOH only' }, { key: 'grn', label: 'GRN only' }],
  },
  uniware: {
    label: 'Uniware',
    sub: 'Export-B2B Sale Orders, Purchase_Order, Export-Inventory Snapshot and Export-Shelfwise Inventory (optional, for the Shelfwise_Inventory sheet), one export per facility. Can take up to an hour.',
    only: [
      { key: 'b2b', label: 'B2B Sale Orders only' }, { key: 'po', label: 'Purchase Orders only' }, { key: 'inventory', label: 'Inventory Snapshot only' },
      { key: 'shelfwise', label: 'Shelfwise Inventory only' },
    ],
  },
  // the Seller Hub robot (POST_FG sources/flipkart-seller-hub.ts, 2026-10-28): a headless browser, OTP read from the intake mailbox
  flipkart: {
    label: 'Flipkart Seller Hub',
    sub: 'FK_SOH.csv (Current Inventory) and FK_GRN.csv (Bulk Consignment File), downloaded from Seller Hub by a robot. About 2 minutes.',
    only: [{ key: 'soh', label: 'SOH only' }, { key: 'grn', label: 'GRN only' }],
  },
  // the Partner Portal robot (POST_FG sources/myntra-partner-portal.ts, 2026-10-28): email + password login, team PARTNER_SELLER
  myntra: {
    label: 'Myntra Partner Portal',
    sub: 'Myntra_GRN.csv (Lot View, last year) and Myntra_SOH.csv (Seller_Inventory_Report, prepared by Myntra), downloaded by a robot. About 5 minutes.',
    only: [{ key: 'soh', label: 'SOH only' }, { key: 'grn', label: 'GRN only' }],
  },
}

/** Combo check files next to each report (POST_FG COMBO_CHECK) and the Reports tab that shows them. */
export const COMBO_FILES = { ALERT: 'combos_not_in_split1.csv', SPLIT1_ROWS: 'split1_rows_to_add.csv' } as const
export const COMBO_TAB = 'combos'
/** Most units of one component in a combo (POST_FG SPLIT1.MAX_QTY). */
export const SPLIT1_MAX_QTY = 50

/** Report sheets shown as tables on the Reports tab (exact sheet names in the workbook), after the Summary. */
export const REPORT_TABLES = ['Sheet35(2)', 'Full_Shipment_Enhanced', 'Final Sheet35(2)'] as const
/** The names the page shows for them (user, 2026-10-28); the sheet names above stay as the workbook has them. */
export const REPORT_TABLE_LABEL: Record<(typeof REPORT_TABLES)[number], string> = {
  'Sheet35(2)': 'SKU × Location',
  Full_Shipment_Enhanced: 'Full_Shipment_Enhanced',
  'Final Sheet35(2)': 'Final Stock',
}

export const INTRANSIT_TABS = [
  { key: 'run', label: 'Daily run' },
  { key: 'history', label: 'History' },
  { key: 'masters', label: 'Masters' },
] as const
export type IntransitTab = (typeof INTRANSIT_TABS)[number]['key']

export const INTRANSIT_TEXT = {
  TITLE: 'In-transit Stock',
  SUB: "Bring each day's files together and build the in-transit report. The latest report feeds Inventory Calculation.",
  NO_REPORT: 'No in-transit report has been built yet. Build one in Demand Planning > In-transit Stock.',
  NO_DRR: 'DRR, days of cover and Δ WoW need sales-rate data, which the in-transit report does not have yet.',
  /** Inventory Calculation's banner when the asked day has no final build (user, 2026-10-26). */
  LATEST_MISSING: (requested: string, shown: string, runId: string) =>
    `There is no final build for ${requested} yet. Showing the last successful build: ${shown} (report #${runId}).`,
  OFFLINE: 'The server could not be reached: showing the copy saved in this browser.',
  HIDDEN_ROWS: (n: number) => `${n.toLocaleString('en-IN')} rows marked Consider? = No are hidden.`,
  NOT_IN_MASTER: 'not in master',
} as const

/**
 * The page's two reports (2026-12-02): B2C = the in-transit report as before; B2B = quick-commerce channels (?report=b2b).
 * Dashboard (2026-12-13, ?report=dashboard): both reports' figures for a day, their splits and trend (intransit/dashboard).
 */
export const INTRANSIT_REPORTS = [
  { key: 'b2c', label: 'B2C' },
  { key: 'b2b', label: 'B2B (quick-commerce)' },
  { key: 'dashboard', label: 'Dashboard' },
] as const
export type IntransitReport = (typeof INTRANSIT_REPORTS)[number]['key']
export const INTRANSIT_REPORT_PARAM = 'report'

/** The B2B (quick-commerce) report's words (POST_FG /intransit/qc, 2026-12-02). */
/** A portal report's state on the B2B page (POST_FG result.portals[].status, 2026-12-03). */
export const QC_PORTAL_STATUS_TEXT: Record<string, { label: string; tone: 'ok' | 'warn' | 'crit' | 'info' | 'neutral' }> = {
  fetched: { label: 'Fetched', tone: 'ok' },
  already: { label: 'Fetched earlier today', tone: 'ok' },
  waiting: { label: 'Being prepared - earlier copy used', tone: 'info' },
  login_needed: { label: 'Login needed', tone: 'warn' },
  failed: { label: 'Failed', tone: 'crit' },
  skipped: { label: 'Skipped', tone: 'neutral' },
}
export const QC_PORTAL_NAME: Record<string, string> = { zepto: 'Zepto', purplle: 'Purplle', instamart: 'Instamart', nykaa: 'Nykaa', blinkit: 'Blinkit' }

/** The B2B report's in-transit Stock Types of builds of 2026-12-10: each PO line's Final Status. */
export const QC_STATUSES = ['Working', 'Working Hold', 'RTS', 'Intransit', 'Manual Check'] as const
export type QcStatus = (typeof QC_STATUSES)[number]

/**
 * The B2B report's Stock Types in the flow's order (2026-12-11, BE QC_FLOW): Unallocated in Uniware, then the PO's
 * stage (Working, Working Hold, RTS, Dispatched = Intransit), Manual Check (stage unknown).
 */
export const QC_FLOW = ['Unallocated (Uniware)', 'Working', 'Working Hold', 'RTS', 'Dispatched', 'Manual Check'] as const
export type QcFlowType = (typeof QC_FLOW)[number]
/** Total In-transit = Working + RTS + Dispatched. */
export const QC_TOTAL_INTRANSIT: readonly QcFlowType[] = ['Working', 'RTS', 'Dispatched']

export const QC_TEXT = {
  INTRO: 'Zepto, Blinkit, Instamart, Nykaa, Purplle and BigBasket: their stock on hand from the portals, and our shipments to them in transit, worked out with the same rules as the B2C report (a PO delivered more than 10 days ago with no GRN counts as received).',
  FILES: "The day's files",
  FILES_SUB: 'Stock on hand: upload the portal file each day (an earlier copy is used until then). GRN: each file is added to a 95-day history; Instamart, Blinkit and BigBasket GRNs are read from their mails at each build.',
  SOH: 'Stock on hand',
  GRN: 'GRN',
  SOH_NONE: 'No copy in the last 30 days: left out of the build',
  SOH_EARLIER: 'Earlier copy:',
  GRN_NONE: 'No GRN history yet: upload a GRN file',
  GRN_NONE_MAIL: 'No GRN history yet: read from the mails at the next build for today',
  BY_MAIL: 'Comes by mail:',
  UPLOAD: 'Upload',
  ADD_GRN: 'Add GRN file',
  BUILD: 'B2B build',
  BUILD_FOR: 'Build B2B report for',
  BUILDING: 'Building…',
  DOWNLOAD: 'Workbook',
  USED: 'Used',
  FILES_USED: 'Files used',
  FILES_OLD: (n: number) => `${n} file${n === 1 ? '' : 's'} could not be had fresh: an earlier copy (or none) was used - shown first.`,
  FILES_ALL_FRESH: "Every file was the day's own copy (fetched or read at the time of the build).",
  FILES_NONE: 'This build did not record its files.',
  EARLIER: 'Earlier B2B builds',
  LOAD_FAILED: 'Could not load the B2B report',
  STARTED_TODAY: 'B2B build queued: it reads the GRN mails and PEPIMS first, then builds (a few minutes).',
  STARTED_TODAY_PORTALS: 'B2B build queued: it fetches the Zepto, Purplle, Instamart, Nykaa and Blinkit files, reads the GRN mails and PEPIMS, then builds (up to about 30 minutes).',
  FETCH_PORTALS: 'Fetch from the portals first (Zepto, Purplle, Instamart, Nykaa, Blinkit)',
  PORTALS: 'Portal robots',
  PORTALS_SUB: 'Zepto stock on hand + GRN, Purplle GRN, Instamart stock on hand, Nykaa stock on hand + GRN and Blinkit stock on hand, fetched at each build for today. Each report is requested once a day; a later build only collects it. Nykaa uses a login a person connects (below); a CAPTCHA or bot check stops that portal until tomorrow (upload by hand).',
  PORTALS_OFF: (reason: string) => `Portal robots run only on the live server (${reason}): upload these files by hand.`,
  PORTALS_LOOK_ONLY: 'Look only: the robots log in and look at the report lists, nothing is requested (QC_ROBOTS_LOOK_ONLY).',
  PORTAL_NOT_YET: 'Not fetched yet today',
  REQUESTED: 'requested',
  DOWNLOADED: 'downloaded',
  STARTED_PAST: (day: string) => `B2B build for ${day} queued: it uses the files and GRN history as they were that day.`,
  UNALLOCATED_TITLE: 'What Uniware still has to allocate or cannot fulfil (Unallocated + Unfulfillable) on POs in Working or Working Hold; counted in Total units, GMV and COGS',
  TOTAL_INTRANSIT: 'Total in-transit',
  TOTAL_INTRANSIT_TITLE: 'Working + RTS + Dispatched',
  DISPATCHED_TITLE: "Shipped, not yet GRN'd by the channel (Intransit in the B2C report)",
  MANUAL_POS: 'Manual Check POs',
  MANUAL_POS_TITLE: 'POs whose stage could not be told (no pick list, or no PEPIMS status); Manual Check shows all their units, allocated or not',
  MAIL_PREVIEW: 'Mail preview',
  SEND_MAIL: 'Send mail',
  SEND_CONFIRM: 'Send to the B2B daily report list?',
  MAILED: (id: string, to: string[]) => `B2B report #${id} mailed to ${to.length} ${to.length === 1 ? 'person' : 'people'} (${to.join(', ')}).`,
} as const

/** CSV viewer: rows per page (server max 500) and the pause before a search is sent. */
export const CSV_VIEWER_PAGE = 100
export const CSV_SEARCH_DELAY_MS = 300

/** Files in a picked / dropped folder that are never inputs: OS files, Office lock files, hidden files. */
export const IGNORED_FILE_RE = /^(\.|~\$)|^(thumbs\.db|desktop\.ini)$/i

/** SKU × Facility columns: the report's channel types, in the design's order (any other type follows). */
export const FACILITY_COLUMNS: { type: string; label: string }[] = [
  { type: 'GGNMWH', label: 'GGN MWH' },
  { type: 'MUMMWH', label: 'MUM MWH' },
  { type: 'DarkStore', label: 'DarkStore' },
  { type: 'D2C', label: 'D2C' },
  { type: 'Return', label: 'Return' },
  { type: 'B2C', label: 'B2C (marketplaces)' },
]

/** Connect Myntra: the robot's login from the person's own Chrome (ERP Robot Login extension, 2026-11-02). */
export const ROBOT_LOGIN_TEXT = {
  BUTTON: 'Connect Myntra',
  BUSY: 'Connecting…',
  NEEDED: 'Myntra login needed: log in at partners.myntrainfo.com in Chrome (team FBM/PPMP/MDirect), then press Connect Myntra.',
  MISSING: 'Connect Myntra needs the ERP Robot Login extension in this Chrome (ask the tech team to install it). Then log in at partners.myntrainfo.com and press Connect Myntra again.',
  SAVED: (cookies: number, run: string) => `Myntra login saved (${cookies} cookies). Checking it now with a GRN fetch (#${run}): when that is done, the robot can fetch Myntra again.`,
  SAVED_NO_CHECK: (why: string) => `Myntra login saved, but the check fetch did not start: ${why}`,
  FAILED: (why: string) => `Myntra not connected: ${why}`,
}

/** The Nykaa robot's login, connected from a person's Chrome (B2B page, 2026-12-14). */
export const QC_NYKAA_LOGIN_TEXT = {
  TITLE: 'Nykaa login',
  BUTTON: 'Connect Nykaa',
  BUSY: 'Connecting…',
  HINT: "Connect shortly before the day's build: log in to seller.nykaa.com in this Chrome with the shared team login first (solve any picture check yourself).",
  SAVED: 'Nykaa login saved. The next B2B build for today uses it.',
  LIFTED: "Today's CAPTCHA stop is lifted once: the next build tries Nykaa again.",
  STILL_BLOCKED: "Nykaa showed a CAPTCHA again today - the robot stays off Nykaa until tomorrow. Upload today's Nykaa files by hand.",
  NO_EXT: 'Connect Nykaa needs the ERP Robot Login extension (1.2.0 or later) in this Chrome (ask the tech team to install it). Then log in at seller.nykaa.com and press Connect Nykaa again.',
  FAILED: (why: string) => `Nykaa not connected: ${why}`,
  ROBOTS_OFF: 'Robots do not run on this server - this login is not used here.',
  MISSING: 'Nykaa is not connected - press Connect Nykaa (log in to seller.nykaa.com in your Chrome first), or upload the Nykaa files by hand.',
  STATE: { connected: 'Connected', stopped: 'Stopped working', missing: 'Not connected', blocked: 'CAPTCHA today' },
  CONNECTED: (at: string, who: string, worked: string | null) => `Connected at ${at} by ${who}${worked ? ` - last worked at ${worked}` : ' - not used yet; the next build uses it'}.`,
  STOPPED: (dead: string, at: string, who: string, worked: string | null) =>
    `Stopped working at ${dead} (connected at ${at} by ${who}${worked ? `, last worked at ${worked}` : ', never worked for the robot'}) - press Connect Nykaa again.${worked ? '' : ' If this keeps happening, Nykaa may not accept the login from the server - then Nykaa stays upload-by-hand.'}`,
  BLOCKED: (at: string, reopened: boolean) => `Nykaa showed a CAPTCHA at ${at} - ${reopened ? 'not opened again today' : 'press Connect Nykaa to let the robot try once more today'}; or upload by hand.`,
}

/** A failed Myntra fetch whose cause is the login (the robot's own messages), so Connect Myntra is what helps. */
export const isMyntraLoginError = (error: string | null | undefined) => !!error && /login form did not open|login did not open|bot check|team chooser/i.test(error)

/** The weekly Uniware facility check (POST_FG facility-check.service.ts, 2026-10-30): banner + review drawer. */
export const FACILITY_CHECK_TEXT = {
  BANNER: (added: number, gone: number) => [
    added ? `${added} facilit${added === 1 ? 'y is' : 'ies are'} enabled in Uniware but not in the in-transit report` : '',
    gone ? `${gone} facilit${gone === 1 ? 'y is' : 'ies are'} no longer enabled in Uniware but still exported / counted` : '',
  ].filter(Boolean).join('; '),
  FAILED: (error: string) => `The last Uniware facility check failed: ${error}`,
  CHECKED: (when: string) => `checked ${when}`,
  REVIEW: 'Review',
  TITLE: 'Uniware facility check',
  VIEW_ONLY: 'You can see the list; an editor of In-transit Stock or Warehouses adds or stops facilities.',
  NEW_TITLE: (n: number) => `New in Uniware (${n})`,
  NEW_SUB: 'Enabled in Uniware, but neither exported nor counted as stock here. Pick its stock bucket and Add: it is exported from the next Uniware fetch and counted from the next build. Not stock = never asked again.',
  DISABLED_TITLE: (n: number) => `No longer enabled in Uniware (${n})`,
  DISABLED_SUB: 'Still exported / counted here, but Uniware no longer has them enabled (or our Uniware user cannot see them). Stop = no longer exported nor counted.',
  NONE: 'None.',
  NO_NAME: 'no name in Uniware',
  NOT_IN_MASTER: 'not in Warehouses yet (Add creates it)',
  SUGGESTED: (label: string) => `looks like ${label}`,
  PICK: 'Pick a bucket',
  ADD: 'Add',
  NOT_STOCK: 'Not stock',
  STOP: 'Stop exporting',
  EXPORTED: 'exported',
  SAVING: 'Saving…',
  ADDED: (code: string, label: string) => `${code} added as ${label}: exported from the next Uniware fetch, counted from the next build.`,
  IGNORED: (code: string) => `${code} marked not stock: it will not be asked again.`,
  STOPPED: (code: string) => `${code} is no longer exported nor counted.`,
} as const

/** The in-transit mail's workbooks next to each build (POST_FG MAIL_FILES, 2026-10-30). */
export const MAIL_FILES = { STOCK: 'Stock.xlsx', B2C: 'B2C-Format-Data-Planning.xlsx' } as const
export const MAIL_FILE_LABEL: Record<string, string> = { [MAIL_FILES.STOCK]: 'Stock', [MAIL_FILES.B2C]: 'B2C format' }
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** The name a workbook is mailed with: Stock-30Oct'26.xlsx, B2C-Format-Data-Planning-30Oct.xlsx (as POST_FG mailFileName). */
export const mailFileName = (file: string, asOf: string) => {
  const [y, m, d] = asOf.split('-')
  const day = `${d}${MONTH_SHORT[Number(m) - 1] ?? m}`
  return file === MAIL_FILES.STOCK ? `Stock-${day}'${y.slice(2)}.xlsx` : `${file.replace(/\.xlsx$/, '')}-${day}.xlsx`
}

/** The build's WH tables (POST_FG stages/wh-summary.ts): the stock, and under it the unsynced (quarantined) stock (2026-12-02). */
export const WH_TABLE = {
  HEAD: ['WHs', 'GMV', 'Units', 'COGS (With Tax)', 'COGS Split'],
  UNSYNCED_TITLE: 'Unsynced inventory (quarantined, not in the total stock)',
} as const

// ---- In-transit Dashboard (2026-12-13, plan intransit-dashboard-plan-v2; POST_FG src/modules/intransit/dashboard) ----

/** Its endpoints, under INTRANSIT_ENDPOINT (POST_FG INTRANSIT_ROUTES.DASHBOARD_*). */
export const DASH_ENDPOINTS = { DAY: '/dashboard/day', TREND: '/dashboard/trend', BRANDS: '/dashboard/brands' } as const

export const DASH_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'splits', label: 'Splits' },
  { key: 'trend', label: 'Trend' },
  { key: 'sku', label: 'SKU & issues' },
] as const
export type DashTab = (typeof DASH_TABS)[number]['key']

export const DASH_SCOPES = [
  { key: 'both', label: 'Both' },
  { key: 'b2c', label: 'B2C' },
  { key: 'b2b', label: 'B2B' },
] as const
export type DashScope = (typeof DASH_SCOPES)[number]['key']

export const DASH_METRICS = [
  { key: 'units', label: 'Units' },
  { key: 'gmv', label: 'GMV' },
  { key: 'cogs', label: 'COGS' },
] as const
export type DashMetric = (typeof DASH_METRICS)[number]['key']

export type DashSplitBy = 'group' | 'entity' | 'channel' | 'brand'
/** The Splits tab's ways to group (B2B: Entity / Brand only when the build saved its Sheet35(2)). */
export const DASH_SPLITS: Record<'b2c' | 'b2b', { key: DashSplitBy; label: string }[]> = {
  b2c: [{ key: 'group', label: 'WH row' }, { key: 'entity', label: 'Entity' }, { key: 'channel', label: 'Channel Name' }, { key: 'brand', label: 'Brand' }],
  b2b: [{ key: 'group', label: 'Channel' }, { key: 'entity', label: 'Entity' }, { key: 'brand', label: 'Brand' }],
}
/** "All stock types" in the Splits tab's filter. */
export const DASH_ALL_STOCK = 'all'

/** The B2C WH table's rows in the mail's order (POST_FG stages/wh-summary.ts WH_ROWS). */
export const DASH_WH_ROWS = [
  'MWH - Delhivery GGN', 'D2C WH - Delhivery GGN', 'MWH - Delhivery MUM', 'D2C WH - Delhivery MUM', 'MWH - Beyond KOL', 'D2C WH - Beyond KOL',
  'D2C WH - SR & DL', 'DarkStore', 'B2C (Amazon/FK/Myntra)',
] as const
export type DashWhRow = (typeof DASH_WH_ROWS)[number]

/** The B2B report's channels (POST_FG QC_CHANNELS names = the Channel type of their Sheet35(2) rows). */
export const DASH_QC_CHANNELS = ['Zepto', 'Blinkit', 'Instamart', 'Nykaa', 'Purplle', 'BigBasket'] as const

/** Sheet35(2) Stock Types: the stock on hand, the B2C in-transit one. */
/** B2C Stock Types; Unsynced = quarantined stock, in Sheet35(2) since 2026-12-14, never in the totals. */
export const DASH_STOCK = { SOH: 'SOH', INTRANSIT: 'Intransit', UNSYNCED: 'Unsynced' } as const

/**
 * The B2C PO stages shown on the "PO stage (shipment units)" strip: Summary_Dashboard rows (Final Status, Total Units of
 * the shipments, before the combo split; POST_FG stages/shipments.ts STATUS_ORDER) - not the SKU-level stock.
 */
export const B2C_PO_STAGES = ['PO Created', 'Working', 'Working Hold', 'RTS', 'Intransit', 'Manual Check'] as const
export const B2C_PO_TOTAL = 'TOTAL INTRANSIT'
export const B2C_SUMMARY_COLS = { STATUS: 'Final Status', UNITS: 'Total Units', SHIPMENTS: 'Shipments' } as const

/** Trend: the default and longest span (POST_FG DASH_TREND DAYS_DEFAULT / DAYS_MAX). */
export const DASH_TREND_DAYS = { DEFAULT: 30, MAX: 90, CHOICES: [14, 30, 60, 90] } as const
/** Days of the day ribbon on top. */
export const DASH_RIBBON_DAYS = 14

/** Report sheets counted as issues (their row counts in sheetRows), opened in the table viewer (POST_FG DASH_ISSUE_SHEETS). */
export const DASH_ISSUE_SHEETS: Record<'b2c' | 'b2b', readonly string[]> = {
  b2c: [
    'Missing_Items_Report', 'PO_Not_Found_in_Export_B2B', 'Final SKU Not Mapped', 'Final SKU Code Missing', 'SKU not available in Split1',
    'SKU not available in Split2', 'SKU not available in Sheet35(2)',
  ],
  b2b: [
    'Missing_Items_Report', 'PO_Not_Found_in_Export_B2B', 'Final SKU Not Mapped', 'Final SKU Code Missing', 'SKU not available in Split1',
    'SKU not available in Split2', 'SKU not available in Sheet35(2)',
  ],
}

/** The day's Sheet35(2) (B2C: the Daily Snapshot's; B2B: the build's sheets/, new builds only). */
export const DASH_SHEET = 'Sheet35(2)'

export type BrandFrom = 'master' | 'code' | 'unknown'
/** Brands (POST_FG GET /intransit/dashboard/brands): the CSV's columns, the browser cache key, the guess for SKUs not in it. */
export const DASH_BRAND = {
  CACHE_KEY: 'dash:brands',
  COLS: { SKU: 'SKU Code', BRAND: 'Brand', FROM: 'Brand from' },
  UNKNOWN: 'Unknown',
  /** A SKU with no brand in the SKU master: guessed from its code (user 2026-12-13), the same rules as POST_FG DASH_BRAND.PREFIX_RULES. */
  PREFIX_RULES: [[/^HYP/i, 'Hyphen'], [/^(MCAF|MCF)/i, 'mCaffeine'], [/MCAF/i, 'mCaffeine']] as [RegExp, string][],
} as const

/** Chart colours (stock types / lines), in order. */
export const DASH_COLORS = ['#4f46e5', '#0ea5e9', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#64748b', '#ec4899'] as const

/** The dashboard's words. */
export const DASH_TEXT = {
  DAY_HINT: "Day = the report's day (the day it was built for), not the day it ran.",
  LATEST_MISSING: (what: string, requested: string, shown: string, runId: string) =>
    `${what}: there is no final build for ${requested}. Showing the last one before it: ${shown} (report #${runId}).`,
  NONE: (what: string) => `${what}: no final build on or before this day.`,
  LOADING: 'Loading…',
  LOAD_FAILED: 'Could not load the dashboard',
  TRY_AGAIN: 'Try again',
  SHEET_LOADING: 'Reading Sheet35(2)…',
  SHEET_FAILED: (why: string) => `Sheet35(2) could not be read: ${why}`,
  SHEET_OTHER_RUN: (sheetRun: string, reportRun: string) => `Sheet35(2) is from build #${sheetRun}, the figures from report #${reportRun}.`,
  B2B_TOTALS_ONLY: 'Totals only for this build: it did not save its Sheet35(2) (B2B builds from the dashboard release on do).',
  DIFFERS: (n: number) => `Figures differ from report by ${Math.round(n).toLocaleString('en-IN')} units (worked out here from Sheet35(2)).`,
  HEADLINE: 'Total, GMV and COGS = the WH table of the mail',
  TOTAL: 'Total units',
  GMV: 'GMV',
  COGS: 'COGS',
  SOH: 'Stock on hand',
  INTRANSIT: 'In transit',
  TOTAL_INTRANSIT: 'Total in-transit',
  UNSYNCED: 'Unsynced (quarantined)',
  UNSYNCED_HINT: 'not in the total stock',
  NOT_IN_WH: (units: number, gmv: string) => `Not in WH table: ${Math.round(units).toLocaleString('en-IN')} units (${gmv}) of Consider? = Yes rows whose channel type / location has no WH row - left out of the total, as in the mail.`,
  PO_STAGE: 'PO stage (shipment units)',
  PO_STAGE_SUB: "Summary_Dashboard: the shipments' units by Final Status, before the combo split - not the SKU stock above.",
  SOH_VS_IT: 'Stock on hand vs in transit (from Sheet35(2))',
  VS_PREV: (day: string) => `vs ${day}`,
  B2B_FLOW: 'Flow by channel',
  B2B_NO_FLOW: 'This build has no per-stage units (before 10 Dec): stock on hand and in transit only.',
  WH_TABLE: 'WH table',
  TREND_GAPS: 'A gap = no final build that day (nothing carried forward).',
  TREND_EMPTY: 'No builds in this span.',
  TREND_DAYS: 'Days',
  ISSUES: 'Issue sheets',
  ISSUES_NONE: 'No issue sheet has rows.',
  OPEN: 'Open',
  OPEN_LATER: 'counts only for this build',
  STALE: 'Inputs not of the day',
  STALE_NONE: "Every input was the day's own copy.",
  PORTALS: 'Portal robots',
  WARNINGS: 'Warnings',
  SKU_FIND: 'Find a SKU (code or name)…',
  SKU_HINT: 'Type at least 2 letters of a SKU code or name.',
  SKU_MANY: (n: number, shown: number) => `${n.toLocaleString('en-IN')} rows match; the first ${shown} are shown.`,
  SKU_NONE: 'No row matches.',
  UNITS_NOTE: 'Units = Final Units (B2B: Open PO Qty is a memo, never added).',
  UNKNOWN_BRANDS: 'SKUs with an unknown brand',
  UNKNOWN_BRANDS_SUB: 'No brand in the SKU master and none could be told from the code: fix their brand in the SKU master.',
  NOT_IN_MASTER: 'SKUs not in the Sheet35 master',
  NOT_IN_MASTER_SUB: 'Found in Sheet35 Master = No: no MRP / COGS, so they count in units only.',
  NO_BRANDS: 'Brands could not be read: brand splits are hidden.',
  NO_SHEET: "Needs the day's Sheet35(2), which is not available.",
  ROW_STATE: { counted: 'counted', 'not-in-wh': 'not in WH table', 'not-considered': 'Consider? = No', unsynced: 'unsynced (quarantined)' } as Record<string, string>,
} as const
