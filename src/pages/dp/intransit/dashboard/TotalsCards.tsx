import { KPI, Td, Th } from '../../../../components/ui'
import { qcFlowUnits, qcTotalIntransit, type DashDayB2b, type DashDayB2c, type DashTrend, type QcChannelRow } from '../../../../api/intransit'
import {
  B2C_PO_STAGES, B2C_PO_TOTAL, B2C_SUMMARY_COLS, DASH_STOCK, DASH_TEXT, QC_FLOW, QC_TEXT, type DashMetric, type DashScope,
} from '../../../../constants/intransit'
import { dashDiff } from '../../../../lib/sheet35'
import { shortDay } from '../shared'
import { fmtDelta, n, pct, rs, rsShort, total } from './format'
import { Block, Note, SheetNote } from './parts'
import type { Dashboard } from './useDashboard'

/*
 * Overview (2026-12-13, plan v2 B2):
 *   B2C  headline Total / GMV / COGS = the sum of the build's stored WH table rows (= the mail); Unsynced apart; the
 *        "Not in WH table" line and SOH vs in transit worked out from Sheet35(2) (with a check against the WH table);
 *        a separate "PO stage (shipment units)" strip from Summary_Dashboard.
 *   B2B  per channel and in total from the build's channel table, with the flow (qcFlowUnits, the BE flowUnits rule).
 * Deltas: against the previous final build in the trend.
 */

type Totals = Record<DashMetric, number>

/** The previous final build's totals before `day` in the trend, of a report. */
function previous(trend: DashTrend | undefined, kind: 'b2c' | 'b2b', day: string): { day: string; t: Totals } | null {
  const days = trend?.days ?? []
  for (let i = days.length - 1; i >= 0; i--) {
    const d = days[i]
    const r = d[kind]
    if (d.day < day && r) return { day: d.day, t: { units: r.units, gmv: r.gmv, cogs: r.cogs } }
  }
  return null
}

const delta = (m: DashMetric, now: number, prev: { day: string; t: Totals } | null) =>
  prev ? `${fmtDelta(m, now, prev.t[m])} ${DASH_TEXT.VS_PREV(shortDay(prev.day))}` : undefined

