import { useState } from 'react'
import { Area, CartesianGrid, ComposedChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { PillToggle, Td, Th } from '../../../../components/ui'
import type { DashTrend, DashTrendDay } from '../../../../api/intransit'
import { DASH_TEXT, type DashMetric } from '../../../../constants/intransit'
import { PA_COLOR, PA_IT_COLOR, PA_KIND_COLOR, PA_SPANS, PA_TEXT } from '../../../../constants/planningAnalytics'
import { pointInTransit } from '../../../../lib/planningAnalytics'
import type { DashKind } from '../../../../lib/sheet35'
import { Loading, Panel } from '../../../analytics/shared'
import { errText, shortDay } from '../../intransit/shared'
import { fmtDelta, fmtMetric } from './format'
import { accent, Dot, Note } from './parts'

/*
 * By day (2026-12-16, Operations Analytics' look): the report's total per day as a soft area, its extras (B2C unsynced;
 * B2B stock on hand and in transit as this page counts it (PA_STAGES), units only) as dashed lines, rule changes marked. A day with no final build is
 * a gap (nothing carried forward). Click a day to open it; the table under it gives each day and its change.
 */

/** color = the page colour of the series (the report's own for its total, the stage's for the extras). badUp = a rise is bad (unsynced). */
interface Series { key: string; label: string; extra: boolean; color: string; badUp?: boolean; value: (d: DashTrendDay, m: DashMetric) => number | null }
const SERIES: Record<DashKind, Series[]> = {
  b2c: [
    { key: 'total', label: 'B2C total', extra: false, color: PA_KIND_COLOR.b2c, value: (d, m) => (d.b2c ? d.b2c[m] : null) },
    { key: 'unsynced', label: 'Unsynced', extra: true, color: PA_COLOR.unsynced, badUp: true, value: (d) => d.b2c?.unsyncedUnits ?? null },
  ],
  b2b: [
    { key: 'total', label: 'B2B total', extra: false, color: PA_KIND_COLOR.b2b, value: (d, m) => (d.b2b ? d.b2b[m] : null) },
    { key: 'soh', label: 'Stock on hand', extra: true, color: PA_COLOR.soh, value: (d) => d.b2b?.soh ?? null },
    { key: 'it', label: PA_TEXT.IN_TRANSIT, extra: true, color: PA_IT_COLOR, value: (d) => (d.b2b ? pointInTransit(d.b2b) : null) },
  ],
}
/** A day's change in the table: totals rise / fall in the neutral pair; unsynced red when it grows, green when it shrinks. */
const changeColor = (s: Series, ch: number) => (s.badUp ? (ch > 0 ? PA_COLOR.crit : PA_COLOR.ok) : ch > 0 ? PA_COLOR.rise : PA_COLOR.fall)
/** POST_FG marker kinds: report = B2C, qc_report = B2B. */
const markerKind = (k: string): DashKind | null => (k === 'report' || k === 'b2c' ? 'b2c' : k === 'qc_report' || k === 'b2b' ? 'b2b' : null)
const cssVar = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
const tooltipStyle = { background: 'var(--color-surface)', border: '1px solid var(--color-line)', borderRadius: 8, fontSize: 12, color: 'var(--color-ink-900)' }
const axisTick = { fontSize: 11, fill: 'var(--color-ink-400)' }

export default function TrendPanel({ kind, trend, error, pending, metric, span, onSpan, date, onPick }: {
  kind: DashKind; trend: DashTrend | undefined; error: unknown; pending: boolean; metric: DashMetric
  span: number; onSpan: (n: number) => void; date: string; onPick: (day: string) => void
}) {
  const [table, setTable] = useState(false)
  const series = SERIES[kind].filter((s) => !s.extra || metric === 'units')
  const list = (trend?.days ?? []).slice(-span)
  const from = list[0]?.day ?? ''
  const data = list.map((d) => Object.fromEntries([['day', d.day], ...series.map((s) => [s.key, s.value(d, metric)])]) as Record<string, string | number | null>)
  const markers = (trend?.markers ?? []).filter((m) => m.day >= from && (markerKind(m.kind) ?? kind) === kind)
  const empty = !list.some((d) => series.some((s) => s.value(d, metric) !== null))
  const c = PA_KIND_COLOR[kind]
  const muted = cssVar('--color-ink-400', '#94a3b8')
  const gid = `pa-trend-${kind}`
  const labelOf = (name: unknown) => series.find((s) => s.label === name)
  return (
    <Panel title={`${PA_TEXT.TREND} · ${kind === 'b2c' ? PA_TEXT.B2C : PA_TEXT.B2B}`} note={PA_TEXT.TREND_NOTE} className="lg:col-span-2"
      right={<PillToggle value={String(span)} onChange={(v) => onSpan(Number(v))} options={PA_SPANS.map((d) => ({ key: String(d), label: `${d} d` }))} />}>
      {error ? <Note tone="warn">{DASH_TEXT.LOAD_FAILED}: {errText(error)}</Note> : pending ? <Loading />
        : empty ? <div className="py-16 text-center text-[12.5px] text-ink-400">{DASH_TEXT.TREND_EMPTY}</div> : (
          <>
            <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-ink-600">
              {series.map((s) => <span key={s.key} className="inline-flex items-center gap-1.5"><Dot color={s.color} />{s.label}{s.extra && <span className="text-ink-400">(units)</span>}</span>)}
            </div>
            <ResponsiveContainer width="100%" height={240} debounce={40}>
              <ComposedChart data={data} margin={{ top: 12, right: 8, bottom: 0, left: 0 }} className="cursor-pointer"
                onClick={(s) => { const d = s?.activeLabel; if (typeof d === 'string') onPick(d) }}>
                <defs>
                  {series.map((s) => (
                    <linearGradient key={s.key} id={`${gid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" style={{ stopColor: s.color, stopOpacity: s.extra ? 0.16 : 0.32 }} />
                      <stop offset="100%" style={{ stopColor: s.color, stopOpacity: 0 }} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 4" />
                <XAxis dataKey="day" tickFormatter={(d: string) => shortDay(d)} tick={axisTick} axisLine={false} tickLine={false} minTickGap={24} />
                <YAxis tickFormatter={(v: number) => fmtMetric(metric, v, true).replace('₹', '')} tick={axisTick} axisLine={false} tickLine={false} width={64} />
                <Tooltip cursor={{ stroke: muted, strokeDasharray: '3 3' }} contentStyle={tooltipStyle}
                  labelFormatter={(d) => (typeof d === 'string' ? shortDay(d) : '')}
                  formatter={(v, name) => [v === null || v === undefined ? '–' : fmtMetric(labelOf(name)?.extra ? 'units' : metric, Number(v)), name]} />
                {markers.map((m, i) => (
                  <ReferenceLine key={`${m.kind}${m.day}${i}`} x={m.day} stroke={muted} strokeDasharray="4 3"
                    label={{ value: String(i + 1), position: 'insideTopLeft', fontSize: 10.5, fill: muted }} />
                ))}
                {list.some((d) => d.day === date) && <ReferenceLine x={date} stroke={c} strokeWidth={1.5} />}
                {series.map((s) => (
                  <Area key={s.key} dataKey={s.key} name={s.label} type="monotone" stroke={s.color} strokeWidth={s.extra ? 1.75 : 2.25}
                    strokeDasharray={s.extra ? '5 3' : undefined} fill={`url(#${gid}-${s.key})`} connectNulls={false} isAnimationActive={false} dot={false}
                    activeDot={{ r: s.extra ? 4 : 5, strokeWidth: 2, stroke: 'var(--color-surface)', fill: s.color }} />
                ))}
              </ComposedChart>
            </ResponsiveContainer>
            <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
              {markers.length > 0 ? (
                <ol className="space-y-0.5 text-[11.5px] text-ink-600">
                  {markers.map((m, i) => <li key={`${m.kind}${m.day}${i}`}><span className="font-semibold">{i + 1}</span> · {shortDay(m.day)}: {m.text}</li>)}
                </ol>
              ) : <span />}
              <button type="button" onClick={() => setTable((t) => !t)} className="text-[12px] text-primary hover:underline">{table ? PA_TEXT.HIDE_TABLE : PA_TEXT.SHOW_TABLE}</button>
            </div>
            {table && (
              <div className="mt-2 max-h-80 overflow-auto rounded-[var(--radius-card)] border border-line">
                <table className="w-full">
                  <thead className="sticky top-0 bg-surface">
                    <tr><Th>Day</Th>{series.flatMap((s) => [<Th key={s.key} right><span className="inline-flex items-center gap-1.5"><Dot color={s.color} />{s.label}</span></Th>, <Th key={`${s.key}d`} right>Change</Th>])}</tr>
                  </thead>
                  <tbody>
                    {list.map((d, i) => ({ d, prev: list[i - 1] })).reverse().map(({ d, prev }) => (
                      <tr key={d.day} className="cursor-pointer border-t border-line hover:bg-primary-soft/50" onClick={() => onPick(d.day)}>
                        <Td>{shortDay(d.day)}</Td>
                        {series.map((s) => {
                          const v = s.value(d, metric)
                          const p = prev ? s.value(prev, metric) : null
                          const m = s.extra ? 'units' : metric
                          const ch = v !== null && p !== null ? v - p : null
                          return [
                            <Td key={s.key} right mono>{v === null ? '–' : fmtMetric(m, v)}</Td>,
                            <Td key={`${s.key}d`} right mono className={ch ? '' : 'text-ink-400'}>{ch === null || v === null || p === null ? '–' : <span className={ch ? 'pa-ink' : ''} style={ch ? accent(changeColor(s, ch)) : undefined}>{fmtDelta(m, v, p)}</span>}</Td>,
                          ]
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
    </Panel>
  )
}
