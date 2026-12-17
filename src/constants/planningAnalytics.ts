/*
 * Planning Analytics (Demand Planning > Analytics, 2026-12-16, plan planning-analytics-plan-v2 P1): the in-transit
 * figures of a day (B2C and B2B builds) in the look of Operations Analytics: Overview and Insights. Data from
 * GET /intransit/dashboard/* and the day's Sheet35(2) worked out in the browser; shown only to people who also see
 * In-transit Stock (user decision A).
 * Totals follow the daily mail (user decision B): B2C = the stored WH table, B2B = the stored channel table; what is not
 * counted (unsynced, no WH row / not a QC channel, Consider? = No, no price) is shown on its own and never added.
 * B2C and B2B are never summed together.
 */

export const PA_SHOW = { OVERVIEW: 'overview', INSIGHTS: 'insights', STOCK: 'stock' } as const
export type PaShow = (typeof PA_SHOW)[keyof typeof PA_SHOW]
export const PA_SHOWS: { key: PaShow; label: string }[] = [
  { key: PA_SHOW.OVERVIEW, label: 'Overview' },
  { key: PA_SHOW.INSIGHTS, label: 'Insights' },
  { key: PA_SHOW.STOCK, label: 'Stock report' },
]

/** What the day is compared with: the build before it (default), or the build 7 / 30 days before. */
export const PA_COMPARE = { PREV: 'prev', D7: '7d', D30: '30d' } as const
export type PaCompare = (typeof PA_COMPARE)[keyof typeof PA_COMPARE]
export const PA_COMPARES: { key: PaCompare; label: string }[] = [
  { key: PA_COMPARE.PREV, label: 'Previous build' },
  { key: PA_COMPARE.D7, label: '7 days before' },
  { key: PA_COMPARE.D30, label: '30 days before' },
]
export const PA_COMPARE_DAYS: Record<typeof PA_COMPARE.D7 | typeof PA_COMPARE.D30, number> = { [PA_COMPARE.D7]: 7, [PA_COMPARE.D30]: 30 }

/** The main table's views. group = the mail's rows (B2C: WH row, B2B: channel). */
export type PaTableView = 'group' | 'brand' | 'entity' | 'channel' | 'sku'
export const PA_TABLE_VIEWS: Record<'b2c' | 'b2b', { key: PaTableView; label: string }[]> = {
  b2c: [
    { key: 'group', label: 'By WH row' }, { key: 'brand', label: 'By brand' }, { key: 'entity', label: 'By entity' },
    { key: 'channel', label: 'By channel' }, { key: 'sku', label: 'By SKU' },
  ],
  b2b: [{ key: 'group', label: 'By channel' }, { key: 'brand', label: 'By brand' }, { key: 'entity', label: 'By entity' }, { key: 'sku', label: 'By SKU' }],
}

/** Ring slices before "Other". */
export const PA_SHARE_TOP = 5
/** The day's figures are fresh for a minute; the trend for 5 minutes. */
export const PA_DAY_STALE_MS = 60_000
export const PA_TREND_STALE_MS = 5 * 60_000
/** The trend is always read for 90 days (one cache entry); the chart cuts its span here. */
export const PA_TREND_FETCH_DAYS = 90
export const PA_SPANS = [14, 30, 60, 90] as const
export const PA_SPAN_DEFAULT = 30
/** Days in an Insights spark line; rows in an Insights list. */
export const PA_SPARK_DAYS = 14
export const PA_INSIGHT_TOP = 8
/** B2B flow: units committed to a PO but not yet dispatched. */
export const PA_COMMITTED = ['Working', 'Working Hold', 'RTS'] as const
export const PA_DISPATCHED = 'Dispatched'

/**
 * "In transit" on this page (user decision 2026-12-16, "same stages both"): a PO's stock that has left the stock on hand
 * and is not received yet, the same five stages for B2C and B2B. Why these: B2C's Sheet35(2) has one Stock Type
 * Intransit for exactly these five Final Statuses (POST_FG INTRANSIT_STOCK_STATUSES), with no split per SKU; B2B's
 * channel table keeps each stage (and its intransitUnits = these five). B2B Unallocated (Uniware) is its own part
 * (counted in Total units, not in transit); B2C PO Created is not stock (only in the mail's shipment TOTAL INTRANSIT).
 * The mails keep their own figures: B2B "Total in-transit" = Working + RTS + Dispatched (QC_TOTAL_INTRANSIT).
 */
export const PA_STAGES = ['Working', 'Working Hold', 'RTS', 'Dispatched', 'Manual Check'] as const
export type PaStage = (typeof PA_STAGES)[number]
/** A stage's Final Status in the B2C Summary_Dashboard (Dispatched is Intransit there). */
export const PA_B2C_STATUS: Record<PaStage, string> = { Working: 'Working', 'Working Hold': 'Working Hold', RTS: 'RTS', Dispatched: 'Intransit', 'Manual Check': 'Manual Check' }
export const PA_UNALLOCATED = 'Unallocated (Uniware)'
export const PA_PO_CREATED = 'PO Created'

