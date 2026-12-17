/*
 * Planning Analytics > Stock report (2026-12-17, plan planning-analytics-plan-v2 P2): the old standalone "Stock Report
 * Explorer" rebuilt on the page's own data (no workbook upload): the day's Sheet35(2) worked out in the browser (the same
 * rollups as the Overview) and the build's stored figures. Totals follow the daily mail: only rows marked counted are in
 * them; rows of the other states are turned on by hand and always shown apart (never added).
 */

import { PA_COLOR } from './planningAnalytics'

/** The tab's own sub-tabs (POs & status comes with P3). */
export type SrTab = 'overview' | 'skus' | 'locations' | 'checks' | 'how'
export const SR_TABS: { key: SrTab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'skus', label: 'SKUs' },
  { key: 'locations', label: 'Locations' },
  { key: 'checks', label: 'Data checks' },
  { key: 'how', label: 'How it works' },
]

/** SKU bars: what they rank by. */
export type SrSkuMetric = 'total' | 'gmv' | 'intransit' | 'unallocated'
export const SR_SKU_METRICS: { key: SrSkuMetric; label: string }[] = [
  { key: 'total', label: 'Total units' },
  { key: 'gmv', label: 'GMV' },
  { key: 'intransit', label: 'In transit' },
  { key: 'unallocated', label: 'Unallocated' },
]
export const SR_TOP_SKUS = 15
export const SR_TOP_LOCATIONS = 20
/** Search waits this long after the last key. */
export const SR_SEARCH_DELAY_MS = 200

/** Row states, in the order of the chips (dashRollup's DashRowState). */
export const SR_STATES = ['counted', 'not-in-wh', 'not-considered', 'unsynced'] as const
export type SrState = (typeof SR_STATES)[number]
export const SR_STATE_LABEL: Record<'b2c' | 'b2b', Record<SrState, string>> = {
  b2c: { counted: 'Counted', 'not-in-wh': 'No WH row', 'not-considered': 'Consider? = No', unsynced: 'Unsynced (quarantined)' },
  b2b: { counted: 'Counted', 'not-in-wh': 'Not a quick-commerce channel', 'not-considered': 'Consider? = No', unsynced: 'Unsynced' },
}
/** A stacked-bar part of rows not in the totals: this prefix + the state. */
export const SR_OUT_PREFIX = 'out:'

/** Stock types in the order they are listed and stacked (others after, by name). */
export const SR_STOCK_ORDER = ['SOH', 'Unallocated (Uniware)', 'Working', 'Working Hold', 'RTS', 'Intransit', 'Dispatched', 'Manual Check', 'Unsynced'] as const
/** A row state's colour (stock types use paStageColor, constants/planningAnalytics): counted = the report's colour. */
export const SR_STATE_COLOR: Record<Exclude<SrState, 'counted'>, string> = {
  'not-in-wh': PA_COLOR.out, 'not-considered': PA_COLOR.out, unsynced: PA_COLOR.unsynced,
}
/** Data-check cards warm up with their rows: 0 = ok, then amber, orange, red (first match from the top). */
export const SR_CHECK_HEAT: { min: number; color: string }[] = [
  { min: 1000, color: PA_COLOR.crit },
  { min: 100, color: PA_COLOR.working },
  { min: 1, color: PA_COLOR.warn },
  { min: 0, color: PA_COLOR.ok },
]

/** The gap sheets of a build (each its own Data checks card), what they hold. */
export const SR_CHECK_SHEETS: { sheet: string; what: string }[] = [
  { sheet: 'Missing_Items_Report', what: 'Rows whose SKU, location or entity could not be found in a master.' },
  { sheet: 'SKU not available in Split1', what: 'SKUs with no row in Split1: their combos are not split.' },
  { sheet: 'SKU not available in Split2', what: 'Split1 SKUs with no row in Split2.' },
  { sheet: 'SKU not available in Sheet35(2)', what: 'SKUs with no MRP / COGS: counted in units, not in GMV or COGS.' },
  { sheet: 'Final SKU Not Mapped', what: 'SKUs with no row in Final SKU Mapping.' },
  { sheet: 'Final SKU Code Missing', what: 'Lines whose final SKU code is empty after the mapping.' },
  { sheet: 'PO_Not_Found_in_Export_B2B', what: 'In-transit POs not in the Uniware export: units taken from PEPIMS. Many rows usually means Export-B2B is older than PEPIMS.' },
]

