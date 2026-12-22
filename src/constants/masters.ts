/* Masters API (POST_FG routes/masters.routes.ts, all under /masters) and how the master screens show its values. */

export const MASTERS_ENDPOINT = {
  PEP_SKUS: '/masters/pep-skus',
  /** POST { status } (2026-12-17): Continue / Discontinued on the shared SKU list. */
  PEP_SKU_LIFECYCLE: (id: string) => `/masters/pep-skus/${encodeURIComponent(id)}/lifecycle`,
  /** GET ?from=&to= (2026-12-17): discontinued SKUs on channel POs. */
  DISCONTINUED_ORDERS: '/masters/pep-skus/discontinued-orders',
  CHANNEL_SKUS: '/masters/channel-skus',
  CHANNEL_CUSTOMERS: '/masters/channel-customers',
  PEP_WAREHOUSES: '/masters/warehouses/pep',
  CHANNEL_WAREHOUSES: '/masters/channel-locations',
  /** POST adds a channel (the list stays CHANNEL_CUSTOMERS). */
  CHANNELS: '/masters/channels',
  /** Dropdowns of the Add forms. */
  FORM_OPTIONS: '/masters/form-options',
  /** One row's history (2026-10-28). */
  HISTORY: (type: string, id: string) => `/masters/history/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
  /** Every master's recent changes: ?type=&days=. */
  CHANGES: '/masters/changes',
  /** Edit one row (PATCH) / switch it on or off (POST), 2026-10-28. */
  EDIT: (type: string, id: string) => `/masters/edit/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
  ACTIVE: (type: string, id: string) => `/masters/active/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
  /** D2C internal transfer routes (2026-11-03): GET the grid; PATCH one route's codes / on-off (admin / developer). */
  TRANSFER_ROUTES: '/masters/transfer-routes',
  TRANSFER_ROUTE: (id: number | string) => `/masters/transfer-routes/${encodeURIComponent(String(id))}`,
  /** Bulk upload (2026-11-25): the template (.csv), preview, import (all or nothing). */
  TRANSFER_ROUTES_TEMPLATE: '/masters/transfer-routes/template',
  TRANSFER_ROUTES_PREVIEW: '/masters/transfer-routes/upload/preview',
  TRANSFER_ROUTES_IMPORT: '/masters/transfer-routes/upload/import',
  /** Bulk upload (2026-11-27, API #157-160): /masters/bulk/<type>/format | current | check | apply. */
  BULK: (type: string, what: 'format' | 'current' | 'check' | 'apply') => `/masters/bulk/${type}/${what}`,
} as const

/*
 * Masters history (2026-10-28, backend modules/masters/master-history.service.ts): who changed what, from the Masters
 * pages (master_change_logs) and the In-transit master uploads (intransit_master_changes).
 */
/** Page config id -> the backend's master type. */
export const MASTER_LOG_TYPE: Record<string, string> = { pep: 'pep_sku', channelSku: 'channel_sku', customer: 'channel', chWh: 'location', pepWh: 'facility', routes: 'transfer_route' }
export const MASTER_LOG_TYPE_LABEL: Record<string, string> = {
  pep_sku: 'PEP SKU', channel_sku: 'Channel SKU', channel: 'Channel', location: 'Channel location', facility: 'Warehouse', transfer_route: 'Transfer route',
}
export const MASTER_LOG_ACTION_LABEL: Record<string, string> = {
  created: 'Added', field_changed: 'Updated', deactivated: 'Deactivated', activated: 'Activated', replaced: 'Reloaded the whole master from files',
}
export const MASTER_LOG_SOURCE_LABEL: Record<string, string> = {
  screen: 'Masters page', script: 'Script (masters:replace)',
  intransit_upload: 'In-transit master upload', intransit_split1_add: 'In-transit combo added',
  intransit_variant_map: 'In-transit variant mapped', intransit_loader: 'In-transit first load',
}
/** Recent changes: how far back (days). */
export const MASTER_HISTORY_DAYS = [7, 30, 90, 365] as const
/** A logged DB column / form key as people read it ("intransit_location" -> "Intransit location"). */
const FIELD_LABEL: Record<string, string> = {
  stockBucket: 'In-transit channel name', stockFeed: 'In-transit feed', stockFormula: 'Units formula',
  intransit_group: 'In-transit channel name', intransit_feed: 'In-transit feed', stock_formula: 'Units formula',
  // D2C internal transfers (2026-11-03)
  transferPoPrefix: 'PO prefix', transfer_po_prefix: 'PO prefix', transferFacilityId: 'Receiving warehouse', transfer_facility_id: 'Receiving warehouse',
  uniwareChannelCode: 'Uniware channel', uniware_channel_code: 'Uniware channel', vendorCode: 'Vendor code', vendor_code: 'Vendor code',
  allowInternalTransfer: 'Allow internal transfer', allow_internal_transfer: 'Allow internal transfer',
}
export const masterFieldLabel = (f: string) => {
  if (FIELD_LABEL[f]) return FIELD_LABEL[f]
  const words = f.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
/*
 * A warehouse's in-transit stock settings (user's facility sheet, 2026-11-02; POST_FG constants/intransit.ts
 * STOCK_FEEDS / STOCK_FORMULAS): which channel name (bucket) counts it, whether its open POs also count as in transit,
 * and which Inventory Snapshot columns make its SOH. "Not counted" = none of them. The Edit form takes the lists from
 * GET /masters/form-options; these labels are for the grid.
 */
export const STOCK_NOT_COUNTED = 'Not counted'
export const STOCK_FEED_LABEL: Record<string, string> = { both: 'SOH + In-transit', soh: 'SOH only' }
export const STOCK_FORMULA_LABEL: Record<string, string> = {
  INV: 'Inventory only',
  INV_PP_OP_MINUS_OS: 'Inventory + Putaway Pending + Open Purchase - Open Sale',
  INV_PP_OP_SIT_MINUS_OS: 'Inventory + Putaway Pending + Open Purchase + Stock In Transfer - Open Sale',
  INV_PP_OP_SIT: 'Inventory + Putaway Pending + Open Purchase + Stock In Transfer',
}
export const STOCK_EDIT_KEYS = ['stockBucket', 'stockFeed', 'stockFormula'] as const
export const STOCK_TEXT = {
  BUCKET_HINT: 'Picking one fills in its usual feed and formula (still editable)',
  FEED_HINT: 'SOH only: its own open purchase orders are not counted as in transit',
} as const

export const HISTORY_TEXT = {
  NO_ROW: 'No history: this code is not a row of the facility master',
  EMPTY_ROW: 'Nothing recorded for this row yet. Changes are recorded from 28 Oct 2026 on.',
  EMPTY_ALL: 'No changes in this period.',
  REMARK: 'Remark (optional)',
  REMARK_HINT: "Kept in the row's History",
} as const

/*
 * Add forms (2026-10-27, backend routes/masters.routes.ts): admin / developer only; EVERY field required (only fields the
 * DB has); Save stays off until all are filled and valid. The backend checks the same again (and duplicates).
 * Formats mirror the backend's MASTER_ADD.
 */
export const MASTER_ADD_ROLES = ['admin', 'developer'] as const
export const ADD_RULE = {
  EAN: { re: /^(\d{8}|\d{12,14})$/, rule: '8, 12, 13 or 14 digits' },
  HSN: { re: /^\d{4,8}$/, rule: '4 to 8 digits' },
  PIN: { re: /^[1-9]\d{5}$/, rule: '6 digits' },
  GSTIN: { re: /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, rule: 'a 15-character GSTIN (e.g. 27AAACI1234A1Z5)' },
  SLUG: { re: /^[a-z0-9]+(-[a-z0-9]+)*$/, rule: 'lower-case letters, digits and dashes (e.g. tata-1mg)' },
} as const
export const ADD_TEXT = {
  REQUIRED: 'Required',
  ABOVE_ZERO: 'Must be a number above 0',
  ALL_REQUIRED: 'Every field is required.',
  LEFT: (n: number) => `${n} field${n === 1 ? '' : 's'} still to fill or fix`,
  ADMIN_ONLY: 'Only admin / developer or an Editor of this Masters page (Users & Roles) can add here',
  RECHECK: (channel: string) => `${channel}'s POs in review are being re-checked against the new mapping.`,
  NEW_CHANNEL: 'A new channel takes POs only after its reader / code is added (ADD_A_CHANNEL.md).',
} as const

