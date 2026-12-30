/*
 * Open PO Working step 1 (2026-12-02): the masters + settings the engine reads (backend /po-working, API #161-171).
 * Own tables (opw_*), linked to our masters by id; nothing of the existing masters changes.
 */

const BASE = '/po-working'
export const PO_WORKING_ENDPOINT = {
  SETTINGS: `${BASE}/settings`,
  SETTINGS_HISTORY: `${BASE}/settings/history`,
  OPTIONS: `${BASE}/options`,
  LIST: (type: string) => `${BASE}/masters/${type}`,
  ROW: (type: string, id: number) => `${BASE}/masters/${type}/${id}`,
  ACTIVE: (type: string, id: number) => `${BASE}/masters/${type}/${id}/active`,
  HISTORY: (type: string, id: number) => `${BASE}/masters/${type}/${id}/history`,
  BULK: (type: string, step: 'check' | 'apply') => `${BASE}/masters/${type}/bulk/${step}`,
  STOCK_STATUS: `${BASE}/stock/status`,
  STOCK: `${BASE}/stock`,
  STOCK_REFRESH: `${BASE}/stock/refresh`,
  OPEN_POS: `${BASE}/open-pos`,
  COMPLETE_POS: (days: number) => `${BASE}/complete-pos?days=${days}`,
  ENGINE_STATUS: `${BASE}/engine/status`,
  ENGINE_RUN: `${BASE}/engine/run`,
  ENGINE_PO: (uid: number) => `${BASE}/engine/pos/${uid}`,
  SKU_SHORT: `${BASE}/sku-short`,
  SKU_SHORT_POS: `${BASE}/sku-short/pos`,
  PARTIAL_LINES: `${BASE}/partial-lines`,
  TRANSFERS: `${BASE}/transfers`,
  TRANSFER_DRAFTS: `${BASE}/transfers/drafts`,
  MFG_REQUESTS: `${BASE}/mfg-requests`,
  MFG_REQUEST_CANCEL: (id: number) => `${BASE}/mfg-requests/${id}/cancel`,
  MFG_REQUEST_REPLY: (id: number) => `${BASE}/mfg-requests/${id}/reply`,
  PLANNING_SETTINGS: `${BASE}/planning/settings`,
  PLANNING_SEND: `${BASE}/planning/send`,
  PICKLISTS: `${BASE}/picklists`,
  PICKLIST_PREVIEW: `${BASE}/picklists/preview`,
  PICKLIST_SETTINGS: `${BASE}/picklists/settings`,
  FINAL_ACTIONS: `${BASE}/final-actions`,
  FINAL_ACCEPT: `${BASE}/final-actions/accept`,
  GROUP_ACTIONS: `${BASE}/group-actions`,
  SKU_DECISION_PO: (uid: number) => `${BASE}/sku-decisions/pos/${uid}`,
  SKU_DECISIONS: `${BASE}/sku-decisions`,
  SKU_DECISION_SKU: `${BASE}/sku-decisions/sku`,
  FINAL_PO: (uid: number) => `${BASE}/final-actions/pos/${uid}`,
  FINAL_ACCURACY: `${BASE}/final-actions/accuracy`,
  CAPACITY: `${BASE}/capacity`,
  CAPACITY_POS: `${BASE}/capacity/pos`,
  PACKAGES_PO: (uid: number) => `${BASE}/packages/pos/${uid}`,
  ESCALATIONS: `${BASE}/escalations`,
  DATES: `${BASE}/dates`,
} as const

/** Admin / developer may always edit (the backend checks the same); anyone else needs Editor on the page. */
export const OPW_EDIT_ROLES: readonly string[] = ['admin', 'developer']

export const OPW_MASTER = {
  CHANNEL_RULES: 'channel-rules', WAREHOUSES: 'warehouses', RATE_CITIES: 'rate-cities', LANES: 'lanes', PINCODES: 'pincodes', CITIES: 'cities', SKU_PACKS: 'sku-packs',
  // 2026-12-08: transfer days per warehouse pair (PM: depends on location)
  TRANSFER_DAYS: 'transfer-days',
} as const
/** Step 5 (2026-12-07): kept by the planners on the SKU short tab (not on Masters & settings). */
export const OPW_SKU_MASTER = { VIRTUAL_STOCK: 'virtual-stock', SKU_REMARK: 'sku-remarks' } as const
export type OpwMasterType = (typeof OPW_MASTER)[keyof typeof OPW_MASTER] | (typeof OPW_SKU_MASTER)[keyof typeof OPW_SKU_MASTER]
export const OPW_VIEW_PARAM = 'master'

/** A field of a master: what the form / Excel shows and checks (the server checks again). */
export interface OpwField {
  key: string
  label: string
  /** yesNo = Yes / No (saved as 1 / 0; empty = not set); date = a day (yyyy-mm-dd; the file may also hold dd-mm-yyyy or an Excel date). */
  kind: 'int' | 'oneOf' | 'text' | 'yesNo' | 'date'
  /** oneOf: a list from GET /options. */
  list?: 'poTypes' | 'rateCities' | 'deliveryTypes'
  min?: number
  max?: number
  required?: boolean
  help: string
}
/** A key of a master row (Add form: `key` with an id / text; bulk file: `fileKey` with a name / code people know). */
export interface OpwKey { key: string; fileKey: string; label: string; pick: 'channel' | 'facility' | 'facilityCode' | 'rateCity' | 'text'; help: string }

export interface OpwMasterDef {
  type: OpwMasterType
  label: string
  /** Which team fills it (the masters' owners, plan 2026-12-01). */
  owner: string
  sub: string
  keys: OpwKey[]
  fields: OpwField[]
  /** List columns besides the key / field columns. */
  extra?: { key: string; label: string }[]
  /** The list key shown for the row's key (channel name, warehouse code ...). */
  rowLabel: (r: Record<string, unknown>) => string
}

const TAT = { min: 0, max: 60 }
const dayField = (key: string, label: string): OpwField => ({ key, label, kind: 'int', ...TAT, help: `Days in transit by ${label.replace(' days', '')} (0 to 60)` })
const text = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')