function B2cTotals({ b2c, dash }: { b2c: DashDayB2c; dash: Dashboard }) {
  const shown = b2c.shown
  if (!shown) return <Note>{DASH_TEXT.NONE('B2C')}</Note>
  const wh = b2c.whSummary ?? []
  const t: Totals = { units: total(wh, (r) => r.units), gmv: total(wh, (r) => r.gmv), cogs: total(wh, (r) => r.cogs) }
  const prev = previous(dash.trend.data, 'b2c', shown.day)
  const uns = b2c.whSummaryUnsynced
  const roll = dash.b2cRoll.data
  const diff = roll ? dashDiff(roll.groups, wh.map((r) => ({ group: r.wh, units: r.units }))) : 0
  const stock = roll ? roll.cube.reduce((a, c) => { a[c.stock] = (a[c.stock] ?? 0) + c.units; return a }, {} as Record<string, number>) : null
  const stockTotal = stock ? total(Object.values(stock), (v) => v) : 0
  const summary = b2c.summary ?? []
  const stage = (s: string) => summary.find((r) => String(r[B2C_SUMMARY_COLS.STATUS]) === s)
  return (
    <Block title="B2C" sub={`${DASH_TEXT.HEADLINE} · report #${shown.runId} of ${shortDay(shown.day)}`}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KPI label={DASH_TEXT.TOTAL} value={n(t.units)} tone="info" delta={delta('units', t.units, prev)} />
        <KPI label={DASH_TEXT.GMV} value={rsShort(t.gmv)} tone="info" delta={delta('gmv', t.gmv, prev)} hint={rs(t.gmv)} />
        <KPI label={DASH_TEXT.COGS} value={rsShort(t.cogs)} tone="info" delta={delta('cogs', t.cogs, prev)} hint={rs(t.cogs)} />
        {uns
          ? <KPI label={DASH_TEXT.UNSYNCED} value={n(total(uns, (r) => r.units))} tone="warn" hint={`${rsShort(total(uns, (r) => r.gmv))} · ${DASH_TEXT.UNSYNCED_HINT}`} />
          : <KPI label={DASH_TEXT.UNSYNCED} value="–" hint={DASH_TEXT.UNSYNCED_HINT} />}
      </div>
      <SheetNote roll={dash.b2cRoll} available={!!dash.b2cSheet || dash.snap.isPending} unavailable={DASH_TEXT.NO_SHEET} />
      {dash.sheetRunOther && <Note tone="info">{DASH_TEXT.SHEET_OTHER_RUN(dash.sheetRunOther, shown.runId)}</Note>}
      {roll && diff >= 1 && <Note tone="warn">{DASH_TEXT.DIFFERS(diff)}</Note>}
      {roll && roll.notCounted.units > 0 && <Note>{DASH_TEXT.NOT_IN_WH(roll.notCounted.units, rs(roll.notCounted.gmv))}</Note>}
      {stock && (
        <div>
          <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-500">{DASH_TEXT.SOH_VS_IT}</div>
          <div className="flex h-2.5 overflow-hidden rounded-full bg-alt" aria-hidden>
            <span className="bg-primary" style={{ width: pct(stock[DASH_STOCK.SOH] ?? 0, stockTotal) }} />
            <span className="bg-info" style={{ width: pct(stock[DASH_STOCK.INTRANSIT] ?? 0, stockTotal) }} />
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-ink-600">
            {Object.entries(stock).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
              <span key={k}><span className="font-medium text-ink-900">{k === DASH_STOCK.SOH ? DASH_TEXT.SOH : k === DASH_STOCK.INTRANSIT ? DASH_TEXT.INTRANSIT : k}</span> <span className="tnum">{n(v)}</span> ({pct(v, stockTotal)})</span>
            ))}
          </div>
        </div>
      )}
      {wh.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr><Th>{DASH_TEXT.WH_TABLE}</Th><Th right>Units</Th><Th right>GMV</Th><Th right>COGS</Th><Th right>COGS split</Th></tr></thead>
            <tbody>
              {wh.map((r) => (
                <tr key={r.wh} className="border-t border-line">
                  <Td className="font-medium">{r.wh}</Td><Td right mono>{n(r.units)}</Td><Td right mono>{rs(r.gmv)}</Td><Td right mono>{rs(r.cogs)}</Td>
                  <Td right mono>{`${(r.cogsSplit * 100).toFixed(1)}%`}</Td>
                </tr>
              ))}
              <tr className="border-t-2 border-line font-semibold">
                <Td>Total</Td><Td right mono>{n(t.units)}</Td><Td right mono>{rs(t.gmv)}</Td><Td right mono>{rs(t.cogs)}</Td><Td right mono>{t.cogs ? '100%' : ''}</Td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {summary.length > 0 && (
        <div className="rounded-[var(--radius)] border border-dashed border-line px-3 py-2.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{DASH_TEXT.PO_STAGE}</div>
          <div className="mt-0.5 text-[11.5px] text-ink-400">{DASH_TEXT.PO_STAGE_SUB}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {[...B2C_PO_STAGES, B2C_PO_TOTAL].map((s) => {
              const r = stage(s)
              if (!r) return null
              return (
                <span key={s} className={`rounded-md border border-line px-2.5 py-1 text-[12px] ${s === B2C_PO_TOTAL ? 'bg-alt font-semibold' : ''}`}>
                  {s} <span className="tnum font-semibold text-ink-900">{n(Number(r[B2C_SUMMARY_COLS.UNITS]) || 0)}</span>
                  <span className="text-ink-400"> · {n(Number(r[B2C_SUMMARY_COLS.SHIPMENTS]) || 0)} shipments</span>
                </span>
              )
            })}
          </div>
        </div>
      )}
    </Block>
  )
}

const hasFlow = (r: QcChannelRow) => !!r.statusUnits && Object.keys(r.statusUnits).length > 0