/** Shown in a field the page has but the database has no column for yet. */
export const NOT_IN_DB = 'Needs to be added in DB'

/** Shown on buttons whose backend is not built yet (add / edit, sync, history, channel listings). */
export const NOT_AVAILABLE_YET = 'Not available yet: no backend for this'

/** master_skus.is_active -> the status the page shows. */
export const SKU_STATUS = { ACTIVE: 'Active', INACTIVE: 'Inactive' } as const

/*
 * Edit + switch on / off (2026-10-28): keys are locked (a wrong key = switch the row off and add a new one); what
 * switching a row off does to new POs, per master.
 */
/**
 * Fields another system owns (backend constants/common-registry.ts: UNIWARE_OWNED_SKU_FIELDS, PREFG_OWNED_FACILITY_FIELDS;
 * Release B 2026-12-07 + item details 2026-12-09). Shown read only; the backend refuses a change (FIELD_LOCKED) anyway.
 */
export const UNIWARE_OWNED_SKU_KEYS = [
  'productName', 'brand', 'mrp', 'gstTaxType', 'eanCode', 'hsnCode', 'lengthMm', 'widthMm', 'heightMm', 'weightG', 'shelfLife',
] as const
export const PREFG_OWNED_FACILITY_KEYS = ['entity', 'state', 'billToGstin', 'shipToGstin'] as const
export const OWNED_TEXT = {
  UNIWARE: 'From Uniware: change it in Uniware\'s Item Master; the nightly sync copies it here.',
  PREFG: "From the Pre-FG ERP: the warehouse's entities, state and GSTINs are kept there.",
  PEP_ADD: "New SKUs are created in Uniware; the nightly sync (07:30 IST) adds them here.",
} as const

