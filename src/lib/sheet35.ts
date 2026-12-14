import { DASH_BRAND, DASH_QC_CHANNELS, DASH_STOCK, DASH_WH_ROWS, QC_FLOW, QC_STATUSES, type BrandFrom, type DashWhRow } from '../constants/intransit'

/*
 * Inventory Calculation's rows from a build's Sheet35(2).csv (user, 2026-10-26: the Daily Snapshot in S3, read and
 * worked out in the browser). Sheet35(2) is the report's stock at component level (after the combo split): one row per
 * Split2 SKU x location x channel x stock type, with Final Units.
 *   - rows marked Consider? = No are left out (user);
 *   - rows of SKUs not in the Sheet35 master stay, flagged "not in master" (user);
 *   - SOH and in-transit side by side per SKU x channel x channel type x location; a line with neither is left out;
 *   - Stock Type Unsynced rows (quarantined stock, in Sheet35(2) since 2026-12-14) are not stock here: left out.
 */

/** The B2C report's Stock Type of quarantined stock (BE stages/inventory.ts UNSYNCED_STOCK_TYPE). */
export const UNSYNCED_STOCK_TYPE = 'Unsynced'

export interface InventoryLine {
  sku: string
  name: string
  channel: string
  type: string
  location: string
  soh: number
  inTransit: number
  available: number
  /** The SKU is not in the Sheet35 master (Found in Sheet35 Master = No). */
  notInMaster: boolean
  key: string
}

/** RFC 4180 CSV (quoted fields, "" escapes, CRLF or LF; a leading BOM dropped) into rows of fields. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0
  for (; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ } else quoted = false
      } else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); field = ''
      rows.push(row); row = []
    } else field += c
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows
}

const COLS = {
  sku: 'Split2 SKU', name: 'SKU Name', channel: 'Channel Name', type: 'Channel type', location: 'Final Location',
  stock: 'Stock Type', units: 'Final Units', consider: 'Consider?', found: 'Found in Sheet35 Master',
} as const

/** The lines of Inventory Calculation from Sheet35(2).csv's text. Throws when a needed column is missing. */
export function inventoryFromSheet35(text: string): { lines: InventoryLine[]; hidden: number } {
  const [header = [], ...body] = parseCsv(text)
  const at = Object.fromEntries(Object.entries(COLS).map(([k, c]) => [k, header.indexOf(c)])) as Record<keyof typeof COLS, number>
  const missing = (['sku', 'channel', 'type', 'location', 'stock', 'units'] as const).filter((k) => at[k] < 0).map((k) => COLS[k])
  if (missing.length) throw new Error(`Sheet35(2) has no ${missing.join(', ')} column`)
  const cell = (r: string[], k: keyof typeof COLS): string => (at[k] < 0 ? '' : (r[at[k]] ?? '').trim())
  const by = new Map<string, InventoryLine>()
  let hidden = 0
  for (const r of body) {
    if (r.length === 1 && r[0] === '') continue
    if (cell(r, 'consider').toLowerCase() === 'no') { hidden++; continue }
    if (cell(r, 'stock') === UNSYNCED_STOCK_TYPE) continue
    const sku = cell(r, 'sku')
    const channel = cell(r, 'channel')
    const type = cell(r, 'type')
    const location = cell(r, 'location')
    const key = `${sku}\u0001${channel}\u0001${type}\u0001${location}`
    let line = by.get(key)
    if (!line) {
      line = { sku, name: cell(r, 'name'), channel, type, location, soh: 0, inTransit: 0, available: 0, notInMaster: false, key }
      by.set(key, line)
    }
    if (!line.name) line.name = cell(r, 'name')
    if (cell(r, 'found').toLowerCase() === 'no') line.notInMaster = true
    const units = Number(cell(r, 'units')) || 0
    if (cell(r, 'stock') === 'Intransit') line.inTransit += units
    else line.soh += units
  }
  const lines: InventoryLine[] = []
  for (const l of by.values()) {
    if (l.soh === 0 && l.inTransit === 0) continue
    l.soh = Math.round(l.soh * 1000) / 1000
    l.inTransit = Math.round(l.inTransit * 1000) / 1000
    l.available = l.soh + l.inTransit
    lines.push(l)
  }
  return { lines, hidden }
}

// ---- In-transit Dashboard (2026-12-13, plan intransit-dashboard-plan-v2 P9 / B2) -------------------------------------