export const OPW_MASTERS: OpwMasterDef[] = [
  {
    type: OPW_MASTER.CHANNEL_RULES, label: 'Channel rules', owner: 'Planning',
    sub: 'Per channel: PO type (B2B / B2C / D2C), priority (1 = served first) the closing TAT, the minimum fill % and whether a partial dispatch is taken. Every active channel is listed; "Not set" = no rule yet.',
    keys: [{ key: 'channelId', fileKey: 'channel', label: 'Channel', pick: 'channel', help: 'Our channel name as in Masters > Channels' }],
    fields: [
      { key: 'poType', label: 'PO type', kind: 'oneOf', list: 'poTypes', help: 'B2B, B2C or D2C' },
      { key: 'priority', label: 'Priority', kind: 'int', min: 1, max: 9, help: '1 = served first (1 to 9; same number = equal)' },
      { key: 'closingTatDays', label: 'Closing TAT (days)', kind: 'int', ...TAT, help: 'Days the channel gives us to deliver (0 to 60)' },
      { key: 'channelGroup', label: 'Channel group', kind: 'text', max: 50, help: 'e.g. Quick Commerce, Offline (as in the planners\' sheet)' },
      // minimum fill % hidden (user 2026-12-08: no minimum fill; DB column kept)
      { key: 'partialAllowed', label: 'Partial dispatch allowed', kind: 'yesNo', help: 'Yes / No: No = only the full PO can go' },
      // board 2026-12-15 (user): inputs, never in code
      { key: 'deliveryType', label: 'Delivery', kind: 'oneOf', list: 'deliveryTypes', help: 'Drop-in = we deliver to the channel; Pickup = the channel collects from us (no transit days). Empty = Drop-in' },
      { key: 'assumeAppointmentDays', label: 'Days to assume (no appointment)', kind: 'int', ...TAT, help: 'A PO with no appointment gets PO date + these days as a projected appointment (e.g. Blinkit 9, others 10, pickup 5). Empty = closing TAT' },
    ],
    extra: [{ key: 'masterChannelType', label: 'Type in Masters' }],
    rowLabel: (r) => text(r.channel),
  },
  {
    type: OPW_MASTER.WAREHOUSES, label: 'Warehouses', owner: 'Warehouse',
    sub: 'Per warehouse: packing capacity (tables x units per table per day), and putaway days (arrived -> pickable).',
    keys: [{ key: 'facilityId', fileKey: 'warehouse', label: 'Warehouse', pick: 'facility', help: 'Warehouse code exactly as in Masters > Warehouses (upper / lower case matter)' }],
    fields: [
      { key: 'packingTables', label: 'Packing tables', kind: 'int', min: 0, max: 500, help: 'Tables packing B2B orders (0 to 500)' },
      { key: 'unitsPerTableDay', label: 'Units per table per day', kind: 'int', min: 1, max: 100000, help: 'Units one table packs in a day' },
      // buffer days hidden (user 2026-12-08: same-day dispatch; DB column kept)
      { key: 'putawayDays', label: 'Putaway days', kind: 'int', min: 0, max: 30, help: 'Days from stock arriving to it being pickable (0 to 30)' },
    ],
    rowLabel: (r) => text(r.warehouse),
  },
  {
    type: OPW_MASTER.RATE_CITIES, label: 'Rate cities', owner: 'Logistics',
    sub: 'Logistics\' TAT destinations (Chennai, Pune, Rest of South …). Lanes, pincodes and cities point at these names.',
    keys: [{ key: 'rateCity', fileKey: 'rateCity', label: 'Rate city', pick: 'text', help: 'Name as logistics use it, e.g. Rest of South (max 50)' }],
    fields: [],
    extra: [{ key: 'lanes', label: 'Lanes' }, { key: 'pincodes', label: 'Pincodes' }, { key: 'cities', label: 'Cities' }],
    rowLabel: (r) => text(r.rateCity),
  },
  {
    type: OPW_MASTER.LANES, label: 'Lanes', owner: 'Logistics',
    sub: 'Days in transit from a warehouse to a rate city, per mode (PTL, FTL, Train, Air). Empty = mode not used on that lane.',
    keys: [
      { key: 'facilityId', fileKey: 'warehouse', label: 'Warehouse', pick: 'facility', help: 'Warehouse code exactly as in Masters > Warehouses' },
      { key: 'rateCity', fileKey: 'rateCity', label: 'Rate city', pick: 'rateCity', help: 'A rate city from the Rate cities list' },
    ],
    fields: [dayField('ptlDays', 'PTL days'), dayField('ftlDays', 'FTL days'), dayField('trainDays', 'Train days'), dayField('airDays', 'Air days')],
    rowLabel: (r) => `${text(r.warehouse)} → ${text(r.rateCity)}`,
  },
  {
    type: OPW_MASTER.PINCODES, label: 'Pincodes', owner: 'Logistics',
    sub: 'The rate city of a delivery pincode. A PO\'s location is looked up by its pincode first, then by its city.',
    keys: [{ key: 'pincode', fileKey: 'pincode', label: 'Pincode', pick: 'text', help: '6-digit pincode' }],
    fields: [{ key: 'rateCity', label: 'Rate city', kind: 'oneOf', list: 'rateCities', required: true, help: 'A rate city from the Rate cities list' }],
    extra: [{ key: 'locations', label: 'Locations' }],
    rowLabel: (r) => text(r.pincode),
  },
  {
    type: OPW_MASTER.CITIES, label: 'Cities', owner: 'Logistics',
    sub: 'The rate city of a delivery city (spelt as on the channel locations; one row per spelling). Used when the location\'s pincode is not in Pincodes. A STATE name here (e.g. Odisha) is the last try for any pincode of that state.',
    keys: [{ key: 'city', fileKey: 'city', label: 'City', pick: 'text', help: 'City as written on the channel locations' }],
    fields: [{ key: 'rateCity', label: 'Rate city', kind: 'oneOf', list: 'rateCities', required: true, help: 'A rate city from the Rate cities list' }],
    extra: [{ key: 'locations', label: 'Locations' }],
    rowLabel: (r) => text(r.city),
  },
  {
    type: OPW_MASTER.SKU_PACKS, label: 'SKU packs', owner: 'Masters team',
    sub: 'Units in one shipping box per SKU (case pack). Sizes, weight and shelf life stay in Masters > PEP SKUs.',
    keys: [{ key: 'pepCode', fileKey: 'pepCode', label: 'PEP code', pick: 'text', help: 'Our PEP code' }],
    fields: [{ key: 'casePack', label: 'Units per box (case pack)', kind: 'int', min: 1, max: 100000, help: 'Whole number of units in one box' }],
    extra: [{ key: 'productName', label: 'Product' }],
    rowLabel: (r) => text(r.pepCode),
  },
  {
    type: OPW_MASTER.TRANSFER_DAYS, label: 'Transfer days', owner: 'Warehouse / Logistics',
    sub: 'Days to move stock from a mother warehouse to another warehouse. A pair not listed uses Settings > Transfer days between warehouses.',
    keys: [
      { key: 'fromWarehouse', fileKey: 'fromWarehouse', label: 'From (mother warehouse)', pick: 'facilityCode', help: 'Mother warehouse code, e.g. MUM_WAREHOUSE2' },
      { key: 'toWarehouse', fileKey: 'toWarehouse', label: 'To warehouse', pick: 'facilityCode', help: 'Warehouse code exactly as in Masters > Warehouses, e.g. GGN_WAREHOUSE or mCaff_Mumbai3' },
    ],
    fields: [{ key: 'days', label: 'Transfer days', kind: 'int', min: 0, max: 30, help: 'Days from dispatch at the mother warehouse to arrival (0 to 30)', required: true }],
    rowLabel: (r) => `${text(r.fromWarehouse)} → ${text(r.toWarehouse)}`,
  },
]
/** 'What's still missing' Excel (2026-12-09): every empty rule / value, for the teams; first sheet = our assumptions. */
export const OPW_MISSING_TEXT = {
  BUTTON: "Download what's still missing",
  BUSY: 'Preparing…',
  HELP: 'One Excel for the teams: empty channel rules, warehouse values, transfer days, places without a rate city and POs missing data.',
  NO_PO_TYPE: 'PO type', NO_DEADLINE: 'Deadline', NO_LANE: 'Lane (no rate city / lane)',
  SHEET_ASSUMPTIONS: '0 Our assumptions', SHEET_RULES: '1 Channel rules', SHEET_WAREHOUSES: '2 Warehouses', SHEET_TRANSFER: '3 Transfer days',
  SHEET_PLACES: '4 Places no rate city', SHEET_POS: '5 POs missing data',
  ASSUMPTIONS: [
    'Until Priority is set: earliest critical dispatch date first (as the planners sheet)',
    'Until Partial dispatch allowed is set: part of a PO can go (Yes)',
    'Until packing capacity is set: no packing limit per day',
    'Until putaway days are set: stock is pickable the day it arrives',
    'No minimum fill %: any part that can go is sent',
    'No buffer days: packed and dispatched the same day',
    'Transfer days: a pair not listed takes 2 days',
    'Replenishment days: mother -> child warehouse 35, Amazon / Myntra / Flipkart 45',
    'MUM_Warehouse2 / GGN_warehouse (small letters) do not pack: left out',
  ],
} as const

export const opwMasterDef = (type: string) => OPW_MASTERS.find((m) => m.type === type)

const WH_SKU_KEYS: OpwKey[] = [
  { key: 'warehouse', fileKey: 'warehouse', label: 'Mother warehouse', pick: 'facilityCode', help: 'Mother warehouse code, e.g. MUM_WAREHOUSE2' },
  { key: 'pepCode', fileKey: 'pepCode', label: 'PEP code', pick: 'text', help: 'Our PEP code' },
]
/** Step 5: virtual stock + SKU remarks (one entry per mother warehouse x SKU; switched off, never deleted). */
export const OPW_SKU_MASTERS: OpwMasterDef[] = [
  {
    type: OPW_SKU_MASTER.VIRTUAL_STOCK, label: 'Virtual stock', owner: 'Planning',
    sub: "Stock promised but not in Uniware yet. The engine counts it from its received-by date (+ the warehouse's putaway days) until that date passes. Saving runs the engine again.",
    keys: WH_SKU_KEYS,
    fields: [
      { key: 'qty', label: 'Units', kind: 'int', min: 1, max: 10000000, required: true, help: 'Whole number of units expected' },
      { key: 'receivedBy', label: 'Received by', kind: 'date', required: true, help: 'Day the stock reaches the warehouse (yyyy-mm-dd or dd-mm-yyyy)' },
      { key: 'note', label: 'Note', kind: 'text', max: 500, help: 'Where it comes from (production batch, vendor, transfer ...)' },
    ],
    extra: [{ key: 'productName', label: 'Product' }],
    rowLabel: (r) => `${text(r.warehouse)} / ${text(r.pepCode)}`,
  },
  {
    type: OPW_SKU_MASTER.SKU_REMARK, label: 'SKU remarks', owner: 'Planning',
    sub: "The planners' note per mother warehouse x SKU, shown on the SKU short list.",
    keys: WH_SKU_KEYS,
    fields: [{ key: 'remark', label: 'Remark', kind: 'text', max: 500, help: 'What is being done about it' }],
    extra: [{ key: 'productName', label: 'Product' }],
    rowLabel: (r) => `${text(r.warehouse)} / ${text(r.pepCode)}`,
  },
]
export const opwSkuMasterDef = (type: string) => OPW_SKU_MASTERS.find((m) => m.type === type)

export const OPW_TEXT = {
  TAB_SUB: 'What Open PO Working reads: filled once from the planners\' Excel, then kept here by each team. Every change is in History.',
  NOT_SET: 'Not set',
  SET: 'Set rule',
  ADD: (label: string) => `Add ${label.toLowerCase().replace(/ies$/, 'y').replace(/s$/, '')}`,
  EDIT: 'Edit',
  HISTORY: 'History',
  BULK: 'Bulk upload',
  SWITCH_OFF: 'Switch off',
  SWITCH_ON: 'Switch on',
  REMARK: 'Remark (optional, kept in History)',
  SAVE: 'Save',
  SAVED: 'Saved',
  NOTHING_CHANGED: 'Nothing changed',
  CONFLICT: 'Someone changed this row while you were editing. The list is reloaded: check the values and save again.',
  VIEW_ONLY: 'View only: changing the rules, masters and settings needs the special permission "Open PO Working: rules & masters" (Users & Roles > Roles), or admin / developer.',
  COVERAGE: (c: { byPincode: number; byCity: number; none: number }) =>
    `Active channel locations: ${c.byPincode} found by pincode, ${c.byCity} by city, ${c.none} with no rate city yet`,
  CITIES_NO_RATE_CITY: (n: number) => `${n} delivery cit${n === 1 ? 'y has' : 'ies have'} no rate city yet (add the city here, or its pincodes under Pincodes)`,
  NO_CITY: (n: number) => `${n} active channel location${n === 1 ? ' has' : 's have'} neither a known pincode nor a city (Masters > Channel locations)`,
  ADD_RATE_CITY: 'Set its rate city',
  EMPTY_HISTORY: 'No changes yet.',
  SETTINGS_TITLE: 'Settings',
  SETTINGS_SUB: 'Numbers the engine uses for every PO. A value never saved = its default.',
  BULK_SUB: 'Download the file, fill it, upload it: every row is checked first, then Save writes all of it or nothing. An empty cell keeps the value.',
  BULK_DOWNLOAD_BLANK: 'Download blank file',
  BULK_DOWNLOAD_CURRENT: 'Download current data',
  BULK_DROP: 'Drop the filled Excel / CSV here, or click to pick it',
  BULK_CHECKING: 'Checking every row…',
  BULK_NO_ROWS: 'The file has no rows under its header.',
  BULK_NO_HEADER: (cols: string[]) => `No known column in row 1: expected ${cols.join(', ')}`,
  BULK_HAS_ERRORS: 'Fix the rows with problems and upload again: nothing is saved while any row has a problem.',
  BULK_NOTHING: 'Every row is the same as today: nothing to save.',
  BULK_SAVE: (n: number) => `Save ${n} row${n === 1 ? '' : 's'}`,
  BULK_DONE: (n: number) => `${n} row${n === 1 ? '' : 's'} saved`,
} as const

