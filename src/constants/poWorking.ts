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
  ENGINE_STATUS: `${BASE}/engine/status`,
  ENGINE_RUN: `${BASE}/engine/run`,
  ENGINE_PO: (uid: number) => `${BASE}/engine/pos/${uid}`,
} as const

/** Admin / developer may always edit (the backend checks the same); anyone else needs Editor on the page. */
export const OPW_EDIT_ROLES: readonly string[] = ['admin', 'developer']

export const OPW_MASTER = {
  CHANNEL_RULES: 'channel-rules', WAREHOUSES: 'warehouses', RATE_CITIES: 'rate-cities', LANES: 'lanes', PINCODES: 'pincodes', CITIES: 'cities', SKU_PACKS: 'sku-packs',
} as const
export type OpwMasterType = (typeof OPW_MASTER)[keyof typeof OPW_MASTER]
export const OPW_SETTINGS_VIEW = 'settings'
export type OpwView = OpwMasterType | typeof OPW_SETTINGS_VIEW
export const OPW_VIEW_PARAM = 'master'

/** A field of a master: what the form / Excel shows and checks (the server checks again). */
export interface OpwField {
  key: string
  label: string
  /** yesNo = Yes / No (saved as 1 / 0; empty = not set). */
  kind: 'int' | 'oneOf' | 'text' | 'yesNo'
  /** oneOf: a list from GET /options. */
  list?: 'poTypes' | 'rateCities'
  min?: number
  max?: number
  required?: boolean
  help: string
}
/** A key of a master row (Add form: `key` with an id / text; bulk file: `fileKey` with a name / code people know). */
export interface OpwKey { key: string; fileKey: string; label: string; pick: 'channel' | 'facility' | 'rateCity' | 'text'; help: string }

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
      // step 4 (2026-12-07): the rules team decides; empty = not set (the engine flags it on every PO)
      { key: 'minFillPct', label: 'Minimum fill %', kind: 'int', min: 1, max: 100, help: 'Below this share of the PO the channel cancels all of it (1 to 100; empty = not set)' },
      { key: 'partialAllowed', label: 'Partial dispatch allowed', kind: 'yesNo', help: 'Yes / No: No = only the full PO can go' },
    ],
    extra: [{ key: 'masterChannelType', label: 'Type in Masters' }],
    rowLabel: (r) => text(r.channel),
  },
  {
    type: OPW_MASTER.WAREHOUSES, label: 'Warehouses', owner: 'Warehouse',
    sub: 'Per warehouse: packing capacity (tables x units per table per day), buffer days (packed -> dispatched) and putaway days (arrived -> pickable).',
    keys: [{ key: 'facilityId', fileKey: 'warehouse', label: 'Warehouse', pick: 'facility', help: 'Warehouse code exactly as in Masters > Warehouses (upper / lower case matter)' }],
    fields: [
      { key: 'packingTables', label: 'Packing tables', kind: 'int', min: 0, max: 500, help: 'Tables packing B2B orders (0 to 500)' },
      { key: 'unitsPerTableDay', label: 'Units per table per day', kind: 'int', min: 1, max: 100000, help: 'Units one table packs in a day' },
      { key: 'bufferDays', label: 'Buffer days', kind: 'int', min: 0, max: 30, help: 'Days from packing to dispatch (0 to 30)' },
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
    sub: 'The rate city of a delivery city (spelt as on the channel locations; one row per spelling). Used when the location\'s pincode is not in Pincodes.',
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
]
export const opwMasterDef = (type: string) => OPW_MASTERS.find((m) => m.type === type)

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
  VIEW_ONLY: 'View only: Editor on Open PO Working (or admin / developer) can change these.',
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
  RECO_MISSING: (n: number) => `${n} rule${n === 1 ? '' : 's'} not set in Masters & settings: the engine works on without them`,
  TRACK_TITLE: 'Algorithm tracking · 30 days',
  TRACK_EMPTY: 'Accepted vs overridden shows once final actions are taken (step 7).',
  SEARCH: 'Search by PO, channel or location…',
  RULES_LABEL: 'How is this worked out?',
  EMPTY_TITLE: 'No open POs',
  EMPTY_SUB: 'Every PO is dispatched, cancelled or older than the window. New POs appear here after PO Processing & Review.',
  TRUNCATED: (n: number) => `Showing the first ${n.toLocaleString('en-IN')} open POs.`,
  STOCK_AS_OF: (d: string) => `Uniware open orders as of ${d}`,
  NO_STOCK: 'Uniware open orders: not loaded yet (Daily stock tab)',
  STEP: (n: number) => `Comes with step ${n}`,
  SKU_SHORT_TITLE: 'SKU short comes with step 5',
  SKU_SHORT_SUB: 'SKUs whose open-PO demand is more than the usable stock, with the POs they hold up, in-transit and virtual stock, remarks.',
  CAPACITY_TITLE: 'Table capacity comes with step 8',
  CAPACITY_SUB: "Units to pack per channel group for the next 7 days against each warehouse's packing tables (Masters & settings > Warehouses).",
} as const
/** Where each PO's deadline came from (backend OPW_OPEN.DEADLINE). */
export const OPW_DEADLINE_LABEL: Record<string, string> = {
  appointment: 'Appointment', first_appointment: 'First appt (COPT)', expiry: 'PO expiry', closing_tat: 'PO date + closing TAT', none: 'No date',
}

/** Engine tags (backend OPW_ENGINE.TAG): label, badge tone, what it means. */
export const OPW_TAG: Record<string, { label: string; tone: 'ok' | 'warn' | 'crit' | 'info' | 'neutral' | 'primary'; help: string }> = {
  ready: { label: 'Ready', tone: 'ok', help: 'Everything still to send is on the shelf' },
  hold: { label: 'Hold', tone: 'info', help: 'Wait for stock coming in before the last dispatch day' },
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
  send_now: 'Send now', hold: 'Hold for stock', transfer: 'Hold + transfer', appointment_change: 'Move the appointment',
}