/*
 * The dashboard's figures of a day's Sheet35(2), worked out here (nothing new is stored on a build):
 *   B2C  a row counts when Consider? = Yes AND it has a WH-table row (whRowOf) - the build's own WH table rule
 *        (POST_FG stages/wh-summary.ts), rounded per row the same way, so `groups` = the stored whSummary. The other
 *        Consider? = Yes rows are `notCounted` ("Not in WH table").
 *   B2B  a row counts when Consider? = Yes AND its Channel type is a QC channel (POST_FG qc/summary.ts channelSummary);
 *        units are Final Units only - the Open PO Qty column is a memo (its units are the Unallocated rows already).
 * GMV = Final Units x MRP, COGS = Final Units x COGS (With TAX); a row with no MRP counts in units only (unpricedUnits).
 */

export type DashKind = 'b2c' | 'b2b'
/** counted = in the report's figures; not-in-wh = Consider? = Yes but no WH row / QC channel; not-considered = Consider? not Yes. */
/** unsynced: B2C Stock Type Unsynced (quarantined; in Sheet35(2) since 2026-12-14), never in the stock totals. */
export type DashRowState = 'counted' | 'not-in-wh' | 'not-considered' | 'unsynced'

/** Counted units, summed by group (B2C: WH row; B2B: channel) x stock type x entity x channel name x brand. */
export interface DashCubeRow { group: string; stock: string; entity: string; channel: string; brand: string; units: number; gmv: number; cogs: number }

/** One SKU x location x channel x stock type x entity line, for the SKU drill. */
export interface DashSkuRow {
  sku: string
  name: string
  location: string
  channel: string
  channelType: string
  stock: string
  entity: string
  brand: string
  brandFrom: BrandFrom
  units: number
  gmv: number
  cogs: number
  /** B2B: the Open PO Qty memo (never added to units). */
  openPo: number
  notInMaster: boolean
  state: DashRowState
}

export interface DashGroupTotal { group: string; units: number; gmv: number; cogs: number }

export interface DashRollup {
  kind: DashKind
  cube: DashCubeRow[]
  /** B2C: the WH table (every DASH_WH_ROWS row, rounded per row as the build); B2B: per QC channel, rounded. */
  groups: DashGroupTotal[]
  /** Consider? = Yes rows that are not counted (no WH row / not a QC channel). */
  notCounted: { units: number; gmv: number; cogs: number; rows: number }
  /** B2C Consider? = Yes rows of Stock Type Unsynced (quarantined), kept apart from the stock (2026-12-14). */
  unsynced: { units: number; gmv: number; cogs: number }
  /** Units of rows whose Consider? is not Yes. */
  notConsideredUnits: number
  unpricedUnits: number
  hasEntity: boolean
  hasBrand: boolean
  hasOpenPo: boolean
  skus: DashSkuRow[]
}

/** SKU code (lower case) -> its brand and where it came from (GET /intransit/dashboard/brands). */
export type BrandMap = Map<string, { brand: string; from: BrandFrom }>

const NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/
const INF_RE = /^([+-]?)(?:inf|infinity)$/i
/** A cell as a number the way the build reads it (POST_FG wh-summary.ts num: commas dropped, else 0). */
export const dashNum = (v: string): number => {
  const t = v.replace(/,/g, '').trim()
  if (NUMBER_RE.test(t)) return Number(t)
  const inf = INF_RE.exec(t)
  if (inf) return inf[1] === '-' ? -Infinity : Infinity
  return 0
}

const D2C_FACILITY_ROW = new Map<string, DashWhRow>([
  ['gurgaon3', 'D2C WH - Delhivery GGN'], ['mumbai2', 'D2C WH - Delhivery MUM'], ['kolkata3', 'D2C WH - Beyond KOL'],
])

/** The WH-table row a Sheet35(2) line counts in, null = not in the table (POST_FG stages/wh-summary.ts whRowOf, ported as is). */
export const whRowOf = (channelType: string, location: string): DashWhRow | null => {
  const ct = channelType.trim()
  const loc = location.trim().toLowerCase()
  if (ct === 'GGNMWH' || (ct === 'Return' && loc === 'gurgaon')) return 'MWH - Delhivery GGN'
  if (ct === 'MUMMWH' || (ct === 'Return' && loc === 'mumbai')) return 'MWH - Delhivery MUM'
  if (ct === 'KOLMWH' || (ct === 'Return' && (loc === 'kolkata' || loc === 'kol_warehouse'))) return 'MWH - Beyond KOL'
  if (ct === 'D2C') return D2C_FACILITY_ROW.get(loc.replace(/^mcaff_/, '')) ?? 'D2C WH - SR & DL'
  if (ct === 'DarkStore') return 'DarkStore'
  if (ct === 'B2C') return 'B2C (Amazon/FK/Myntra)'
  return null
}