export const OPW_ACTION_LABEL: Record<string, string> = { created: 'Added', updated: 'Changed', activated: 'Switched on', deactivated: 'Switched off' }
export const OPW_SOURCE_LABEL: Record<string, string> = { screen: 'Screen', bulk_upload: 'Bulk upload', excel_load: 'Excel load' }

/** Daily stock tab (step 2, 2026-12-07; backend GET /po-working/stock, /stock/status, POST /stock/refresh). */
export const OPW_STOCK_TEXT = {
  SUB: "Stock in the mother warehouses, from Uniware's daily files (the in-transit robot's copies, looked for every hour; nothing is written to Uniware). Usable = good stock on shelves open for allocation and sync.",
  AS_OF: (day: string) => `Data as of ${day}`,
  NONE: 'No daily stock loaded yet. An editor can press Refresh now; the server also looks for new files every hour.',
  REFRESH: 'Refresh now',
  REFRESHING: 'Reading the files…',
  REFRESHED: (day: string) => `Loaded the files of ${day}`,
  FAILED: (err: string) => `The last try did not load (the stock below is from the last good load): ${err}`,
  FRESH: (m: number) => `Fresh (${m}+ m)`,
  AGED: (s: number, m: number) => `Aged (${s}-${m} m)`,
  SHORT: (s: number) => `Short (< ${s} m)`,
  ALL_WAREHOUSES: 'All warehouses',
  ONLY_ALL: 'All SKUs',
  ONLY_LEFT_OUT: 'Stock left out',
  ONLY_SHORT: 'Short / expired',
  LEFT_OUT_HELP: 'Left out = bad, QC rejected, or on a shelf switched off for allocation / sync in Uniware',
  NO_STOCK_WAREHOUSES: (w: string) => `No stock in the files for: ${w}`,
  SEARCH: 'SKU code or name…',
} as const

/* PO level tab (step 3, 2026-12-07): the design's PO Working screen on the open POs from PO Overview (read only). */
export const OPW_PO_TEXT = {
  TITLE: 'Open PO Working',
  SUB: 'Plan every open PO against stock: recommendations, final actions, packages and picklists until the PO is dispatched.',
  RECO_TITLE: 'Recommendations',
  RECO_NONE: 'Not run yet. The engine plans every open PO against the daily stock, the stock coming in and the other mother warehouses, to keep the cancelled value lowest.',
  RECO_RUN: (day: string, data: string | null, pos: number) => `Run ${day} on Uniware data of ${data ?? '—'} · ${pos.toLocaleString('en-IN')} POs`,
  RECO_STALE: 'Newer daily stock is loaded: run again',
  RECO_OLD_DATA: (days: number) => `The Uniware data is ${days} days old: dates and stock may have moved`,
  RECO_FAILED: (err: string) => `The last run failed (the list shows the last good run): ${err}`,
  RECO_BUTTON: 'Refresh recommendations',
  RECO_RUNNING: 'Working out…',
  RECO_MISSING: 'Some POs miss data',
  // rules not set in Masters & settings: the sheet's way is used (user 2026-12-08)
  DEFAULTED_TITLE: 'Rules not set yet: the app plans the way the sheet does',
  DEFAULTED_HELP: 'Fill them when the teams give the values; the next run uses them.',
  DEFAULTED_AS: {
    Priority: 'earliest date first', 'Partial dispatch allowed': 'part of a PO can go', 'Packing capacity': 'no packing limit',
    'Putaway days': 'stock pickable the day it arrives',
  } as Record<string, string>,
  SEARCH: 'Search by PO, channel or location…',
  RULES_LABEL: 'How is this worked out?',
  EMPTY_TITLE: 'No open POs',
  EMPTY_SUB: 'Every PO is dispatched, cancelled or older than the window. New POs appear here after PO Processing & Review.',
  TRUNCATED: (n: number) => `Showing the first ${n.toLocaleString('en-IN')} open POs.`,
  DONE_IN_UNIWARE: (n: number) => `${n.toLocaleString('en-IN')} POs are ready to ship, dispatched or cancelled in Uniware, with nothing left to send. They are in the Complete Orders tab.`,
  STOCK_AS_OF: (d: string) => `Uniware open orders as of ${d}`,
  NO_STOCK: 'Uniware open orders: not loaded yet (Daily stock tab)',
  /** 2026-12-17: newest stock file older than 1 day = the plan uses old stock. */
  STOCK_STALE: (d: string, days: number) => `Stock is from ${d} (${days} days old): the newest Uniware daily file has not arrived, so these recommendations use old stock. Check the Daily stock tab.`,
  STEP: (n: number) => `Comes with step ${n}`,
} as const
/** Where each PO's deadline came from (backend OPW_OPEN.DEADLINE). */
export const OPW_DEADLINE_LABEL: Record<string, string> = {
  appointment: 'Appointment', first_appointment: 'First appt (COPT)', needed_by: 'Needed by (bulk order)', projected: 'Projected (no appointment)', expiry: 'PO expiry', closing_tat: 'PO date + closing TAT', none: 'No date',
}

/** Board 2026-12-15, rollout step A 2026-12-16: Critical / Priority / Normal (backend opw-dates.ts planDates). */
export const OPW_CLASS: Record<string, { label: string; tone: 'crit' | 'warn' | 'neutral'; rank: number; help: string }> = {
  critical: { label: 'Critical', tone: 'crit', rank: 0, help: 'Must leave today, only Air still reaches the appointment, or no mode reaches it' },
  priority: { label: 'Priority', tone: 'warn', rank: 1, help: 'Escalated, no spare day before dispatch, or work starts today for a dispatch in 1-2 days' },
  normal: { label: 'Normal', tone: 'neutral', rank: 2, help: 'Everything else' },
}

/** Rollout step A (2026-12-16): working / dispatch dates and the recommended mode. */
export const OPW_DATE_TEXT = {
  WORKING: 'Working date',
  DISPATCH: 'Dispatch date',
  READY: 'Ready by',
  EDITED: 'Edited',
  RESET: 'Reset to calculated',
  EDIT_HINT: 'Click to change the date',
  SAVING: 'Saving…',
  PICK_TODAY_OR_LATER: 'Enter a whole date, today or later (Enter saves, Esc cancels)',
  CALC: (d: string, by: string | null, at: string) => `Calculated: ${d}
Edited by ${by ?? 'someone'} · ${new Date(at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
Kept until the appointment changes`,
  CRITICAL: { dispatch_today: 'Dispatch today', air_only: 'Air only', appointment_at_risk: 'Appointment at risk', channel_out: 'Channel running out' } as Record<string, string>,
  NO_MODE: 'No mode meets the date',
  NO_MODE_HELP: 'No transport mode reaches the appointment from the dispatch date: ask for an appointment change',
  APPROVAL: 'needs approval',
  APPROVAL_HELP: 'Air is the only mode that still reaches the appointment: logistics must approve the cost',
  WAS: (from: string, why: string) => `was ${from}: ${why}`,
  NO_LANE: 'No lane',
  NO_LANE_HELP: 'No lane for this warehouse x rate city (Masters > PO Working Masters > Lanes)',
  PICKUP_HELP: 'Pickup: the channel collects. Ready by = appointment - 1 day, working = appointment - 2 days.',
  SAVED: 'Saved. The plan runs again in a minute.',
  APPOINTMENT: 'Appointment date',
  PO_DATE: 'PO date',
  CRITICAL_PREFIX: 'Critical · ',
} as const
export const OPW_CLASS_TEXT = {
  COLUMN: 'Class',
  NONE: '—',
  FACT: 'Class',
  ESCALATED: 'Escalated',
  ESCALATE: 'Escalate',
  TAKE_BACK: 'Take back escalation',
  NOTE_LABEL: 'Why (required)',
  NOTE_HINT_ON: 'e.g. Channel escalated by mail / KAM asked',
  NOTE_HINT_OFF: 'e.g. Sorted with the channel',
  NOTE_MAX: 500,
  SAVE_ON: 'Escalate PO',
  SAVE_OFF: 'Take back',
  SAVING: 'Saving...',
  HELP: 'An escalated PO becomes Priority: stock goes to it before Normal POs. The plan runs again in a minute.',
  BY: (by: string | null, at: string) => `${by ?? 'Someone'} · ${new Date(at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}`,
  SUMMARY: 'priority',
  /** Tester 2026-12-16: Uniware has every unit allocated: no class, out of 'due' / critical counts, dispatch date kept. */
  IN_UNIWARE: 'In Uniware', SHIP_BY: 'Ship by (in Uniware)',
  SHIP_BY_HELP: 'Uniware has every unit allocated / in process: nothing to plan, ship by this date.',
  /** 2026-12-22: PO on a store (D2C) warehouse: Open PO Working plans the mother warehouses only. */
  NOT_PLANNED: 'Not planned',
  PROJECTED_CELL: (days: number | null) => `Projected · PO date + ${days ?? '?'}d`,
  PICKUP_HELP: 'Pickup: the channel collects from our warehouse, so the PO must be ready on the deadline itself (no transit days).',
} as const