export const EDIT_TEXT = {
  /** 2026-12-02: double-click / View open the same form as Edit; read only without edit rights. */
  VIEW_ONLY: 'View only: you can see this row; ask an admin for Editor on this page to change it.',
  LOCKED: 'Key: cannot be edited. To fix a wrong key, switch the row off and add a new one.',
  /** Local D2C test mode (backend D2C_TEST_ONLY). */
  D2C_TEST_LOCKED: 'Local test mode – only TEST_FACILITY: D2C transfer settings can be changed only on test warehouses from this machine.',
  NO_CHANGES: 'Nothing changed yet',
  CHANGED: (n: number) => `${n} field${n === 1 ? '' : 's'} changed`,
  CONFLICT: 'Someone else changed this row while you were editing:',
  USE_LATEST: 'Use the latest values',
  SAVED: (what: string, n: number) => `${what} saved (${n} field${n === 1 ? '' : 's'}). It is in the row's History.`,
  SWITCHED: (what: string, on: boolean) => `${what} switched ${on ? 'on' : 'off'}. It is in the row's History.`,
  /** Two-layer margin approval (2026-11-06): margin % / rate wait for Operations Manager, then Admin. */
  MARGIN_ASKED: (id: string) => `Margin / rate change sent for approval (request #${id}): Operations Manager, then Finance. It applies after both approve (Approvals → Margin changes).`,
  MARGIN_FIELD_HINT: 'Changing it sends a request: Operations Manager, then Finance approve it before it applies.',
} as const

/** A new channel SKU waits for ONE approval (2026-11-10; was two since 2026-11-06) before it is added. */
export const MARGIN_ADD_TEXT = (what: string, id: string) =>
  `${what} sent for approval (request #${id}): one approval by Operations Manager or Admin adds it (Approvals → Margin changes).`
export const SWITCH_OFF_EFFECT: Record<string, string> = {
  pep: 'New PO lines with this SKU will go to In Review (SKU inactive).',
  channelSku: 'New PO lines with this channel SKU code will go to In Review (SKU not mapped). Add the right mapping afterwards if the key was wrong.',
  customer: 'Shown as inactive on the Masters pages. PO intake per channel stays as set in Users & Roles → PO intake.',
  chWh: 'New POs for this location will go to In Review (location not found).',
  pepWh: 'New POs for locations served by this warehouse will go to In Review (warehouse inactive).',
}
/** Switching back on re-checks the POs in review against it. */
export const SWITCH_ON_EFFECT = 'POs in review that were waiting on this row are re-checked.'