/** A B2B Stock Type as its flow column (POST_FG qc/summary.ts flowOf): SOH stays, Intransit = Dispatched, unknown = Manual Check. */
export const qcStockOf = (v: string): string => {
  if (v === DASH_STOCK.SOH) return v
  const st = QC_STATUSES.find((s) => s.toLowerCase() === v.toLowerCase())
  if (st) return st === 'Intransit' ? 'Dispatched' : st
  return QC_FLOW.find((s) => s.toLowerCase() === v.toLowerCase()) ?? 'Manual Check'
}

/** GET /intransit/dashboard/brands' CSV (SKU Code, Brand, Brand from) as a map by lower-case SKU. */
export function parseBrands(text: string): BrandMap {
  const [header = [], ...body] = parseCsv(text)
  const at = (c: string) => header.findIndex((h) => h.trim() === c)
  const [s, b, f] = [at(DASH_BRAND.COLS.SKU), at(DASH_BRAND.COLS.BRAND), at(DASH_BRAND.COLS.FROM)]
  const out: BrandMap = new Map()
  if (s < 0 || b < 0) return out
  for (const r of body) {
    const sku = (r[s] ?? '').trim().toLowerCase()
    if (!sku) continue
    const from = (f < 0 ? 'master' : (r[f] ?? '').trim().toLowerCase()) as BrandFrom
    out.set(sku, { brand: (r[b] ?? '').trim() || DASH_BRAND.UNKNOWN, from: from === 'code' || from === 'unknown' ? from : 'master' })
  }
  return out
}

/** A SKU's brand: the brands list, else guessed from its code (DASH_BRAND.PREFIX_RULES), else Unknown. */
export function brandOf(sku: string, brands: BrandMap): { brand: string; from: BrandFrom } {
  const hit = brands.get(sku.trim().toLowerCase())
  if (hit) return hit
  const rule = DASH_BRAND.PREFIX_RULES.find(([re]) => re.test(sku))
  return rule ? { brand: rule[1], from: 'code' } : { brand: DASH_BRAND.UNKNOWN, from: 'unknown' }
}

const DASH_COLS = {
  sku: 'Split2 SKU', name: 'SKU Name', channel: 'Channel Name', type: 'Channel type', location: 'Final Location', stock: 'Stock Type',
  units: 'Final Units', consider: 'Consider?', found: 'Found in Sheet35 Master', mrp: 'MRP', cogs: 'COGS (With TAX)', entity: 'Entity',
  openPo: 'Open PO Qty',
} as const