/** Engine tags (backend OPW_ENGINE.TAG): label, badge tone, what it means. */
export const OPW_TAG: Record<string, { label: string; tone: 'ok' | 'warn' | 'crit' | 'info' | 'neutral' | 'primary'; help: string }> = {
  ready: { label: 'Ready', tone: 'ok', help: 'Everything still to send is on the shelf' },
  hold: { label: 'Hold', tone: 'info', help: 'Wait for stock coming in before the last dispatch day. Pack what is available now, dispatch together' },
  transfer: { label: 'Transfer', tone: 'primary', help: 'Move stock from another mother warehouse in time' },
  short: { label: 'Short', tone: 'warn', help: 'Only part can go (or nothing), even with stock coming in' },
  at_risk: { label: 'At risk', tone: 'crit', help: 'Cannot reach the channel\'s minimum fill in time: its stock goes to POs it can save' },
  late: { label: 'Late', tone: 'crit', help: 'The last dispatch day has passed' },
  done: { label: 'Done in Uniware', tone: 'neutral', help: 'Uniware has everything allocated / in process / complete' },
  not_mother: { label: 'Not mother WH', tone: 'neutral', help: 'B2B POs go from the mother warehouses only' },
  no_deadline: { label: 'No date', tone: 'warn', help: 'No appointment, expiry or closing TAT' },
}
/** Engine options (backend OPW_ENGINE.OPTION). */
export const OPW_OPTION_LABEL: Record<string, string> = {
  allocate: 'Allocate', cancel_short: 'Cancel short qty', hold: 'Hold', transfer: 'Recall', appointment_change: 'Appointment change',
  /** runs before step 6 */
  send_now: 'Send now',
}

/* SKU short tab (step 5, 2026-12-07): per mother warehouse x SKU from the engine's newest run (backend API #179-180). */
export const OPW_SKU_WINDOW = { ALL: 'all', WEEK: 'week', NEXT: 'next' } as const
export type OpwSkuWindow = (typeof OPW_SKU_WINDOW)[keyof typeof OPW_SKU_WINDOW]
export const OPW_SKU_VIEW = { SHORT: 'short', VIRTUAL: 'virtual-stock', REMARKS: 'sku-remarks' } as const
export type OpwSkuView = (typeof OPW_SKU_VIEW)[keyof typeof OPW_SKU_VIEW]
export const OPW_SKU_VIEW_PARAM = 'sku'
export const OPW_SKU_WINDOW_PARAM = 'window'
export const OPW_SKU_TEXT = {
  SUB: 'SKUs whose stock on the shelf does not cover what the open POs still need, per mother warehouse: what is coming, what can be moved, what is still short and the value at risk. Same plan as the PO level.',
  VIEW: { short: 'Short SKUs', 'virtual-stock': 'Virtual stock', 'sku-remarks': 'Remarks' } as Record<string, string>,
  WINDOW: { all: 'All open POs', week: 'This week', next: 'Next week' } as Record<string, string>,
  WINDOW_HELP: (week: string, next: string) => `By the PO's last dispatch day: this week = up to ${week}, next week = up to ${next}`,
  NOT_RUN_TITLE: 'No plan yet',
  NOT_RUN_SUB: "SKU short reads the engine's plan: press Refresh recommendations on the PO level tab first.",
  EMPTY_TITLE: 'Nothing short',
  EMPTY_SUB: 'The shelf covers every open PO in this window.',
  RUN: (day: string | null, data: string | null) => `Plan of ${day ?? '—'} on Uniware data of ${data ?? '—'}`,
  SEARCH: 'SKU code or name…',
  DRR: 'DRR = net units sold per day over the last 7 days (all channels); days of cover = on shelf / DRR',
  DRR_NONE: 'No sale of this SKU in the last 7 days (or the sales table could not be read)',
  POS_SUB: 'Open POs that need this SKU here, in the order the engine gives out stock.',
  POS_TRUNCATED: (n: number) => `Showing the first ${n} POs.`,
  ADD_VIRTUAL: 'Add virtual stock',
  EDIT_VIRTUAL: 'Change virtual stock',
  ADD_REMARK: 'Add remark',
  EDIT_REMARK: 'Change remark',
  VIRTUAL_PASSED: 'Date passed: not counted',
  VIRTUAL_OFF: 'Switched off',
  RERUN_NOTE: 'Saved. The engine runs again with it; the numbers update in a minute (Refresh).',
} as const

/* Step 6 (2026-12-07): recommendations explained + tie order on the same loss (settings tieOrderB2b / tieOrderB2c). */
/** The options a tie order lists (backend OPW_TIE_OPTIONS); Allocate is always first. */
export const OPW_TIE_OPTIONS = ['hold', 'transfer', 'appointment_change', 'cancel_short'] as const
export const OPW_TIE_SETTINGS = ['tieOrderB2b', 'tieOrderB2c'] as const
export const OPW_RECO_TEXT = {
  AWAITING: 'Awaiting recommendation',
  AWAITING_HELP: 'New since the last run: Refresh recommendations (or the next run) plans it.',
  HOW_TITLE: 'How is this recommended?',
  HOW_SUB: 'Every option with its loss. The feasible one with the lowest loss wins; on the same loss Allocate first, then the order in Settings.',
  BY_ACTION: 'Recommended',
  TIE_HELP: 'When two options lose the same, the higher one here wins (Allocate always first).',
} as const
/** "Hold 3 days" / "Recall from MUM" (as the backend names it in its explanations). */
export const opwOptionText = (o: { option: string; days?: number | null; from?: string[] }) => {
  const name = OPW_OPTION_LABEL[o.option] ?? o.option
  if (o.option === 'hold' && o.days === 0) return `${name} for today's putaway`
  if (o.option === 'hold' && o.days != null) return `${name} ${o.days} day${o.days === 1 ? '' : 's'}`
  if (o.option === 'transfer' && o.from?.length) return `${name} from ${o.from.join(', ')}`
  return name
}

/* Step 7 (2026-12-07): final actions = the planner's decision per PO, a record only (never Uniware / PO tables). */
/** What a planner can pick (backend OPW_FINAL.ACTIONS), in the dialog's order. */
export const OPW_FINAL_ACTIONS = ['allocate', 'cancel_short', 'hold', 'transfer', 'appointment_change'] as const
export const OPW_FINAL_TEXT = {
  TAKE: 'Take action',
  TITLE: (po: string) => `Take action · ${po}`,
  SUB: 'Choose the final action. The recommendation is picked; anything else is an override and needs a reason and a remark. Saved in the activity log only: nothing is changed in Uniware or the PO.',
  RECOMMENDED: 'Recommended',
  OVERRIDE_TITLE: 'Override: not the recommendation',
  REASON: 'Reason',
  REASON_PICK: 'Pick a reason…',
  REMARK: 'Remark',
  REMARK_HINT: 'Why not the recommendation (required for an override)',
  REMARK_OPTIONAL: 'Remark (optional)',
  HOLD_DAYS: 'Hold for (days)',
  RECALL_FROM: 'Recall from',
  APPOINTMENT: 'New appointment date',
  SAVE: 'Save final action',
  SAVING: 'Saving…',
  LOGGED: 'Logged to the activity log',
  NOT_DECIDED: 'Not decided',
  OVERRIDDEN: 'Overridden',
  STALE: 'A newer run recommends something else: look again',
  HOLD_PASSED: 'The hold date has passed: decide again',
  ACCEPT: (n: number) => `Accept recommended (${n})`,
  ACCEPTING: 'Accepting…',
  ACCEPT_DONE: (n: number, skipped: number) => `${n} final action${n === 1 ? '' : 's'} saved${skipped ? ` · ${skipped} skipped` : ''}`,
  NO_RUN: 'Run the engine first (Refresh recommendations)',
  LOG_TITLE: 'Activity log',
  LOG_EMPTY: 'No final action yet.',
  LOG_RECO: 'Engine recommended',
  LOG_FINAL: 'Final action',
  CURRENT: 'Final action',
  TRACK_TITLE: (d: number) => `Recommendation accuracy · ${d} days`,
  TRACK_EMPTY: 'Accepted vs overridden shows once final actions are taken.',
  TRACK_LINE: (pct: number | null, total: number) => `${pct === null ? '—' : `${pct}%`} accepted · ${total.toLocaleString('en-IN')} decision${total === 1 ? '' : 's'}`,
  BREAKDOWN: 'Breakdown',
  BY_REASON: 'Overrides by reason',
  BY_ACTION: 'Accepted by recommended action',
  REASONS_HELP: 'One reason per line (1 to 15, up to 60 characters each). Planners pick one when the final action is not the recommendation.',
  FILTER_FINAL: 'Final action',
  FILTER_STATE: 'Decision',
  STATE: { NONE: 'Not decided', ACCEPTED: 'As recommended', OVERRIDDEN: 'Overridden', STALE: 'Recommendation changed', HOLD_PASSED: 'Hold date passed' },
} as const

