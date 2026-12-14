import { useState } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { PillToggle, Td, Th } from '../../../../components/ui'
import { qcFlowUnits, type QcChannelRow, type WhSummaryRow } from '../../../../api/intransit'
import {
  DASH_ALL_STOCK, DASH_COLORS, DASH_METRICS, DASH_QC_CHANNELS, DASH_SPLITS, DASH_STOCK, DASH_TEXT, DASH_WH_ROWS, QC_FLOW,
  type DashMetric, type DashScope, type DashSplitBy,
} from '../../../../constants/intransit'
import type { DashKind, DashRollup } from '../../../../lib/sheet35'
import { fmtMetric, pct, total } from './format'
import { Block, Note, SheetNote } from './parts'
import type { Dashboard } from './useDashboard'

/*
 * Splits (2026-12-13, plan v2): the picked day's figures by a dimension, stacked by stock type, as a bar chart and a table.
 *   B2C  WH row x stock type, Entity, Channel Name, Brand: from the Daily Snapshot's Sheet35(2) (counted rows only, so
 *        the total = the WH table); while it is read, the stored WH table by row.
 *   B2B  by channel from the build's channel table (stock types in units only); Entity / Brand and GMV / COGS by stock
 *        type when the build saved its Sheet35(2).
 */

interface SplitRow { key: string; byStock: Record<string, number>; total: number }
const BLANK = '(blank)'
const ALL = 'All'

function fromCube(roll: DashRollup, by: DashSplitBy, metric: DashMetric, stockSel: string): { rows: SplitRow[]; stocks: string[] } {
  const map = new Map<string, SplitRow>()
  const stocks = new Set<string>()
  for (const c of roll.cube) {
    if (stockSel !== DASH_ALL_STOCK && c.stock !== stockSel) continue
    const key = c[by] || BLANK
    stocks.add(c.stock)
    let r = map.get(key)
    if (!r) { r = { key, byStock: {}, total: 0 }; map.set(key, r) }
    r.byStock[c.stock] = (r.byStock[c.stock] ?? 0) + c[metric]
    r.total += c[metric]
  }
  return { rows: [...map.values()], stocks: [...stocks] }
}

/** B2B without its Sheet35(2): the channel table (units per stock type; GMV / COGS per channel only). */
function fromChannels(channels: QcChannelRow[], metric: DashMetric, stockSel: string): { rows: SplitRow[]; stocks: string[] } {
  const flow = channels.some((r) => r.statusUnits && Object.keys(r.statusUnits).length)
  const rows = channels.map((r) => {
    let byStock: Record<string, number>
    if (metric !== 'units') byStock = { [ALL]: r[metric] }
    else if (flow) byStock = { [DASH_STOCK.SOH]: r.sohUnits, ...qcFlowUnits(r) }
    else byStock = { [DASH_STOCK.SOH]: r.sohUnits, [DASH_TEXT.INTRANSIT]: r.intransitUnits }
    if (stockSel !== DASH_ALL_STOCK) byStock = { [stockSel]: byStock[stockSel] ?? 0 }
    return { key: r.channel, byStock, total: total(Object.values(byStock), (v) => v) }
  })
  const stocks = metric !== 'units' ? [ALL] : stockSel !== DASH_ALL_STOCK ? [stockSel] : flow ? [DASH_STOCK.SOH, ...QC_FLOW] : [DASH_STOCK.SOH, DASH_TEXT.INTRANSIT]
  return { rows, stocks }
}

/** B2C while Sheet35(2) is read: the stored WH table. */
const fromWh = (wh: WhSummaryRow[], metric: DashMetric): { rows: SplitRow[]; stocks: string[] } => ({
  rows: wh.map((r) => ({ key: r.wh, byStock: { [ALL]: r[metric] }, total: r[metric] })),
  stocks: [ALL],
})

const STOCK_ORDER: string[] = [DASH_STOCK.SOH, DASH_STOCK.INTRANSIT, ...QC_FLOW]
const byOrder = (order: readonly string[]) => (a: string, b: string) => {
  const ia = order.indexOf(a)
  const ib = order.indexOf(b)
  return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b)
}