/*
 * Transfer routes (2026-11-03, backend modules/masters/transfer-routes.service.ts): D2C internal transfers, one row per
 * (sending warehouse, transfer location) with the Uniware codes of that route. Seen by whoever may see Warehouses; edited
 * by admin / developer. The PO prefix belongs to the location, so it is saved as a channel-location edit.
 */
export const TRANSFER_ROUTE_TEXT = {
  TITLE: 'Transfer Routes',
  SUB: 'D2C internal transfers: sending warehouse + transfer location -> receiving warehouse, with the Uniware codes of each route',
  ENTITY: 'transfer routes',
  SEARCH: 'Search sender, channel, location, codes, customer…',
  MISSING: 'missing',
  VENDOR_MISSING: 'Vendor missing',
  VENDOR_MISSING_HINT: 'Show only the routes with no Uniware vendor code',
  TEST_MODE_BANNER: 'Local test mode – only TEST_FACILITY',
  TEST_MODE_EDIT_OFF: 'Local test mode – only TEST_FACILITY: this route is not a test route (sender and receiving warehouse must both be test warehouses), so it cannot be edited from this machine.',
  TEST_MODE_HINT: 'This server runs D2C transfers in local test mode: only routes whose sending AND receiving warehouse are test warehouses (TEST_FACILITY) can be used for transfers here.',
  EDIT_TITLE: 'Edit transfer route',
  PREFIX_HINT: "The location's PO prefix: every route to this location uses it",
  ADMIN_ONLY: 'Only admin / developer or an Editor of Warehouses (Users & Roles) can edit the transfer routes',
  SAVED: (n: number) => `Transfer route saved (${n} field${n === 1 ? '' : 's'}). It is in the row's History.`,
  // bulk upload (2026-11-25)
  UPLOAD_TITLE: 'Upload transfer routes',
  UPLOAD_SUB: 'Add new routes or change the codes of existing ones from a .csv file',
  UPLOAD_HELP: [
    'Download the template: its example row is a real route with its current values.',
    'A row updates the route with the same Sender + Channel + Location + Uniware Channel. If the sheet has one row for a Sender + Location that has only one route, that route takes the new Uniware Channel. Otherwise the row adds a new route.',
    'An empty cell keeps the current value (to clear a code, use Edit on the row). Active: Yes or No; empty keeps it (a new route is Yes).',
    "A new route's Channel + Location must already be a transfer location (receiving warehouse set in Channel Locations).",
    'Nothing is saved while any row has a problem.',
  ],
  UPLOAD_EDITOR_ONLY: 'Only admin / developer or an Editor of Warehouses can upload routes. You can still download the template.',
  UPLOAD_DONE: (a: number, u: number, s: number) => `Upload saved: ${a} route${a === 1 ? '' : 's'} added, ${u} changed, ${s} unchanged. Every change is in the rows' History.`,
  UPLOAD_SWITCHED_ON: (codes: string[]) => `Allowed internal transfers for: ${codes.join(', ')}`,
} as const
/** The route's own editable fields (PATCH /masters/transfer-routes/:id); the PO prefix goes to the location. */
export const TRANSFER_ROUTE_CODE_KEYS = ['uniwareChannelCode', 'customerCode', 'vendorCode'] as const
/** Transfer routes upload (2026-11-25): biggest file the backend takes (ROUTE_UPLOAD.MAX_BYTES). */
export const ROUTE_UPLOAD_MAX_BYTES = 2 * 1024 * 1024
/** How the preview names a changed field. */
export const ROUTE_FIELD_LABEL: Record<string, string> = {
  uniwareChannelCode: 'Uniware channel', customerCode: 'Customer code', customerName: 'Customer name', vendorCode: 'Vendor code', isActive: 'Active',
}
export const TRANSFER_PREFIX_KEY = 'transferPoPrefix'
/** Longest code / PO prefix the backend takes (D2C_UNIWARE_CODE_MAX, D2C_PO_PREFIX_MAX). */
export const TRANSFER_CODE_MAX = 100