/** Step 8 (2026-12-07): Table capacity tab (backend GET /po-working/capacity, API #187-188; read only). */
export const OPW_CAP_COL = { LATER: 'later', NO_CLARITY: 'no_clarity', ALLOCATED: 'allocated', PACKED: 'packed', PUTAWAY: 'putaway' } as const
export const OPW_CAP_UNIT = { UNITS: 'units', TABLES: 'tables' } as const
export type OpwCapUnit = (typeof OPW_CAP_UNIT)[keyof typeof OPW_CAP_UNIT]
export const OPW_CAP_TEXT = {
  SUB: "Units to pack per channel group for the next 7 days, from the engine's newest plan, against each warehouse's packing tables. Click a number to see its POs.",
  ALL: 'All',
  COL: { later: 'Later', no_clarity: 'No clarity', allocated: 'Picking in Uniware', packed: 'Packed, not RTS', putaway: 'Putaway pending' } as Record<string, string>,
  COL_HELP: {
    later: 'Pack day after the 7 days shown',
    no_clarity: 'No plan yet: no recommendation, no deadline or nothing in stock; all it still needs',
    allocated: 'Allocated / in process in Uniware, not packed yet (Uniware daily file)',
    packed: 'Allocated qty of POs whose packages are packed but not ready to ship (Uniware sync)',
    putaway: 'Stock waiting for putaway (daily stock)',
  } as Record<string, string>,
  UNIT: { units: 'Units', tables: 'Table-days' } as Record<string, string>,
  TABLES_OFF: 'Table-days needs the packing tables in Masters > PO Working Masters > Warehouses',
  ROW: { TOTAL: 'Total', PLANNED: 'Planned', PARTIAL: 'Partial', UNSOLVED: 'Unsolved', OPEN: 'Open POs', GROUP: 'Channel group', GRAND: 'Grand total', CAPACITY: 'Capacity / day', UTIL: 'Utilisation' },
  ROW_HELP: {
    planned: 'POs the plan sends in full',
    partial: 'POs the plan sends in part (the rest is in Unsolved)',
    unsolved: 'Units the plan cannot send',
  } as Record<string, string>,
  CAPACITY: (tables: number, per: number, units: number) => `${tables.toLocaleString('en-IN')} tables x ${per.toLocaleString('en-IN')} units / table / day = ${units.toLocaleString('en-IN')} units / day`,
  NOT_SET: (codes: string) => `Packing capacity not set for ${codes}: fill packing tables and units per table in Masters > PO Working Masters > Warehouses (no utilisation until then).`,
  HOW: "Load = units the engine plans to pack on its pack day (same day as dispatch; it moves a PO later when the tables are full). Overdue goes into today. Same plan as the PO level.",
  NOT_RUN_TITLE: 'No plan yet',
  NOT_RUN_SUB: 'Run the recommendations (Refresh on the Recommendations card) after the daily stock is loaded.',
  RUN: (runDay: string, dataDay: string) => `Plan of ${runDay} · stock of ${dataDay}`,
  CAP_SHORT: (n: number) => `${n} PO${n === 1 ? '' : 's'} could not fit in the tables before the last pack day`,
  POS_TITLE: (col: string, group: string | null) => `${col}${group ? ` · ${group}` : ''}`,
  POS_SUB: "POs in this cell, in the engine's order. Click a PO to open it.",
  POS_TRUNCATED: (n: number) => `Showing the first ${n.toLocaleString('en-IN')} POs.`,
  STATUS: { planned: 'Planned', partial: 'Partial' } as Record<string, string>,
  CAPACITY_FULL: 'tables full',
} as const