export const SR_TEXT = {
  SUB: 'The day’s stock report: by group, SKU and location, with the build’s own checks',
  REPORT: 'Report',
  BUILT: 'built',
  ROWS: (v: string) => `Sheet35(2): ${v} rows`,
  LINES: (v: string) => `${v} lines read`,
  NOT_FRESH: (k: number) => `${k} ${k === 1 ? 'input' : 'inputs'} not fresh`,
  FRESH: 'Inputs fresh',
  WARNINGS: (k: number) => `${k} ${k === 1 ? 'warning' : 'warnings'}`,
  NO_BUILD: (what: string) => `No ${what} build for this day.`,
  // filters
  GROUP_B2C: 'WH row',
  GROUP_B2B: 'Channel',
  LOCATION: 'Location',
  ALL: 'All',
  STATES: 'Rows',
  STATES_HINT: 'Counted = in the mail totals. Turn on the others to see them; they are shown apart, never added.',
  STOCKS: 'Stock type',
  SEARCH: 'SKU or name',
  CLEAR: 'Clear filters',
  NONE_GROUP: '(none)',
  // overview
  STATE_TILES: 'Rows by state',
  STATE_TILES_SUB: 'All rows of the day’s Sheet35(2) that match the other filters; only Counted is in the totals.',
  BARS_GROUP: (g: string) => `Units by ${g.toLowerCase()} and stock type`,
  BARS_NOTE: 'Striped grey = rows not in the totals (turned on above), shown apart.',
  GROUP_TABLE: (g: string) => `${g} table`,
  GROUP_TABLE_NOTE: 'Counted rows; click a row to filter by it.',
  OWN_SUMMARY: 'The build’s own summary',
  OWN_SUMMARY_B2C: 'As the build stored it (the mail’s WH table), beside the same rows worked out here from Sheet35(2).',
  OWN_SUMMARY_B2B: 'As the build stored it (the mail’s channel table), beside the same rows worked out here from Sheet35(2).',
  OWN_UNSYNCED: 'Unsynced (quarantined) WH table, never in the total',
  OWN_STAGES: 'Summary_Dashboard: shipments by Final Status (before the combo split)',
  FROM_SHEET: 'Sheet35(2) here',
  DIFF: 'Difference',
  // SKUs
  TOP_SKUS: (k: number) => `Top ${k} SKUs`,
  TOP_SKUS_NOTE: 'Click a bar or a row to see the SKU by channel and location.',
  ALL_SKUS: 'All SKUs',
  // locations
  TOP_LOCATIONS: (k: number) => `Top ${k} locations`,
  TOP_LOCATIONS_NOTE: 'Stacked by stock type; click to filter by the location.',
  ALL_LOCATIONS: 'All locations',
  // checks
  CHECKS_SUB: 'Rows the report could not place cleanly. Units here are either left out or counted without a price.',
  CHECK_ROWS: (v: string) => `${v} rows`,
  CHECK_NONE: 'No rows',
  CHECK_NOT_SAVED: 'Counts only: B2B builds don’t save this sheet yet.',
  CHECK_UNKNOWN: 'not counted by this build',
  OPEN: 'Open',
  // columns
  COL_SKU: 'SKU', COL_NAME: 'Name', COL_BRAND: 'Brand', COL_LOCATIONS: 'Locations', COL_LOCATION: 'Location', COL_SKUS: 'SKUs',
  COL_SOH: 'On hand', COL_IT: 'In transit', COL_UNALLOC: 'Unallocated', COL_TOTAL: 'Total units', COL_GMV: 'GMV', COL_COGS: 'COGS',
  COL_OUT: 'Not counted (units)', COL_MASTER: 'In master', COL_GROUPS: 'In',
  NO_MASTER: 'No',
  NOTHING: 'Nothing matches the filters.',
  COUNTED: 'Counted',
  HOW_THIS_TAB: 'How this tab counts',
  NOT_COUNTED: 'not counted',
  TOTAL: 'Total',
} as const