function FlowCard({ title, rows, strong = false }: { title: string; rows: QcChannelRow[]; strong?: boolean }) {
  const flow = rows.some(hasFlow)
  const f = QC_FLOW.map((s) => [s, total(rows, (r) => qcFlowUnits(r)[s])] as const)
  const it = total(rows, (r) => qcTotalIntransit(qcFlowUnits(r)))
  return (
    <div className={`rounded-[var(--radius)] border px-3 py-2.5 ${strong ? 'border-primary/40 bg-primary-soft/30' : 'border-line'}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold text-ink-900">{title}</span>
        <span className="tnum text-[13px] font-semibold">{n(total(rows, (r) => r.units))}</span>
      </div>
      <div className="mt-1.5 space-y-0.5 text-[12px]">
        {flow
          ? <>
            {f.map(([s, v]) => <div key={s} className="flex justify-between text-ink-600"><span>{s}</span><span className="tnum">{n(v)}</span></div>)}
            <div className="flex justify-between font-semibold" title={QC_TEXT.TOTAL_INTRANSIT_TITLE}><span>{DASH_TEXT.TOTAL_INTRANSIT}</span><span className="tnum">{n(it)}</span></div>
          </>
          : <div className="flex justify-between text-ink-600"><span>{DASH_TEXT.INTRANSIT}</span><span className="tnum">{n(total(rows, (r) => r.intransitUnits))}</span></div>}
        <div className="flex justify-between text-ink-600"><span>{DASH_TEXT.SOH}</span><span className="tnum">{n(total(rows, (r) => r.sohUnits))}</span></div>
        <div className="flex justify-between text-ink-400"><span>{DASH_TEXT.GMV}</span><span className="tnum">{rsShort(total(rows, (r) => r.gmv))}</span></div>
      </div>
    </div>
  )
}

function B2bTotals({ b2b, dash }: { b2b: DashDayB2b; dash: Dashboard }) {
  const shown = b2b.shown
  if (!shown) return <Note>{DASH_TEXT.NONE('B2B')}</Note>
  const ch = b2b.channels ?? []
  const t: Totals = { units: total(ch, (r) => r.units), gmv: total(ch, (r) => r.gmv), cogs: total(ch, (r) => r.cogs) }
  const flow = ch.some(hasFlow)
  const it = flow ? total(ch, (r) => qcTotalIntransit(qcFlowUnits(r))) : total(ch, (r) => r.intransitUnits)
  const prev = previous(dash.trend.data, 'b2b', shown.day)
  return (
    <Block title="B2B (quick-commerce)" sub={`report #${shown.runId} of ${shortDay(shown.day)}`}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KPI label={DASH_TEXT.TOTAL} value={n(t.units)} tone="primary" delta={delta('units', t.units, prev)} />
        <KPI label={DASH_TEXT.GMV} value={rsShort(t.gmv)} tone="primary" delta={delta('gmv', t.gmv, prev)} hint={rs(t.gmv)} />
        <KPI label={DASH_TEXT.COGS} value={rsShort(t.cogs)} tone="primary" delta={delta('cogs', t.cogs, prev)} hint={rs(t.cogs)} />
        <KPI label={DASH_TEXT.SOH} value={n(total(ch, (r) => r.sohUnits))} hint={pct(total(ch, (r) => r.sohUnits), t.units)} />
        <KPI label={flow ? DASH_TEXT.TOTAL_INTRANSIT : DASH_TEXT.INTRANSIT} value={n(it)} hint={flow ? QC_TEXT.TOTAL_INTRANSIT_TITLE : pct(it, t.units)} />
      </div>
      {!flow && <Note>{DASH_TEXT.B2B_NO_FLOW}</Note>}
      <div>
        <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-500">{DASH_TEXT.B2B_FLOW}</div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
          {ch.map((r) => <FlowCard key={r.channel} title={r.channel} rows={[r]} />)}
          <FlowCard title="Total" rows={ch} strong />
        </div>
      </div>
    </Block>
  )
}

export default function TotalsCards({ scope, dash }: { scope: DashScope; dash: Dashboard }) {
  const day = dash.day.data
  if (!day) return null
  return (
    <div className="space-y-4">
      {scope !== 'b2b' && <B2cTotals b2c={day.b2c} dash={dash} />}
      {scope !== 'b2c' && <B2bTotals b2b={day.b2b} dash={dash} />}
    </div>
  )
}