/**
 * The page's colours (user 2026-12-17, "more colourful"): CSS variables from index.css (--pa-*, light + dark values),
 * so a component never holds a hex. One fixed colour per stock stage and per report, used on every view (KPIs, rings,
 * bars, trend, tables, chips); "rise" / "fall" are a neutral pair (a total going up is neither good nor bad).
 */
export const PA_COLOR = {
  soh: 'var(--pa-soh)', working: 'var(--pa-working)', hold: 'var(--pa-hold)', rts: 'var(--pa-rts)', dispatched: 'var(--pa-dispatched)',
  manual: 'var(--pa-manual)', unalloc: 'var(--pa-unalloc)', unsynced: 'var(--pa-unsynced)', out: 'var(--pa-out)',
  b2c: 'var(--pa-b2c)', b2b: 'var(--pa-b2b)', both: 'var(--color-primary)', rise: 'var(--pa-rise)', fall: 'var(--pa-fall)',
  ok: 'var(--color-ok)', warn: 'var(--color-warn)', crit: 'var(--color-crit)',
} as const
export const PA_KIND_COLOR: Record<'b2c' | 'b2b', string> = { b2c: PA_COLOR.b2c, b2b: PA_COLOR.b2b }
/** "In transit" as a whole takes the Dispatched colour (B2C's Sheet35(2) has one Intransit stock type for the five stages). */
export const PA_IT_COLOR = PA_COLOR.dispatched
const STAGE_COLOR: Record<string, string> = {
  SOH: PA_COLOR.soh, 'Stock on hand': PA_COLOR.soh, 'On hand': PA_COLOR.soh,
  Working: PA_COLOR.working, 'Working Hold': PA_COLOR.hold, RTS: PA_COLOR.rts,
  Dispatched: PA_COLOR.dispatched, Intransit: PA_COLOR.dispatched, 'In transit': PA_COLOR.dispatched,
  'Manual Check': PA_COLOR.manual, [PA_UNALLOCATED]: PA_COLOR.unalloc, Unallocated: PA_COLOR.unalloc,
  Unsynced: PA_COLOR.unsynced, 'Unsynced (quarantined)': PA_COLOR.unsynced,
}
/** A stock stage's / stock type's colour (by its name or its label); anything else = not counted grey. */
export const paStageColor = (stage: string): string => STAGE_COLOR[stage] ?? PA_COLOR.out
/** Categorical colours for channels, brands and WH rows (rings, bars, table dots), in ring order. */
const PA_CAT = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `var(--pa-cat-${i})`)
export const paCat = (i: number) => PA_CAT[i % PA_CAT.length]
/** Insights sections: the colour of each section's icon chip and its cards' top edge. */
export const PA_SECTION_COLOR = {
  moved: 'var(--pa-cat-1)', balance: PA_COLOR.dispatched, leftOut: PA_COLOR.working, health: PA_COLOR.rts, flow: PA_COLOR.b2b,
} as const
/** The "left out" tiles: unsynced red (clearly bad), rows with no WH row / not a QC channel warm, Consider? = No grey, no price amber. */
export const PA_TILE_COLOR: Record<string, string> = {
  unsynced: PA_COLOR.unsynced, 'not-in-wh': PA_COLOR.working, 'not-in-qc': PA_COLOR.working, 'not-considered': PA_COLOR.out, unpriced: PA_COLOR.manual,
}

/** Insights: top N SKUs and the top share of SKUs for concentration; odd lines: N x the SKU's median line, with at least M lines. */
export const PA_TOP_SKUS = 10
export const PA_TOP_SKU_SHARE = 0.2
export const PA_ODD_TIMES = 10
export const PA_ODD_MIN_LINES = 3