/** How it works: the build's steps (from the Stock Report Explorer), then how this tab counts, then what can improve. */
export const SR_HOW = {
  ONE_LINE: 'Total units = Stock on hand + In transit (+ B2B Unallocated), worked out per SKU, location and channel after combos are split into their single items.',
  THIS_TAB: [
    'Totals follow the daily mail. B2C: a Sheet35(2) row counts when Consider? = Yes and it has a WH-table row; the headline is the build’s stored WH table. B2B: a row counts when Consider? = Yes and its channel type is a quick-commerce channel; the headline is the stored channel table.',
    'Unsynced (quarantined) stock, rows with no WH row / not a quick-commerce channel, and Consider? = No rows are never added. Turn their chips on to see them: they appear as their own grey parts and columns.',
    'B2C and B2B are never summed together.',
    'In transit here = Working + Working Hold + RTS + Dispatched + Manual Check, the same for B2C and B2B. B2B Unallocated (Uniware) is its own part: in Total units, not in transit. The B2B mail’s own "Total in-transit" is Working + RTS + Dispatched.',
    'GMV = units × MRP and COGS = units × COGS (with tax). A SKU with no MRP counts in units but adds nothing to GMV or COGS.',
  ],
  STEPS: [
    { title: 'Read the inputs', items: [
      'Stock on hand. B2B: each channel’s own stock file (Zepto, Blinkit, Instamart, Nykaa; Purplle and BigBasket have none). B2C: Uniware Inventory Snapshot and Shelfwise Inventory, plus the marketplaces’ SOH (Amazon, Flipkart, Myntra).',
      'Shipments. PEPIMS Shipment_Status (one row per PO) and PO_Format (its SKU lines).',
      'Sale orders. Uniware Export-B2B: per line Total, Allocated, In Process, Complete, Unallocated, Unfulfillable, Cancelled.',
      'GRNs. What each channel has received, per PO (portal robots, GRN mails, uploads).',
      'Masters. Code mapping, Final SKU Mapping, Split1 and Split2 (combos), Sheet35(2) (MRP, COGS, Consider), Location Master.',
    ] },
    { title: 'Give every PO a Final Status', items: [
      'GRN units are looked up by PO number. % GRN Pending = (Updated Qty − GRN Units) ÷ Updated Qty. The first rule that fits wins:',
      'RTO → Don’t Consider · "Inward" → GRN Done · delivered over 10 days ago with no GRN → GRN-Done(Delivered) · cancelled → Don’t Consider.',
      'GRN found and ≤ 50% pending → GRN Done · GRN found and more pending → Partial GRN Done · inward PO number → PO Created.',
      'Warehouse status RTS / Packed / Label Pending → RTS · Dispatched → Intransit · pick list PKV / DW → Working · pick list Hold / Order → Working Hold · anything else → Manual Check.',
      'Only Working, Working Hold, RTS, Intransit (Dispatched) and Manual Check count as in transit. A PO with any GRN drops out completely.',
    ] },
    { title: 'Work out the units of each counted PO', items: [
      'If the PO is in Export-B2B: units = Complete if the order is COMPLETE, else Allocated + In Process + Complete. If not, PEPIMS’s Updated Quantity is used and the line is listed in PO_Not_Found_in_Export_B2B.',
    ] },
    { title: 'Add Unallocated (B2B)', items: [
      'On Working, Working Hold and Manual Check lines: Unallocated = Unallocated + Unfulfillable, never more than Total − Cancelled − in-transit units; 0 on RTS and Dispatched lines and on COMPLETE or CANCELLED orders. It counts POs Uniware has not allocated yet.',
    ] },
    { title: 'Turn codes into final SKUs and split combos', items: [
      'Channel codes become our SKU (Channel SKU Mapping, in-transit map, channel master, PEPIMS lines, EAN). Final SKU Mapping swaps old codes for current ones. Split1 and Split2 break combos into their items; units are multiplied by the split quantity. Sheet35(2) adds MRP, COGS and Consider.',
    ] },
    { title: 'Sum up', items: [
      'Units per WH row / channel and stock type; GMV and COGS from the price master. These sums are the mail’s tables.',
    ] },
  ],
  IMPROVE_TITLE: 'Where the logic can improve',
  IMPROVE_SUB: 'Ordered by how much they move the numbers. Each says what happens today and what would be better.',
  IMPROVE: [
    { level: 'High', title: 'Keep a copy of every input every day', text: 'Today a past day can only be rebuilt from what a build happened to save. A small daily job that saves PEPIMS, Export-B2B and the Inventory Snapshot each evening, even with no build, makes every past day exact.' },
    { level: 'High', title: 'Stop old files from passing as today’s', text: 'An old SOH file can be used build after build. A limit per file (SOH older than 2 days, GRN history older than 3) that marks the channel’s number as stale on the Summary, not just in a list, would show it at once.' },
    { level: 'High', title: 'Partial GRNs: split the gap, don’t drop the PO', text: 'A PO with any GRN leaves in-transit completely, though many Partial GRN Done POs still have most units not GRN’d. Counting Updated Qty − GRN Units as "GRN pending" for a set number of days, then as short, would show both.' },
    { level: 'High', title: 'Check GRN coverage per channel', text: 'When a channel’s GRN file stops early, its received POs still count as in transit until the 10-day delivered rule removes them. A "newest GRN date" per channel on the Summary would show the gap.' },
    { level: 'Medium', title: 'Use dates before status words', text: 'Status comes from words in free text ("pack", "order", "hold"). The Working, RTS and Dispatch dates are filled on almost every PO; using them first, and the words only when dates are blank, makes the status steadier.' },
    { level: 'Medium', title: 'Read Working and Unallocated together', text: 'Uniware allocates in bursts, so the split between Working and Unallocated swings while their sum stays steady. A "committed" total beside the split is the steadier number to plan on.' },
    { level: 'Medium', title: 'Line up stock and GRN timing', text: 'An SOH file pulled in the morning plus GRNs up to the build time can drop units received in between. Cutting GRNs at the SOH file’s own time closes that gap.' },
    { level: 'Medium', title: 'Make the 10-day delivered rule per channel', text: 'Channels GRN at different speeds; using each channel’s usual delivery-to-GRN time would remove fewer real in-transit POs and catch the slow ones.' },
    { level: 'Low', title: 'Fill the price master', text: 'SKUs with no MRP or COGS in Sheet35(2) count in units but not in GMV. A list of them on the Summary would get them added.' },
    { level: 'Low', title: 'Print the build time', text: 'A build at noon and one at 6 pm on the same day differ by the day’s dispatches. The Summary title should say the time, not just the date.' },
  ] as { level: 'High' | 'Medium' | 'Low'; title: string; text: string }[],
} as const
