import { useState } from 'react'
import { PillToggle } from '../../../../components/ui'
import type { DashDayB2b, DashDayB2c, DashTrendB2b, DashTrendB2c } from '../../../../api/intransit'
import type { DashMetric } from '../../../../constants/intransit'
import { PA_COLOR, PA_IT_COLOR, PA_TABLE_VIEWS, PA_TEXT, type PaTableView } from '../../../../constants/planningAnalytics'
import { bySku, cubeBy, rowsWhere, splitOf, type Split, type Totals } from '../../../../lib/planningAnalytics'
import type { DashKind, DashRollup } from '../../../../lib/sheet35'
import { change, type Col } from '../../../analytics/format'
import { Change, Table } from '../../../analytics/shared'
import { Dot } from './parts'
import { catColors } from './Rings'

/*
 * The main table (2026-12-16, Operations Analytics' Table: search, sort, totals, Excel). Views: the mail rows (B2C WH
 * row / B2B channel, from the stored tables, with the change vs the compared build), brand, entity, channel and SKU
 * (from the counted Sheet35(2) rows). The totals row is always the headline (= the mail). Click a row to open it.
 * On hand / in transit (/ B2B unallocated) in units, "in transit" as the page counts it (PA_STAGES): B2B mail rows from
 * the stored channel table, the rest from the counted Sheet35(2) rows (B2C mail rows need the sheet).
 */

interface Row extends Totals { key: string; name: string; brand: string; places: number | null; before: number | null; split: Split | null }
const pctOf = (v: number, whole: number) => (whole ? (v / whole) * 100 : 0)