export const PA_TEXT = {
  TITLE: 'Analytics',
  SUB_OVERVIEW: 'Stock on hand and in transit for the day you pick, the same totals as the daily mail',
  SUB_INSIGHTS: 'What changed, what is left out of the totals and what needs fixing, in plain words',
  NEED_INTRANSIT: 'These figures come from In-transit Stock. Ask an admin for In-transit Stock (view) access to see them.',
  DAY: 'Day',
  REPORT: 'Report',
  COMPARE: 'Compare with',
  MEASURE: 'Measure',
  UPDATING: 'Updating…',
  BUILDS: (b2c: string | null, b2b: string | null) => [b2c && `B2C report #${b2c}`, b2b && `B2B report #${b2b}`].filter(Boolean).join(' · '),
  DOWNLOAD_B2C: 'B2C workbook',
  DOWNLOAD_B2B: 'B2B workbook',
  B2C_MAIL: 'B2C mail',
  B2C: 'B2C',
  B2B: 'B2B (quick-commerce)',
  FOCUS: 'Show below',
  TOTAL: 'Total units',
  GMV: 'GMV',
  COGS: 'COGS',
  SOH: 'Stock on hand',
  IN_TRANSIT: 'In transit',
  UNALLOCATED: 'Unallocated (Uniware)',
  IT_MEANS: 'What "in transit" means here: stock on a PO that has left our stock and is not received yet (Working, Working Hold, RTS, Dispatched, Manual Check), the same for B2C and B2B. Stock on hand and B2B Unallocated are not in it.',
  B2C_SPLIT_HINT: 'units, from Sheet35(2) (no compare: builds keep no split)',
  B2C_SPLIT_WAIT: 'needs Sheet35(2)',
  B2B_IT_HINT: (mail: string, vs: string) => `mail's Total in-transit (Working + RTS + Dispatched): ${mail} · ${vs}`,
  STAGES: 'In transit by stage',
  STAGES_B2C_NOTE: 'shipment units (Summary_Dashboard, before the combo split), so not equal to the SKU units of In transit',
  STAGES_B2B_NOTE: 'units, from the channel table',
  STAGES_PO_CREATED: (v: string) => `PO Created (${v} shipment units) is not stock yet: the mail's TOTAL INTRANSIT counts it, this page does not.`,
  STAGES_UNALLOCATED: (v: string) => `Unallocated (Uniware): ${v} units, in Total units, not in transit.`,
  STAGES_NONE_B2B: 'This build has no per-stage figures.',
  MAIL_TOTAL_IT: "Mail's Total in-transit",
  COL_SOH: 'On hand (units)',
  COL_IT: 'In transit (units)',
  COL_UNALLOC: 'Unallocated (units)',
  VS: (day: string, label: string) => `vs ${day} (${label.toLowerCase()})`,
  NO_COMPARE: 'nothing to compare with',
  LEFT_OUT: 'Left out of the totals',
  LEFT_OUT_SUB: 'Shown on their own, never added to the totals above (as in the mail).',
  TILES: {
    unsynced: { label: 'Unsynced (quarantined)', hint: 'not in the total stock' },
    'not-in-wh': { label: 'No WH row', hint: 'channel type / location has no WH row' },
    'not-in-qc': { label: 'Not a quick-commerce channel', hint: 'Consider? = Yes, but not a B2B channel' },
    'not-considered': { label: 'Consider? = No', hint: 'marked to leave out' },
    unpriced: { label: 'No price', hint: 'counted in units, not in GMV / COGS' },
  } as Record<string, { label: string; hint: string }>,
  NEEDS_SHEET: 'needs Sheet35(2)',
  TREND: 'By day',
  TREND_NOTE: 'A gap = no final build that day. Click a day to open it.',
  SHOW_TABLE: 'Show table',
  HIDE_TABLE: 'Hide table',
  SHARE_B2C: 'Share by WH row',
  SHARE_B2B: 'Share by channel',
  CLICK_OPEN: 'click to open',
  WHERE_STOCK: 'Where the stock is',
  WHERE_STOCK_NOTE: 'by stock type · click to open',
  B2B_FLOW: 'Flow by channel',
  MANUAL_POS: (n: string) => `POs whose stage is not known (Manual Check): ${n}`,
  BRANDS: 'Brands',
  BRANDS_NOTE: 'click to open',
  B2B_HEADLINE: 'Total, GMV and COGS = the channel table of the B2B mail',
  TABLE_HINT: 'Click a row to see its SKUs, locations and stock types',
  TABLE_GROUP_ONLY: 'Only the mail rows until Sheet35(2) is read.',
  NONE_ROWS: 'Nothing for this day',
  SKUS: 'SKUs',
  LOCATIONS: 'Locations',
  STOCK_TYPES: 'Stock types',
  SKU_ALL_ROWS: 'Every Sheet35(2) row of this SKU; grey rows are not in the totals.',
  CHECKS: 'Checks',
  CHECKS_NOTE: 'Issue sheets, inputs that were not the day’s own copy, warnings',
  // Insights
  SEC_MOVED: 'How the stock moved',
  SEC_LEFT_OUT: 'What is left out',
  SEC_HEALTH: 'Data health',
  SEC_FLOW: 'B2B flow',
  I_CHANGE: (what: string) => `${what} total`,
  I_MOVERS: 'Biggest changes',
  I_UNSYNCED: 'Unsynced (quarantined) B2C stock',
  I_UNSYNCED_LINE: 'units are quarantined (left out of the totals)',
  I_NO_ROWS_CMP: 'The compared build has no rows to compare.',
  I_LEFT_LOADING: 'Reading Sheet35(2)…',
  I_LEFT_AT_LEAST: 'at least',
  I_UNPRICED_STORED: (v: string) => `The build's own count (headline "No price" tile): ${v} units.`,
  I_UNPRICED_SOURCE: 'SKUs and units from the day’s Sheet35(2)',
  I_FAILED: (n: number) => `${n} fetch${n === 1 ? '' : 'es'} failed`,
  I_NOT_OWN: (n: number) => `${n} ${n === 1 ? 'input was' : 'inputs were'} not the day’s own copy`,
  I_FLOW_COMMITTED: 'committed but not dispatched yet (Working, Working Hold, RTS)',
  I_FLOW_NO_STAGES: 'This build has no per-stage figures.',
  I_SHRANK: (n: number) => `${n} shrank`,
  // new insight cards
  SEC_BALANCE: 'On hand vs in transit',
  I_BALANCE: 'B2B: on hand vs in transit by channel',
  I_BALANCE_LINE: (ch: string, soh: string, it: string, p: string) => `${ch}: ${soh} on hand but ${it} in transit (${p} of its stock).`,
  I_BALANCE_HINT: 'A channel with little in transit may run short once its stock on hand sells.',
  I_CONC: 'How concentrated the stock is',
  I_CONC_LINE: (top: number, a: string, pct: number, b: string, what: string) => `Top ${top} SKUs = ${a} of ${what}; the top ${Math.round(pct * 100)}% of SKUs = ${b}.`,
  I_MOVES: 'Sharp moves in the chart span',
  I_MOVES_HINT: 'Per channel / WH row, first build vs last build of the span; units.',
  I_MOVES_NONE: 'No row moved in this span.',
  I_MOVES_ON_HAND: 'on hand',
  I_MOVES_TOTAL: 'total',
  I_STUCK: 'Stuck stages',
  I_STUCK_B2B: 'B2B Working Hold and Manual Check by channel',
  I_STUCK_B2C: 'B2C PO stages (shipment units)',
  I_STUCK_HINT: 'Working Hold and Manual Check do not move by themselves: check the POs.',
  I_PER_UNIT: 'GMV per unit and margin',
  I_PER_UNIT_HINT: 'Margin = 1 − COGS / GMV.',
  I_ODD: 'Odd SKU lines',
  I_ODD_NONE: 'No odd line.',
  I_ODD_WHY: { negative: 'negative units', 'cogs-over-mrp': 'COGS above MRP', 'far-above': 'far above the SKU’s usual line' } as Record<string, string>,
  I_ODD_HINT: 'Check these lines in Sheet35(2) and their master prices.',
  I_SHARE: 'Brand and entity share',
  I_SHARE_NONE: 'No brand or entity column in this Sheet35(2).',
  I_FRESH: 'B2B data age by channel',
  I_FRESH_HINT: 'Age = days between the report’s day and the copy used.',
  I_FRESH_NONE: 'This build did not record its inputs.',
  I_MISSING: 'Days with no build',
  I_MISSING_NONE: 'Every day of the span has a build.',
  I_MISSING_HINT: 'A day with no final build is a gap in the chart (nothing carried forward).',
  I_UNSYNCED_HINT: 'Ask the warehouse to sync this stock in Uniware so it counts again.',
  I_NO_MOVES: 'No change in the mail rows.',
  I_ALL_PRICED: 'Every counted SKU has a price.',
  I_ALL_IN_MASTER: 'Every counted SKU is in the Sheet35 master.',
  I_NO_BRANDS: 'Brands could not be read.',
  I_ALL_BRANDED: 'Every counted SKU has a brand.',
  I_NO_ISSUE_GROWTH: 'No issue sheet grew.',
  I_LEFT_OUT: 'Not in the totals',
  I_UNPRICED: 'SKUs with no price',
  I_UNPRICED_HINT: 'Add their MRP / COGS in the Sheet35 master so GMV and COGS are complete.',
  I_NOT_MASTER: 'SKUs not in the Sheet35 master',
  I_NOT_MASTER_HINT: 'Add them to the Sheet35 master.',
  I_UNKNOWN_BRAND: 'SKUs with an unknown brand',
  I_UNKNOWN_BRAND_HINT: 'Set their brand in the SKU master.',
  I_ISSUES: 'Issue sheets growing',
  I_ISSUES_HINT: 'Open the sheet under Checks on the Overview to see the rows.',
  I_INPUTS: 'Inputs not of the day',
  I_FLOW: 'Committed vs dispatched',
  I_FLOW_NO_COMPARE: 'No per-stage figures to compare with (builds before 11 Dec).',
  NEEDS_ROLL: 'Needs the day’s Sheet35(2), which is not read yet.',
  NOTHING: 'Nothing here.',
  ALL_OWN_COPY: 'Every input was the day’s own copy.',
} as const