/*
 * Masters bulk upload (2026-11-27, user: "a bulk upload in the masters, the format Excel to download, all in one go; Add OR
 * Update one at a time; strict about the types"). The columns, rules and lists come from the server (format); these are
 * the window's words. BULK_TYPES = the masters that have it: all but Transfer Routes (own upload); Warehouses = Update only.
 */
export const BULK_TYPES: readonly string[] = ['channel_sku', 'pep_sku', 'channel', 'location', 'facility']
export const BULK_TEXT = {
  BUTTON: 'Bulk upload',
  TITLE: (label: string) => `Bulk upload · ${label}`,
  SUB: 'Many rows in one go: download the Excel, fill it, upload it, check, save.',
  MODE_ADD: 'Add new',
  MODE_ADD_HINT: 'New rows only. Download the blank format, fill one row per item.',
  MODE_UPDATE: 'Update existing',
  MODE_UPDATE_HINT: 'Change rows that exist. Download the current data, change the cells you need (empty = keep), upload.',
  NO_ADD: 'This master has no Add: Update existing only.',
  DOWNLOAD_ADD: 'Download format',
  DOWNLOAD_UPDATE: 'Download current data',
  DROP: 'Drop the filled Excel here or click to choose',
  DROP_HINT: (max: number) => `.xlsx / .xls / .csv · at most ${max.toLocaleString('en-IN')} rows`,
  CHECKING: 'Checking every row (nothing is saved yet)…',
  NOT_EXCEL: (name: string) => `${name}: choose an Excel (.xlsx / .xls) or .csv file`,
  NO_HEADER: 'Row 1 of this file does not have the column names of the format: download the format again and fill that.',
  MISSING_COLUMNS: (cols: string[]) => `Columns missing in the file: ${cols.join(', ')}. Use the downloaded format.`,
  NO_ROWS: 'The file has no rows to upload.',
  HAS_ERRORS: 'Fix the rows with problems and upload the file again: nothing is saved while any row has a problem.',
  ERRORS_FILE: 'Download problems (Excel)',
  NOTHING: 'Every row is already as in the file: nothing to save.',
  SAVE: (n: number) => `Save ${n} row${n === 1 ? '' : 's'}`,
  SAVING: 'Saving…',
  DONE: (saved: number, approval: number) =>
    `Saved ${saved} row${saved === 1 ? '' : 's'}.${approval ? ` ${approval} wait${approval === 1 ? 's' : ''} for approval on the Approvals page (approve them together with "Approve selected").` : ''}`,
  APPROVAL: 'needs approval',
  HOW_TO: ['Excel blocks wrong values while you type (drop-downs, numbers only, length).', 'Row 1 = column names: do not change them. Columns with * are required.', 'Nothing is saved until every row is right; the whole file is saved together.'],
  SHEET_FILL: 'Fill here',
  SHEET_HOW: 'How to fill',
  SHEET_LISTS: 'Lists',
} as const

/** Continue / Discontinued (owner, 2026-12-17): a label on the shared SKU list, set from either ERP. */
export const SKU_LIFECYCLE = { CONTINUE: 'continue', DISCONTINUED: 'discontinued' } as const
export const LIFECYCLE_TEXT = {
  LABEL: { continue: 'Continue', discontinued: 'Discontinued' } as Record<string, string>,
  EFFECT: 'A label only: POs, inwarding and transfers keep working (switching the SKU off is what blocks them). Both ERPs see it; the change is in the SKU history.',
  REPORT_SUB: 'Channel POs (not D2C transfers, not cancelled) of every SKU marked Discontinued, by PO date',
  REPORT_EMPTY: 'No discontinued SKU on a channel PO in these dates.',
  CATEGORY_OWNER: 'Category and sub-category come from Pre-FG (change them there)',
  BRAND_OK: 'Matches',
  BRAND_BAD: (says: string) => `Uniware differs (code: ${says})`,
  BRAND_HINT: 'The tools use the brand from the SKU code (HYP… = Hyphen, DND… = DND, any other code = mCaffeine). Uniware has a different brand: fix it in the Uniware Item Master.',
}
