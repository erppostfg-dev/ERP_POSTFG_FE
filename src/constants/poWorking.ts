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
} as const

/** Admin / developer may always edit (the backend checks the same); anyone else needs Editor on the page. */
export const OPW_EDIT_ROLES: readonly string[] = ['admin', 'developer']

export const OPW_MASTER = { CHANNEL_RULES: 'channel-rules', WAREHOUSES: 'warehouses', LANES: 'lanes', CITY_ZONES: 'city-zones', SKU_PACKS: 'sku-packs' } as const
export type OpwMasterType = (typeof OPW_MASTER)[keyof typeof OPW_MASTER]
export const OPW_SETTINGS_VIEW = 'settings'
export type OpwView = OpwMasterType | typeof OPW_SETTINGS_VIEW
export const OPW_VIEW_PARAM = 'master'

/** A field of a master: what the form / Excel shows and checks (the server checks again). */
export interface OpwField {
  key: string
  label: string
  kind: 'int' | 'oneOf' | 'text'
  /** oneOf: a list from GET /options. */
  list?: 'poTypes' | 'zones'
  min?: number
  max?: number
  required?: boolean
  help: string
}
/** A key of a master row (Add form: `key` with an id / text; bulk file: `fileKey` with a name / code people know). */
export interface OpwKey { key: string; fileKey: string; label: string; pick: 'channel' | 'facility' | 'zone' | 'text'; help: string }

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
    sub: 'Per channel: PO type (B2B / B2C / D2C), priority (1 = served first) and the closing TAT. Every active channel is listed; "Not set" = no rule yet.',
    keys: [{ key: 'channelId', fileKey: 'channel', label: 'Channel', pick: 'channel', help: 'Our channel name as in Masters > Channels' }],
    fields: [
      { key: 'poType', label: 'PO type', kind: 'oneOf', list: 'poTypes', help: 'B2B, B2C or D2C' },
      { key: 'priority', label: 'Priority', kind: 'int', min: 1, max: 9, help: '1 = served first (1 to 9; same number = equal)' },
      { key: 'closingTatDays', label: 'Closing TAT (days)', kind: 'int', ...TAT, help: 'Days the channel gives us to deliver (0 to 60)' },
      { key: 'channelGroup', label: 'Channel group', kind: 'text', max: 50, help: 'e.g. Quick Commerce, Offline (as in the planners\' sheet)' },
    ],
    extra: [{ key: 'masterChannelType', label: 'Type in Masters' }],
    rowLabel: (r) => text(r.channel),
  },
  {
    type: OPW_MASTER.WAREHOUSES, label: 'Warehouses', owner: 'Warehouse',
    sub: 'Per warehouse: its zone and packing capacity (tables x units per table per day).',
    keys: [{ key: 'facilityId', fileKey: 'warehouse', label: 'Warehouse', pick: 'facility', help: 'Warehouse code exactly as in Masters > Warehouses (upper / lower case matter)' }],
    fields: [
      { key: 'zone', label: 'Zone', kind: 'oneOf', list: 'zones', help: 'The zone the warehouse is in' },
      { key: 'packingTables', label: 'Packing tables', kind: 'int', min: 0, max: 500, help: 'Tables packing B2B orders (0 to 500)' },
      { key: 'unitsPerTableDay', label: 'Units per table per day', kind: 'int', min: 1, max: 100000, help: 'Units one table packs in a day' },
    ],
    rowLabel: (r) => text(r.warehouse),
  },
  {
    type: OPW_MASTER.LANES, label: 'Lanes', owner: 'Logistics',
    sub: 'Days in transit from a warehouse to a zone, per mode (PTL, FTL, Train, Air). Empty = mode not used on that lane.',
    keys: [
      { key: 'facilityId', fileKey: 'warehouse', label: 'Warehouse', pick: 'facility', help: 'Warehouse code exactly as in Masters > Warehouses' },
      { key: 'zone', fileKey: 'zone', label: 'Zone', pick: 'zone', help: 'Destination zone' },
    ],
    fields: [dayField('ptlDays', 'PTL days'), dayField('ftlDays', 'FTL days'), dayField('trainDays', 'Train days'), dayField('airDays', 'Air days')],
    rowLabel: (r) => `${text(r.warehouse)} → ${text(r.zone)}`,
  },
  {
    type: OPW_MASTER.CITY_ZONES, label: 'City zones', owner: 'Logistics',
    sub: 'The zone of each delivery city (city spelt as on the channel locations; one row per spelling).',
    keys: [{ key: 'city', fileKey: 'city', label: 'City', pick: 'text', help: 'City as written on the channel locations' }],
    fields: [{ key: 'zone', label: 'Zone', kind: 'oneOf', list: 'zones', required: true, help: 'The city\'s zone' }],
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
  ADD: (label: string) => `Add ${label.toLowerCase().replace(/s$/, '')}`,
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
  CITIES_NO_ZONE: (n: number) => `${n} delivery cit${n === 1 ? 'y has' : 'ies have'} no zone yet`,
  NO_CITY: (n: number) => `${n} active channel location${n === 1 ? ' has' : 's have'} no city (Masters > Channel locations)`,
  ADD_ZONE: 'Add zone',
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