/** The dashboard's figures of a Sheet35(2).csv (B2C or B2B). Throws when a needed column is missing. */
export function dashRollup(text: string, kind: DashKind, brands?: BrandMap): DashRollup {
  const [header = [], ...body] = parseCsv(text)
  const at = Object.fromEntries(Object.entries(DASH_COLS).map(([k, c]) => [k, header.indexOf(c)])) as Record<keyof typeof DASH_COLS, number>
  const missing = (['sku', 'type', 'location', 'stock', 'units', 'consider'] as const).filter((k) => at[k] < 0).map((k) => DASH_COLS[k])
  if (missing.length) throw new Error(`Sheet35(2) has no ${missing.join(', ')} column`)
  const cell = (r: string[], k: keyof typeof DASH_COLS): string => (at[k] < 0 ? '' : (r[at[k]] ?? ''))
  const qc = new Set<string>(DASH_QC_CHANNELS)
  const groupNames: readonly string[] = kind === 'b2c' ? DASH_WH_ROWS : DASH_QC_CHANNELS
  const acc = new Map(groupNames.map((g) => [g, { units: 0, gmv: 0, cogs: 0 }]))
  const cube = new Map<string, DashCubeRow>()
  const skus = new Map<string, DashSkuRow>()
  const notCounted = { units: 0, gmv: 0, cogs: 0, rows: 0 }
  const unsynced = { units: 0, gmv: 0, cogs: 0 }
  let notConsideredUnits = 0
  let unpriced = 0
  const brandCache = new Map<string, { brand: string; from: BrandFrom }>()
  for (const r of body) {
    if (r.length === 1 && r[0] === '') continue
    const ct = cell(r, 'type')
    const loc = cell(r, 'location')
    const u = dashNum(cell(r, 'units'))
    const price = dashNum(cell(r, 'mrp'))
    const gmv = u * price
    const cogs = u * dashNum(cell(r, 'cogs'))
    const considered = cell(r, 'consider').trim() === 'Yes'
    const group = !considered ? null : kind === 'b2c' ? whRowOf(ct, loc) : qc.has(ct.trim()) ? ct.trim() : null
    const rawStock = cell(r, 'stock').trim()
    const stock = kind === 'b2b' ? qcStockOf(rawStock) : rawStock
    const entity = cell(r, 'entity').trim()
    const channel = cell(r, 'channel').trim()
    const sku = cell(r, 'sku').trim()
    let b = brandCache.get(sku)
    if (!b) { b = brands ? brandOf(sku, brands) : { brand: '', from: 'unknown' as BrandFrom }; brandCache.set(sku, b) }
    const isUnsynced = kind === 'b2c' && stock === DASH_STOCK.UNSYNCED
    const state: DashRowState = !considered ? 'not-considered' : isUnsynced ? 'unsynced' : group ? 'counted' : 'not-in-wh'
    if (!considered) notConsideredUnits += u
    else if (isUnsynced) { unsynced.units += u; unsynced.gmv += gmv; unsynced.cogs += cogs }
    else if (!group) { notCounted.units += u; notCounted.gmv += gmv; notCounted.cogs += cogs; notCounted.rows++ }
    else {
      if (u && !price) unpriced += u
      const a = acc.get(group)!
      a.units += u; a.gmv += gmv; a.cogs += cogs
      const ck = `${group}\u0001${stock}\u0001${entity}\u0001${channel}\u0001${b.brand}`
      const c = cube.get(ck)
      if (c) { c.units += u; c.gmv += gmv; c.cogs += cogs } else cube.set(ck, { group, stock, entity, channel, brand: b.brand, units: u, gmv, cogs })
    }
    const sk = `${sku}\u0001${loc.trim()}\u0001${channel}\u0001${ct.trim()}\u0001${stock}\u0001${entity}\u0001${state}`
    const s = skus.get(sk)
    const openPo = dashNum(cell(r, 'openPo'))
    const notInMaster = cell(r, 'found').trim().toLowerCase() === 'no'
    if (s) {
      s.units += u; s.gmv += gmv; s.cogs += cogs; s.openPo += openPo
      if (notInMaster) s.notInMaster = true
      if (!s.name) s.name = cell(r, 'name').trim()
    } else {
      skus.set(sk, {
        sku, name: cell(r, 'name').trim(), location: loc.trim(), channel, channelType: ct.trim(), stock, entity, brand: b.brand, brandFrom: b.from,
        units: u, gmv, cogs, openPo, notInMaster, state,
      })
    }
  }
  return {
    kind,
    cube: [...cube.values()],
    // rounded per row, as the build's WH table (POST_FG wh-summary.ts) and channel table
    groups: groupNames.map((g) => { const a = acc.get(g)!; return { group: g, units: Math.round(a.units), gmv: Math.round(a.gmv), cogs: Math.round(a.cogs) } }),
    notCounted,
    unsynced: { units: Math.round(unsynced.units), gmv: Math.round(unsynced.gmv), cogs: Math.round(unsynced.cogs) },
    notConsideredUnits,
    unpricedUnits: Math.round(unpriced),
    hasEntity: at.entity >= 0,
    hasBrand: !!brands,
    hasOpenPo: at.openPo >= 0,
    skus: [...skus.values()],
  }
}

/** How far the worked-out groups are from the report's stored ones: the sum of |units difference| per group. */
export function dashDiff(groups: DashGroupTotal[], stored: { group: string; units: number }[]): number {
  const mine = new Map(groups.map((g) => [g.group, g.units]))
  const theirs = new Map(stored.map((s) => [s.group, s.units]))
  let diff = 0
  for (const k of new Set([...mine.keys(), ...theirs.keys()])) diff += Math.abs((mine.get(k) ?? 0) - (theirs.get(k) ?? 0))
  return diff
}