/** Step 9 (2026-12-07): packages from Uniware, READ ONLY (backend opw-packages.ts, API #189); made in Uniware by the warehouse. */
export const OPW_PACK_STAGE: Record<string, { label: string; tone: 'ok' | 'warn' | 'crit' | 'info' | 'neutral' | 'primary'; help: string }> = {
  not_read: { label: 'Uniware not read yet', tone: 'neutral', help: 'No Uniware data yet: the sync reads a PO once it is marked uploaded; the daily file has no open sale order for it' },
  not_picklisted: { label: 'Not picklisted', tone: 'neutral', help: 'Nothing allocated in Uniware yet' },
  picklist_part: { label: 'Picklist part', tone: 'warn', help: 'Part of what is left is allocated / in process in Uniware' },
  picklisted: { label: 'Picklisted', tone: 'info', help: 'All that is left is allocated / in process in Uniware' },
  packed: { label: 'Packed', tone: 'info', help: 'Every live package is packed' },
  rts: { label: 'RTS', tone: 'primary', help: 'Every live package is ready to ship' },
  dispatched: { label: 'Dispatched', tone: 'ok', help: 'Uniware shows it fully dispatched / complete' },
  cancelled_in_uniware: { label: 'Cancelled in Uniware', tone: 'crit', help: 'The sale order is cancelled in Uniware' },
}
/** PO status column (PM 2026-12-28), in ladder order; the PO shows the lowest of its shipments. */
export const OPW_PO_STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'crit' | 'info' | 'neutral' | 'primary'; rank: number; help: string }> = {
  not_in_uniware: { label: 'Not in Uniware yet', tone: 'neutral', rank: 0, help: 'No sale order code on this PO yet' },
  not_read: { label: 'Not read yet', tone: 'neutral', rank: 1, help: 'The PO has a sale order code, but POST FG has not read it from Uniware' },
  so_created: { label: 'SO Created', tone: 'neutral', rank: 2, help: 'The sale order is in Uniware; picking has not started' },
  picklist_created: { label: 'Picklist created', tone: 'info', rank: 3, help: 'On a picklist made from POST FG; picking has not started' },
  picking: { label: 'Picking', tone: 'warn', rank: 4, help: 'Being picked in Uniware' },
  picked: { label: 'Picked', tone: 'warn', rank: 5, help: 'Picked, not packed yet' },
  packed: { label: 'Packed', tone: 'info', rank: 6, help: 'Packed, not ready to ship yet' },
  rts: { label: 'RTS', tone: 'primary', rank: 7, help: 'Ready to ship' },
  dispatched: { label: 'Dispatched', tone: 'ok', rank: 8, help: 'Dispatched in Uniware' },
  cancelled: { label: 'Cancelled', tone: 'crit', rank: 9, help: 'The sale order is cancelled in Uniware' },
}
/** 'Partial POs' (PM 2026-12-28, POSTFG-64): what blocks a PO, in the order shown on a tie, and what to do for the whole group. */
/** actions = one press for the whole group (OpwGroupAction.tsx); 'hold' since 2026-12-29. */
export type OpwGroupAction = 'planning' | 'transfer' | 'copt' | 'partial' | 'hold'
export const OPW_BLOCKERS: Record<string, { label: string; help: string; actions: OpwGroupAction[] }> = {
  other_warehouse: { label: 'Stock in another warehouse', help: 'Most of the short units are on the shelf at another warehouse', actions: ['transfer', 'partial'] },
  inward_in_time: { label: 'Waiting on inward', help: 'Most of the short units come in before the last dispatch day: hold the PO', actions: ['hold'] },
  inward_late: { label: 'Inward lands too late', help: 'Most of the short units come in after the last dispatch day: ask COPT for a later appointment', actions: ['copt', 'partial'] },
  no_inward: { label: 'No stock coming', help: 'Nothing is planned for most of the short units: ask planning to produce them', actions: ['planning', 'partial'] },
  appointment: { label: 'Appointment at risk', help: 'The last dispatch day has passed: ask COPT for a new appointment', actions: ['copt'] },
  capacity: { label: 'Packing capacity', help: 'The stock is there, but the packing tables are full up to the last pack day', actions: ['copt'] },
}
type GroupNumbers = { holdTo: string | null; pos: number; units: number; rows: number; cancelUnits: number; loss: number }
const nIN = (n: number) => n.toLocaleString('en-IN')
const nPos = (n: number) => `${nIN(n)} PO${n === 1 ? '' : 's'}`
export const OPW_GROUP_TEXT = {
  LABEL: { planning: 'Request production', transfer: 'Raise transfers', copt: 'Ask COPT for a new appointment', partial: 'Ship partial, cancel the rest', hold: 'Confirm holds' } as Record<OpwGroupAction, string>,
  CONFIRM: { planning: 'Send to planning', transfer: 'Create the transfers', copt: 'Send to COPT', partial: 'Ship partial, cancel the rest', hold: 'Confirm holds' } as Record<OpwGroupAction, string>,
  SUB: (group: string, n: number) => `${group} · ${nPos(n)}`,
  WHAT: {
    planning: (a: GroupNumbers) => `${nIN(a.rows)} production request${a.rows === 1 ? '' : 's'} (one per warehouse and SKU), ${nIN(a.units)} units, for ${nPos(a.pos)}`,
    transfer: (a: GroupNumbers) => `${nIN(a.rows)} suggested transfer${a.rows === 1 ? '' : 's'}, ${nIN(a.units)} units, for ${nPos(a.pos)}`,
    copt: (a: GroupNumbers) => `${nPos(a.pos)} marked "Appointment change", and the COPT team gets a bell message`,
    partial: (a: GroupNumbers, inr: (v: number) => string) => `${nPos(a.pos)}: send the ${nIN(a.units)} units on the shelf, cancel ${nIN(a.cancelUnits)} units (loss ${inr(a.loss)})`,
    hold: (a: GroupNumbers, inr: (v: number) => string) => `${nPos(a.pos)} held for ${nIN(a.units)} units on their way${a.holdTo ? `, the latest until ${a.holdTo}` : ''} (loss left after waiting ${inr(a.loss)})`,
  } as Record<string, (a: GroupNumbers, inr: (v: number) => string) => string>,
  NOTE: {
    planning: 'Planning answers on the Planning requests tab. Units already asked for are not asked again.',
    transfer: 'A transfer moves the whole suggested quantity, so it can also serve POs outside this group. Drafts only: nothing goes to Uniware until someone creates the sale order.',
    copt: 'The date is a request. The appointment itself is changed by COPT in PO Overview.',
    partial: 'This is recorded as the final action. Nothing is cancelled in Uniware by itself. POs with nothing on the shelf are left out.',
    hold: 'This is recorded as the final action. Each PO is held until its own stock lands. Pack what is available now; everything is dispatched together. Nothing changes in Uniware.',
  } as Record<OpwGroupAction, string>,
  EMAIL_ON: 'The planning team gets one email.', EMAIL_OFF: 'The planning email is switched off, so the planning roles get a bell message.',
  SAME_CITY: 'Same city', OTHER_CITY: 'Other city', NOW: 'draft made now', APPROVAL_FIRST: 'Planning approves first', TOTAL: (n: number, saves: string) => `${nIN(n)} transfer${n === 1 ? '' : 's'} · ${saves} saved`,
  COLS: ['Route', 'SKU', 'Qty', 'POs', 'Saves'],
  RESULT: { created: 'draft created', pending: 'waiting in Approvals', failed: 'not created' } as Record<string, string>,
  COVERED: (n: number) => `${nIN(n)} transfer${n === 1 ? ' is' : 's are'} already raised`, ALREADY: (n: number) => `${nIN(n)} units already asked for`,
  LEFT_OUT: (n: number, why: string) => `${nPos(n)} left out: ${why}`,
  NOTHING: 'Nothing to do for these POs.', DATE: 'New appointment date to ask for', REMARK: 'Remark (optional)', DONE: 'Done.', BUSY: 'Working…', CANCEL: 'Cancel', CLOSE: 'Close',
  OPEN_D2C: 'Open D2C Internal Transfers',
} as const
/** Masters > PO Working Masters (2026-12-28, PM POSTFG-64 item 5): the masters left Open PO Working, its settings stayed. */
export const OPW_MASTERS_PAGE = {
  TITLE: 'PO Working Masters', MOVED: 'The masters moved to', LINK: 'Masters > PO Working Masters', EMPTY: (labels: string) => `Not filled yet: ${labels}. Open PO Working uses its standard rule until they are.`,
} as const
export const OPW_CARD_TEXT = {
  PARTIAL_DAYS: 7, FULL: 'Full stock', UNKNOWN: 'Not worked out yet', COLUMN: "What's blocking",
  TODAY: 'Working Date: Today', TODAY_HINT: (overdue: number) => `full stock, ready to work${overdue ? ` · ${overdue} from earlier days` : ''}`,
  PARTIAL: 'Partial POs', PARTIAL_HINT: 'not full stock, working date up to 7 days from today',
  CRITICAL: 'Critical POs', CRITICAL_HINT: 'tagged Critical by POST FG',
  GROUPS: "Partial POs by what's blocking them", GROUP_ALL: 'Show all', AT_RISK: (v: string) => `${v} at risk`, POS: (n: number) => `${n} PO${n === 1 ? '' : 's'}`,
  OLD_RUN: 'These POs are from an older run. Press Refresh on Recommendations to see what blocks them.',
} as const
/** Partial POs board (PM design 2026-12-29, P1 / P1b / P1c / P1d): PO view + SKU view, each as a board or a list. */
export const OPW_PARTIAL = {
  BY: { PO: 'po', SKU: 'sku' }, LOOK: { BOARD: 'board', LIST: 'list', TABLE: 'table' }, PARAM: { BY: 'by', LOOK: 'look' },
  /** Cards per board column / rows per list group before 'more'. */
  FIRST: 5, STEP: 20,
  /** Decided per PO, never per SKU. */
  PO_ONLY: ['appointment', 'capacity', 'unknown'] as readonly string[],
} as const
export const OPW_PARTIAL_TEXT = {
  PO: 'PO view', SKU: 'SKU view', BOARD: 'Board', LIST: 'List', TABLE: 'Table',
  MORE: (n: number) => `+ ${n.toLocaleString('en-IN')} more`, EXPAND: 'Expand all', COLLAPSE: 'Collapse all',
  RISK: 'at risk', DISPATCH: 'Dispatch', FILL: 'Fill now', REC: 'Recommended', SHORT: 'Short', VALUE: 'Value at risk', NEXT: 'Next inward or source',
  NO_NEXT: 'No inward date', NEXT_IN: (qty: string, day: string) => `${qty} on ${day}`, FROM: (codes: string) => `Transfer from ${codes}`,
  IN_TIME: 'Comes before dispatch', SPARE: 'spare', SKUS: (n: number) => `${n.toLocaleString('en-IN')} SKU${n === 1 ? '' : 's'}`,
  ROUTES: (n: number) => `${n.toLocaleString('en-IN')} route${n === 1 ? '' : 's'}`, SAVES: 'saves', AVAIL_REQ: 'Available / required',
  FULL_LINES: (n: number) => `${n.toLocaleString('en-IN')} SKU${n === 1 ? ' is' : 's are'} fully available`, OPEN: 'Open PO panel', EMPTY: 'No partial POs for these picks',
  EMPTY_SUB: 'Every PO here has full stock, or is due later than 7 days from today.',
  SKU_NOTE: 'Available / required counts only the POs short of that SKU. "Spare" is stock beyond what that warehouse needs for its own open POs.',
  PER_PO: (n: number) => `${n.toLocaleString('en-IN')} POs (appointment, packing capacity) are decided per PO: see PO view.`,
  SKU_ACTIONS: 'An SKU action applies to every PO listed under that SKU.',
} as const
/** Decide per SKU (PM design P2, 2026-12-30). No split: a PO goes to the channel once and is closed (user). */
export type OpwSkuPick = 'ship' | 'hold' | 'transfer' | 'cancel'
export const OPW_DECIDE = {
  TITLE: 'Decide per SKU', SHOW: { CALL: 'call', RISK: 'risk', ALL: 'all' }, NEEDS: 'Needs a call', RISK: 'At risk', ALL: 'All SKUs',
  HEAD: (n: number, risk: number) => `${n} SKU${n === 1 ? ' needs' : 's need'} a call${risk ? ` · ${risk} running out at the channel` : ''}`,
  /** Rows shown before 'Show all'. */
  FIRST: 10, SHOW_ALL: (n: number) => `Show all ${n} SKUs`,
  COLS: [['SKU', '30%'], ['Required', '11%'], ['Available', '12%'], ['Loss', '11%'], ['Inward', '9%'], ['Action', '27%']], ACTION_OF: (sku: string) => `Action for ${sku}`, NONE: 'No SKU here.',
  SHIP_ALL: (n: string) => `Ship all ${n}`, SHIP_CANCEL: (n: string, c: string) => `Ship ${n}, cancel ${c}`, CANCEL_SHORT: (c: string) => `Cancel ${c}, none available`,
  HOLD: (d: string) => `Hold until ${d}`, TRANSFER: (w: string) => `Wait for transfer from ${w}`, CANCEL_LINE: 'Cancel this SKU',
  COVER: (d: number) => (d < 1 ? 'Channel runs out today' : `Channel runs out in ${d} d`),
  COVER_HELP: (hand: string, way: string, drr: string) => `The channel has ${hand} units and ${way} on the way, and sells about ${drr} a day (last 7 days). Under 7 days = the PO is Critical and gets stock first.`,
  IF: 'If approved', SEND: 'Send', CANCEL: 'Cancel', LOSS: 'loss', LOSS_CAP: 'Loss', WAITS: (d: string) => `Pack what is available now, dispatch together after ${d}`, WAITS_TRANSFER: 'Pack what is available now, dispatch together when the transfer arrives',
  ONCE: 'The PO goes to the channel once, with what we can send, and is then closed. If one SKU waits, the rest can be packed now, but the whole PO is dispatched together. This is a record only: nothing changes in Uniware.',
  WHY: 'Not the recommendation: give a reason and a remark', RESET: 'Back to recommended', APPROVE: (n: number) => `Approve ${n} SKU action${n === 1 ? '' : 's'}`, SAVED: (t: string) => `Saved. Final action: ${t}`,
  SKU_LABEL: { ship: 'Ship what we have, cancel the rest', hold: 'Hold for inward', transfer: 'Wait for the transfer', cancel: 'Cancel this SKU' } as Record<OpwSkuPick, string>,
  /** Buttons per cause of the SKU view. */
  SKU_BUTTONS: { no_inward: ['ship', 'cancel'], inward_late: ['ship', 'cancel'], inward_in_time: ['hold', 'ship'], other_warehouse: ['transfer', 'ship'] } as Record<string, OpwSkuPick[]>,
  SKU_SUB: (sku: string, n: number) => `${sku} · ${n.toLocaleString('en-IN')} PO${n === 1 ? '' : 's'}`,
  SKU_NOTE: 'The other SKUs of these POs keep their own decision, or the recommendation. This is a record only: nothing changes in Uniware.',
  EFFECT: (pos: string, send: string, cancel: string, loss: string) => `${pos} POs: send ${send} units of this SKU, cancel ${cancel} (loss ${loss})`,
  LEFT_OUT: (n: number, why: string) => `${n.toLocaleString('en-IN')} PO${n === 1 ? '' : 's'} left out: ${why}`, CONFIRM: (n: number) => `Save for ${n.toLocaleString('en-IN')} PO${n === 1 ? '' : 's'}`,
  DONE: 'Saved.', CLOSE: 'Close', BACK: 'Cancel',
} as const
/** Working Date: Today as a board by PO status (PM design W1b, 2026-12-29); the table stays the default. */
export const OPW_TODAY = {
  PARAM: 'today', LOOK: { TABLE: 'table', BOARD: 'board' },
  /** Always shown, in this order; any other status only when a PO has it. */
  COLUMNS: ['so_created', 'picklist_created', 'picking', 'picked', 'packed'], NOTHING: 'Nothing here', UNITS: 'units', PICK: (po: string) => `Select ${po}`,
} as const
/** 'Complete Orders' tab (PM 2026-12-28, POSTFG-64). */
export const OPW_COMPLETE_TEXT = {
  HELP: 'POs where every shipment is RTS or dispatched and nothing is left to send, and cancelled POs. A PO sent only in part stays in PO level.',
  WINDOW: 'PO date', DAYS: (n: number) => `Last ${n} days`, RTS_ALWAYS: 'POs still at RTS are always listed, whatever their PO date.',
  SEARCH: 'Search PO number, channel, location, sale order', STATUS: 'Status', STATUSES: ['rts', 'dispatched', 'cancelled'],
  TOTAL: 'complete POs', VALUE: 'PO value', FROM: 'Known from', CLOSED_BY: { uniware: 'Uniware', team: 'Team (PO Overview)' } as Record<string, string>,
  TEAM_STATUS: 'Team status', DISPATCHED_ON: 'Dispatched on', DELIVERED_ON: 'Delivered on', INVOICE: 'Invoice no.',
  TRUNCATED: (n: number) => `Only the newest ${n.toLocaleString('en-IN')} POs are shown. Choose fewer days to see all of them.`,
  EMPTY_TITLE: 'No complete POs', EMPTY_SUB: 'Nothing matches these picks. Try more days or clear the search.',
} as const
export const OPW_PO_STATUS_TEXT = {
  COLUMN: 'PO status', MULTI: 'Multiple Shipments', SHIPMENTS_FILTER: 'Shipments', SINGLE: 'One shipment', NONE: 'No shipment yet',
  SHIPMENT: (n: number) => `Shipment ${n}`, COUNT: (n: number) => `${n} shipments`, MORE: (n: number) => `+${n} more`,
  LOWEST: 'The lowest status of its shipments', LEFT: (n: string) => `${n} left to pack`,
  WORK_STATUS: 'Team status',
} as const
export const OPW_PACK_TEXT = {
  TITLE: 'Packages (from Uniware)',
  BUTTON: (n: number) => `Packages (${n})`,
  NOTE: "Picklists and packages are made in Uniware by the warehouse; this shows Uniware's state (read only).",
  SYNC_AT: (t: string) => `Uniware sync last ran ${t}`,
  CHANGED_AT: (t: string) => `this PO last changed in Uniware ${t}`,
  NO_SYNC: 'The Uniware sync has not read this PO yet (it reads POs marked uploaded, every 30 min).',
  NO_PACKAGES: 'No shipping packages in Uniware yet.',
  CUT: 'Uniware lists more packages than fit here; open the sale order in Uniware for all of them.',
  CHECK_SENT: 'All qty picklisted or the short qty cancelled (final action)',
  CHECK_RTS: 'All packages RTS',
  READY: 'Ready for Logistics',
  NOT_READY: 'Not ready for Logistics yet',
  FILTER: 'Stage',
} as const