export default function BreakdownTable({ kind, b2c, b2b, roll, metric, point, totals, day, onOpen, onSku }: {
  kind: DashKind; b2c: DashDayB2c; b2b: DashDayB2b; roll: DashRollup | undefined; metric: DashMetric
  point: DashTrendB2c | DashTrendB2b | null; totals: Totals; day: string
  onOpen: (dim: Exclude<PaTableView, 'sku'>, key: string) => void; onSku: (sku: string) => void
}) {
  const [view, setView] = useState<PaTableView>('group')
  const options = PA_TABLE_VIEWS[kind].filter((o) => o.key === 'group' || (roll && (o.key === 'brand' ? roll.hasBrand : o.key === 'entity' ? roll.hasEntity : true)))
  const v = options.some((o) => o.key === view) ? view : 'group'
  const isSku = v === 'sku'

  const beforeOf = (key: string): number | null => {
    if (!point) return null
    const list = 'byWh' in point ? point.byWh.map((r) => ({ key: r.wh, t: r })) : point.byChannel.map((r) => ({ key: r.channel, t: r }))
    return list.find((x) => x.key === key)?.t[metric] ?? 0
  }
  const blank = { name: '', brand: '', places: null, before: null }
  const splits = !roll ? null : isSku ? splitOf(rowsWhere(roll), (r) => r.sku, 'units') : splitOf(roll.cube, (c) => c[v === 'group' ? 'group' : v], 'units')
  const splitFor = (key: string) => (splits ? splits.get(key) ?? { soh: 0, intransit: 0, unallocated: 0 } : null)
  const rows: Row[] = v === 'group'
    ? kind === 'b2c'
      ? (b2c.whSummary ?? []).map((r) => ({ ...blank, key: r.wh, units: r.units, gmv: r.gmv, cogs: r.cogs, before: beforeOf(r.wh), split: splitFor(r.wh) }))
      : (b2b.channels ?? []).map((r) => ({
        ...blank, key: r.channel, units: r.units, gmv: r.gmv, cogs: r.cogs, before: beforeOf(r.channel),
        split: { soh: r.sohUnits, intransit: r.intransitUnits, unallocated: Math.max(0, r.units - r.sohUnits - r.intransitUnits) },
      }))
    : !roll ? []
      : isSku ? bySku(rowsWhere(roll)).map((s) => ({ key: s.sku, name: s.name, brand: s.brand, places: s.places, units: s.units, gmv: s.gmv, cogs: s.cogs, before: null, split: splitFor(s.sku) }))
        : cubeBy(roll, v, metric).map((c) => ({ ...blank, ...c, split: splitFor(c.key) }))
  const label = options.find((o) => o.key === v)?.label.replace(/^By /, '') ?? ''
  const name = label.charAt(0).toUpperCase() + label.slice(1)

  const measures: Col<Row>[] = [
    { label: 'Units', get: (r) => r.units, kind: 'num' },
    { label: 'GMV', get: (r) => r.gmv, kind: 'money' },
    { label: 'COGS', get: (r) => r.cogs, kind: 'money' },
    { label: 'Share', get: (r) => pctOf(r[metric], totals[metric]), kind: 'num', render: (r) => `${pctOf(r[metric], totals[metric]).toFixed(1)}%` },
  ]
  const parts: [keyof Split, string][] = [['soh', PA_TEXT.COL_SOH], ['intransit', PA_TEXT.COL_IT], ...(kind === 'b2b' ? [['unallocated', PA_TEXT.COL_UNALLOC] as [keyof Split, string]] : [])]
  const partColor: Record<keyof Split, string> = { soh: PA_COLOR.soh, intransit: PA_IT_COLOR, unallocated: PA_COLOR.unalloc }
  const splitCols: Col<Row>[] = parts.map(([k, label]) => ({ label, kind: 'num' as const, dot: partColor[k], get: (r: Row) => (r.split ? Math.round(r.split[k]) : null) }))
  // the mail rows / brands carry the colour they have in the Share / Brands ring
  const ringColor = v === 'group' || v === 'brand' ? catColors(rows.map((r) => ({ key: r.key, value: r[metric] }))) : null
  const splitFoot = parts.map(([k]) => (rows.some((r) => r.split) ? Math.round(rows.reduce((t, r) => t + (r.split?.[k] ?? 0), 0)) : null))
  const cols: Col<Row>[] = isSku
    ? [
      { label: 'SKU', get: (r) => r.key, kind: 'mono' },
      { label: 'Name', get: (r) => r.name },
      { label: 'Brand', get: (r) => r.brand },
      { label: 'Locations', get: (r) => r.places, kind: 'num' },
      ...measures,
      ...splitCols,
    ]
    : [
      { label: name, get: (r) => r.key, render: (r) => { const c = ringColor?.get(r.key); return c ? <span className="inline-flex items-center gap-1.5"><Dot color={c} />{r.key}</span> : r.key } },
      ...measures,
      ...splitCols,
      ...(v === 'group' && point ? [{
        label: 'Change', kind: 'num' as const,
        get: (r: Row) => (r.before === null || (!r.before && !r[metric]) ? null : change(r[metric], r.before) ?? Number.POSITIVE_INFINITY),
        render: (r: Row) => (r.before === null || (!r.before && !r[metric]) ? '' : <Change p={change(r[metric], r.before)} />),
      }] : []),
    ]
  const foot = isSku
    ? ['Total', null, null, null, totals.units, totals.gmv, totals.cogs, null, ...splitFoot]
    : ['Total', totals.units, totals.gmv, totals.cogs, null, ...splitFoot, null]

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <PillToggle value={v} onChange={setView} options={options} />
        <span className="text-[11.5px] text-ink-400">{roll ? PA_TEXT.TABLE_HINT : PA_TEXT.TABLE_GROUP_ONLY}</span>
      </div>
      <Table key={`${kind}${v}`} cols={cols} rows={rows} rowKey={(r) => r.key}
        onRowClick={(r) => (isSku ? onSku(r.key) : v !== 'group' || roll ? onOpen(v, r.key) : undefined)}
        searchOf={(r) => `${r.key} ${r.name} ${r.brand}`} totals={foot}
        fileName={`In-transit ${kind.toUpperCase()} by ${label} ${day}`} empty={PA_TEXT.NONE_ROWS} />
    </div>
  )
}