function SplitSection({ kind, roll, rollQ, sheetAvailable, unavailable, channels, wh, metric }: {
  kind: DashKind; roll: DashRollup | undefined; rollQ: UseQueryResult<DashRollup>; sheetAvailable: boolean; unavailable: string
  channels: QcChannelRow[]; wh: WhSummaryRow[]; metric: DashMetric
}) {
  const [by, setBy] = useState<DashSplitBy>('group')
  const [stockSel, setStockSel] = useState<string>(DASH_ALL_STOCK)
  const options = DASH_SPLITS[kind].filter((o) => o.key === 'group' || (roll && (o.key === 'entity' ? roll.hasEntity : o.key === 'brand' ? roll.hasBrand : true)))
  const useBy = options.some((o) => o.key === by) ? by : 'group'
  const allStocks = roll
    ? [...new Set(roll.cube.map((c) => c.stock))].sort(byOrder(STOCK_ORDER))
    : kind === 'b2b' && metric === 'units' ? fromChannels(channels, 'units', DASH_ALL_STOCK).stocks : []
  const sel = allStocks.includes(stockSel) ? stockSel : DASH_ALL_STOCK
  const data = roll ? fromCube(roll, useBy, metric, sel) : kind === 'b2b' ? fromChannels(channels, metric, sel) : fromWh(wh, metric)
  const order = useBy === 'group' ? (kind === 'b2c' ? DASH_WH_ROWS : DASH_QC_CHANNELS) : null
  const rows = [...data.rows].sort(order ? (a, b) => byOrder(order)(a.key, b.key) : (a, b) => b.total - a.total)
  const stocks = [...data.stocks].sort(byOrder(STOCK_ORDER))
  const sum = total(rows, (r) => r.total)
  const chart = rows.map((r) => ({ name: r.key, ...r.byStock }))
  const tick = { fontSize: 11.5, fill: 'var(--color-ink-600)' }
  return (
    <Block title={kind === 'b2c' ? 'B2C' : 'B2B (quick-commerce)'}
      right={
        <div className="flex flex-wrap items-center gap-2">
          <PillToggle value={useBy} onChange={setBy} options={options} />
          {allStocks.length > 1 && (
            <select value={sel} onChange={(e) => setStockSel(e.target.value)} className="rounded-md border border-line bg-surface px-2 py-1.5 text-[12.5px]">
              <option value={DASH_ALL_STOCK}>All stock types</option>
              {allStocks.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          )}
        </div>
      }>
      {kind === 'b2c' ? <SheetNote roll={rollQ} available={sheetAvailable} unavailable={unavailable} />
        : !sheetAvailable ? <Note>{DASH_TEXT.B2B_TOTALS_ONLY}</Note> : <SheetNote roll={rollQ} available unavailable={unavailable} />}
      {rows.length === 0 ? <Note>{DASH_TEXT.TREND_EMPTY}</Note> : (
        <>
          <div style={{ height: Math.max(180, rows.length * 30 + 60) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid stroke="var(--color-alt)" horizontal={false} />
                <XAxis type="number" tick={tick} tickFormatter={(v: number) => fmtMetric(metric, v, true)} />
                <YAxis type="category" dataKey="name" width={170} tick={tick} interval={0} />
                <Tooltip formatter={(v) => fmtMetric(metric, Number(v))} />
                {stocks.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
                {stocks.map((s, i) => <Bar key={s} dataKey={s} stackId="s" fill={DASH_COLORS[i % DASH_COLORS.length]} name={s} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr><Th>{options.find((o) => o.key === useBy)?.label ?? ''}</Th>{stocks.length > 1 && stocks.map((s) => <Th key={s} right>{s}</Th>)}<Th right>Total</Th><Th right>Share</Th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="border-t border-line">
                    <Td className="font-medium">{r.key}</Td>
                    {stocks.length > 1 && stocks.map((s) => <Td key={s} right mono>{fmtMetric(metric, r.byStock[s] ?? 0)}</Td>)}
                    <Td right mono className="font-semibold">{fmtMetric(metric, r.total)}</Td>
                    <Td right mono>{pct(r.total, sum)}</Td>
                  </tr>
                ))}
                <tr className="border-t-2 border-line font-semibold">
                  <Td>Total</Td>
                  {stocks.length > 1 && stocks.map((s) => <Td key={s} right mono>{fmtMetric(metric, total(rows, (r) => r.byStock[s] ?? 0))}</Td>)}
                  <Td right mono>{fmtMetric(metric, sum)}</Td><Td right mono>{sum ? '100%' : ''}</Td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </Block>
  )
}

export default function SplitPanel({ scope, dash }: { scope: DashScope; dash: Dashboard }) {
  const [metric, setMetric] = useState<DashMetric>('units')
  const day = dash.day.data
  if (!day) return null
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <PillToggle value={metric} onChange={setMetric} options={DASH_METRICS.map((m) => ({ key: m.key, label: m.label }))} />
        {!dash.brands.isPending && dash.brands.isError && <span className="text-[12px] text-ink-400">{DASH_TEXT.NO_BRANDS}</span>}
      </div>
      {scope !== 'b2b' && (day.b2c.shown
        ? <SplitSection kind="b2c" roll={dash.b2cRoll.data} rollQ={dash.b2cRoll} sheetAvailable={!!dash.b2cSheet || dash.snap.isPending} unavailable={DASH_TEXT.NO_SHEET}
          channels={[]} wh={day.b2c.whSummary ?? []} metric={metric} />
        : <Note>{DASH_TEXT.NONE('B2C')}</Note>)}
      {scope !== 'b2c' && (day.b2b.shown
        ? <SplitSection kind="b2b" roll={dash.b2bRoll.data} rollQ={dash.b2bRoll} sheetAvailable={!!dash.b2bSheet} unavailable={DASH_TEXT.B2B_TOTALS_ONLY}
          channels={day.b2b.channels ?? []} wh={[]} metric={metric} />
        : <Note>{DASH_TEXT.NONE('B2B')}</Note>)}
    </div>
  )
}