/** Rollout step B (2026-12-16): the chip rows over the PO list. */
export const OPW_SCOPE_TEXT = {
  WAREHOUSE: 'Warehouse',
  CHANNEL: 'Channel',
  NO_WAREHOUSE: 'No warehouse',
  NO_CHANNEL: 'No channel',
  NOT_MOTHER: 'Not a mother warehouse',
  DEADLINE_FROM: 'Deadline from',
} as const

/** Rollout step C (2026-12-16): the outcome columns (PRD 6), in this order; help = how each is worked out. */
export const OPW_OUTCOME_TEXT = {
  PO_QTY: 'PO qty', PO_VALUE: 'PO value', GMV: 'GMV value', AVAILABLE: 'Available qty', ALLOCATED: 'Allocated in Uniware', LOSS: 'Loss',
  FILL_NOW: 'Current fill rate', FILL_HOLD: 'Fill if hold', HOLD_DAYS: 'Hold days', WHY_HOLD: 'Why hold', CANCEL: 'Cancel',
  HELP: {
    PO_QTY: 'The full PO qty, whatever its status. Left to send = PO qty minus what is already sent or cancelled in Uniware',
    PO_VALUE: 'The full PO value (PO qty x PO price), whatever its status; hover a value = what is left to send',
    GMV: 'The full PO qty x MRP, whatever its status; hover a value = what is left to send',
    AVAILABLE: 'Units on the shelf for this PO once stock is split to lose the least money. POs not planned (Done in Uniware / not a mother warehouse): units of its SKUs on the shelf at its warehouse, not reserved for it',
    ALLOCATED: "Units Uniware has allocated or in process for this PO's sale orders (Uniware daily file)",
    LOSS_CARD: 'Expected loss', LOSS_CARD_HINT: (n: string, after: string) => `on ${n} POs if no more stock arrives · ${after} after the recommended actions`,
    LOSS: 'If nothing more arrives: short qty x PO price (red), short qty x MRP (grey). Short = qty left to send - available',
    FILL_NOW: '(Already sent + available) x MRP / GMV of the full PO',
    FILL_HOLD: '(Already sent + available + held) x MRP / GMV of the full PO; blank when there is nothing to hold for',
    HOLD_DAYS: 'Days until the held stock can leave; blank when holding would miss the dispatch date',
    WHY_HOLD: 'Stock arriving in time: a transfer from another warehouse or a new inward from a manufacturer',
    CANCEL: 'Qty left to send - (available + held) and its loss at PO price',
  },
  VALUE_LEFT: (v: string) => `${v} left to send`,
  LEFT_TO_SEND: (n: number) => `${n.toLocaleString('en-IN')} left to send`,
  NOT_RUN: 'Comes with the next recommendations run',
  SHELF_ONLY: 'On the shelf at its warehouse (not planned, not reserved for this PO)',
  NO_MRP: (n: number) => `${n} line(s) have no MRP: their GMV is counted as 0`,
  FILL_SUMMARY: 'fill rate (GMV)',
  EXPORT_LEFT: 'Left to send', EXPORT_LEFT_VALUE: 'Left to send (PO value)', EXPORT_LEFT_GMV: 'Left to send (GMV)', EXPORT_LOSS_GMV: 'Loss at GMV', EXPORT_HOLD_QTY: 'Why hold (qty)', EXPORT_CANCEL_LOSS: 'Cancel loss',
} as const

/** Rollout step D (2026-12-16): SKU contribution + the warehouse-wise view (PRD 11). */
/** Rollout item 8 (2026-12-16): Transfers tab, read only until the D2C transfer link is agreed with its owner. */
/** Rollout item 7 (2026-12-16): tick POs in the SKU short drawer -> send their short qty to a manufacturer / cancel it. */
export const OPW_MFG_TEXT = {
  SELECT_ALL: 'Select all short', SELECT_ALL_HELP: 'Late POs (last dispatch passed) are left out: tick them one by one',
  SELECTED: (pos: number, units: string, value: string, gmv: string) => `${pos} PO${pos === 1 ? '' : 's'} · ${units} short unit${units === '1' ? '' : 's'} · ${value} at PO price · ${gmv} GMV`,
  NONE: 'Tick the POs whose short qty you want to act on',
  SEND: 'Ask planning', CANCEL_SHORT: 'Cancel short qty',
  SEND_TITLE: 'Ask the planning team for this SKU', SEND_SUB: 'The planning team gets SKU, qty and needed-by by email (set in Users & Roles > Settings > Open PO Working) and answers in POST_FG. Until then the recommendations count it as stock coming on the needed-by day.',
  QTY: 'Qty', NEEDED_BY: 'Needed by', NEEDED_HELP: (putaway: number) => `Earliest last dispatch of the ticked POs that has not passed, minus ${putaway} putaway day(s)`,
  DELIVER_TO: 'Deliver to', NOTE: 'Note (optional)',
  CANCEL_TITLE: 'Cancel the short qty', CANCEL_SUB: 'Final action Cancel short qty on each ticked PO (a decision record only). Not the recommendation = a reason and a remark.',
  REASON: 'Reason (when not the recommendation)', REMARK: 'Remark',
  SAVED_SEND: 'Asked: the planning team gets it by email (now or with the next summary); the recommendations count it in a few seconds',
  SAVED_CANCEL: (ok: number, failed: number) => `Cancel short qty saved on ${ok} PO(s)${failed ? `, ${failed} failed (see below)` : ''}`,
  REQUESTS: 'Requests to planning', REQ_LINE: (qty: string, by: string, who: string) => `${qty} units by ${by} · ${who}`,
  REQ_CANCEL: 'Cancel request', REQ_CANCELLED: 'Cancelled',
} as const

/** 2026-12-17: Planning requests tab (the planning team's page; link in their email) + the settings section. */
export const OPW_PLANNING_TEXT = {
  HELP: 'Planners ask for short SKUs from the SKU short tab (Ask planning). The planning team gets SKU, qty and needed-by by email and answers here: the day and qty the stock reaches the warehouse, or that they cannot make it. The recommendations count the planned qty on that day; Cannot = short again. Whoever asked hears the answer in the bell.',
  FILTER: 'Show',
  FILTERS: { open: 'Waiting for an answer', planned: 'Planned', cannot: 'Cannot make it', cancelled: 'Cancelled', all: 'All' },
  SEARCH: 'Search SKU / product / warehouse',
  EMPTY_TITLE: 'No requests here', EMPTY_SUB: 'Requests come from the SKU short tab: tick the short POs and press Ask planning.',
  SEND_NOW: (n: number) => `Email ${n} waiting to planning now`, SENT: (n: number, u: string) => `Emailed ${n} request${n === 1 ? '' : 's'} (${u} units) to the planning team`,
  NOT_MAILED: 'Not emailed yet', MAILED: (at: string) => `Emailed ${at}`,
  ANSWER: 'Answer', CHANGE: 'Change answer',
  REPLY_TITLE: 'Planning answer', REPLY_SUB: 'When the stock reaches the warehouse and how much. The recommendations count it on that day.',
  PLANNED: 'We will make it', CANNOT: 'Cannot make it', PLANNED_DATE: 'Reaches the warehouse on', PLANNED_QTY: 'Qty', NOTE: 'Note (optional)',
  SAVED: 'Answer saved: the recommendations run again in a few seconds; whoever asked is told in the bell',
  STATUS: { planned: (q: string, d: string) => `Planned: ${q} by ${d}`, cannot: 'Cannot make it', open: 'Waiting for planning', cancelled: 'Cancelled' },
  COLS: { sku: 'SKU', product: 'Product', warehouse: 'Warehouse', qty: 'Qty', neededBy: 'Needed by', asked: 'Asked by', mailed: 'Email', answer: 'Planning answer' },
} as const

export const OPW_PLANNING_SETTINGS_TEXT = {
  SUB: 'The email to the planning team for SKUs Open PO Working needs, and who hears about it in the bell. The planning team answers on the Planning requests tab of Open PO Working (the email has the link): give them a role with Edit on Open PO Working.',
  EMAILS: 'Email the planning team', EMAILS_HINT: 'Off = no email; the roles below still hear about new requests in the bell',
  TO: 'To', CC: 'CC', ADDRESS_HINT: 'Type an address and press Enter (paste several separated by commas)', ADD: 'Add',
  WHEN: 'When to send', EACH: 'One email per request, at once', SUMMARY: 'One summary of all new requests at these times (IST)',
  TIME_ADD: 'Add time', TIMES_HINT: 'Requests after the last time wait for the next one (or Email now on the Planning requests tab)',
  SUBJECT: 'Subject', BODY: 'Email text', PLACEHOLDERS: 'Filled in when sent:',
  PLACEHOLDER_HELP: { '{count}': 'number of SKU lines', '{units}': 'total units', '{list}': 'the table SKU · Qty · Needed by (keep it)', '{link}': 'link to the Planning requests tab', '{sender}': 'who pressed Email now (else POST_FG)', '{date}': "today's date" } as Record<string, string>,
  RESET: 'Back to the prefilled text',
  PLANNING_ROLES: 'Bell: who hears about new requests', REPLY_ROLES: 'Bell: who hears the planning answer (the person who asked always does)', ROLES_PLACEHOLDER: 'Pick roles',
  SAVE: 'Save', SAVED: 'Saved', DISCARD: 'Discard', UNSAVED: 'Unsaved changes', WAITING: (n: number) => `${n} request${n === 1 ? '' : 's'} not emailed yet`,
} as const

export const OPW_TRANSFER_TEXT = {
  NOT_RUN_TITLE: 'No recommendations yet', NOT_RUN_SUB: 'Run the recommendations on the PO level first.',
  EMPTY_TITLE: 'No transfers suggested', EMPTY_SUB: 'The engine found no stock worth moving between mother warehouses in time.',
  RUN: (run: string, data: string) => `Recommendations of ${run} · stock of ${data}`,
  SEARCH: 'Search SKU / product / PO',
  CREATE: (n: number, direct: boolean) => `${direct ? 'Create transfer drafts' : 'Request transfers'}${n ? ` (${n})` : ''}`,
  CREATE_HINT: (direct: boolean) => (direct ? 'Tick the transfers to move. The drafts are made at once in D2C Internal Transfers.' : 'Tick the transfers you need. Planning approves them, then the drafts are made in D2C Internal Transfers.'),
  CONFIRM: (n: number, direct: boolean) => `${n} route${n === 1 ? '' : 's'}: ${direct ? (n === 1 ? 'draft made now' : 'drafts made now') : 'sent to Planning for approval'}. Nothing goes to Uniware yet.`,
  CONFIRM_YES: 'Yes, go ahead', CONFIRM_NO: 'Cancel',
  RESULT: { created: 'draft made', pending: 'sent to Approvals', failed: 'not made' } as Record<string, string>,
  SKIPPED: (n: number) => `${n} left out: already in a transfer or waiting for approval.`, OPEN_D2C: 'Open D2C Internal Transfers',
  LATE: 'Arrives after the earliest PO last dispatch day',
  LEFT_NEG: 'The source would go below its own open POs: check before moving',
  POS_SUB: 'POs this transfer covers, earliest last dispatch first',
  STATUS: { suggested: 'Suggested', waiting: 'Waiting for approval', in_transfer: 'In a transfer' } as Record<string, string>,
  HELP: 'Every transfer the recommendations suggest, one row per route and SKU. Value saved = loss avoided at PO price (GMV at MRP below). Left at source = shelf at the source minus its own POs and every transfer out.',
} as const

export const OPW_SKU_PIVOT_TEXT = {
  SHARE: '% of PO',
  SHARE_HELP: "The SKU's share of the PO's GMV at MRP: the bigger it is, the more its shortage hurts the fill rate",
  TOTAL: 'Total short',
  CELL_HELP: 'short / on shelf. Click to see the POs that need it here',
  SPARE: (qty: number) => `${qty.toLocaleString('en-IN')} on the shelf, not short here: a transfer could help`,
  BY_WAREHOUSE: 'By warehouse',
  ONE_PER_ROW: 'One row per SKU, a column per warehouse. Pick one warehouse for the full list.',
} as const

/** Item 9 (2026-12-17): picklists in Uniware (preview dialog on the Open POs tab + Settings > Open PO Working card). */
export const OPW_PICKLIST_TEXT = {
  BUTTON: (n: number) => `Picklist in Uniware (${n})`,
  TITLE: 'Picklist in Uniware',
  SUB: 'Read from Uniware just now. Ready POs go into one picklist; a shipping package is made first where stock is allocated but not packed. The rest are left out with the reason.',
  READING: 'Reading the sale orders from Uniware…',
  WAREHOUSE: (wh: string) => `Warehouse ${wh}`,
  DEST: { INVOICING: 'Direct to invoicing', STAGING: 'Direct to staging', STAGING_TO_INVOICING: 'Staging to invoicing' } as Record<string, string>,
  STATE: {
    ready: 'Ready', needs_package: 'Package made first', picked: 'Already picking', not_allocated: 'No stock allocated',
    not_in_uniware: 'Not in Uniware', no_code: 'No sale order', other_warehouse: 'Other warehouse', error: 'Could not read',
  } as Record<string, string>,
  COLS: { po: 'PO number', channel: 'Channel', so: 'Sale order', state: 'In the picklist?', why: 'Why / packages', units: 'Units' },
  CAN_GO: (n: number, units: string) => `${n} PO(s), ${units} units go into the picklist`,
  NONE: 'None of these POs can go into a picklist now.',
  OFF: 'Creating picklists is switched off on this server (OPW_PICKLIST_ENABLED). This preview only reads.',
  NO_RIGHT: 'You need the special permission "Open PO Working: picklists in Uniware" to create it.',
  CREATE: 'Create picklist in Uniware',
  ALLOCATE: (n: number, units: string) => `Allocate stock in Uniware first for ${n} PO(s) that have none (${units} units)`,
  ALLOCATE_HELP: 'Reserves the full quantity and makes the package. A PO that gets only part of its stock is left out of the picklist.',
  ALLOCATE_CREATE: 'Allocate and create picklist',
  ALLOCATE_CONFIRM: 'This writes into Uniware: it reserves real stock, makes packages and a picklist. It cannot be undone from POST_FG (the warehouse cancels in Uniware). Go ahead?',
  WILL_ALLOCATE: 'Allocated first',
  CREATING: 'Creating in Uniware…',
  CONFIRM: 'This writes into Uniware: shipping packages and a picklist. It cannot be undone from POST_FG (the warehouse cancels in Uniware). Go ahead?',
  DONE: (code: string | null) => `Picklist ${code ?? ''} created in Uniware.`,
  FAILED_TITLE: 'Picklist not created.',
  DONE_WITH_NOTES: 'Created, with notes:',
  READ_ERRORS: (n: number) => `${n} PO(s) could not be read from Uniware: the reason is on each row. Nothing was written.`,
  ROW_FAILED: 'Not done',
  // settings card
  S_TITLE: 'Picklists in Uniware',
  S_SUB: 'Planners tick POs on Open PO Working > Picklist in Uniware. Who may create = the special permission "Open PO Working: picklists in Uniware" (Roles tab).',
  S_SWITCH: (on: boolean) => (on ? 'Server switch: ON (creating writes into Uniware)' : 'Server switch: OFF (preview only). Turned on by the developer in the server settings (OPW_PICKLIST_ENABLED).'),
  S_DEST: 'Picklist goes to (all other warehouses)',
  S_WH_TITLE: 'Per warehouse',
  S_WH_SUB: 'Where picked goods go next at each warehouse. Empty = the setting above. The person can still change it for one picklist.',
  S_WH_SAME: 'Same as above',
  DEST_LABEL: 'Picked goods go to',
  DEST_FROM: (source: 'warehouse' | 'default', wh: string | null) =>
    source === 'warehouse' ? `Default for ${wh ?? 'this warehouse'}` : 'General default (no default set for this warehouse)',
  DEST_CHANGED: 'Changed for this picklist only',
  S_MAX: 'Most POs in one picklist',
  S_SAVE: 'Save',
  S_SAVED: 'Saved',
  S_RECENT: 'Last picklists',
  S_NONE: 'No picklist created from POST_FG yet.',
}
