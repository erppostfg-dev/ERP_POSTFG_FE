import { useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { PillToggle, Td, Th } from '../../../../components/ui'
import type { DashTrendDay } from '../../../../api/intransit'
import { DASH_COLORS, DASH_METRICS, DASH_TEXT, DASH_TREND_DAYS, type DashMetric, type DashScope } from '../../../../constants/intransit'
import { errText, shortDay } from '../shared'
import { fmtDelta, fmtMetric } from './format'
import { Block, Note } from './parts'
import type { Dashboard } from './useDashboard'

/*
 * Trend (2026-12-13, plan v2 P1 / user decision 5): each day's final builds' totals from the database (B2C from 2 Nov,
 * B2B from 2 Dec). A day with no final build is a gap (connectNulls off; nothing carried forward); rule changes are
 * marked. Units add B2C Unsynced (B2C only) or B2B Stock on hand / Total in-transit (B2B only). The table under the chart
 * gives each day and its change from the day before.
 */

interface Series { key: string; label: string; kind: 'b2c' | 'b2b'; value: (d: DashTrendDay, m: DashMetric) => number | null }

const SERIES: Series[] = [
  { key: 'b2c', label: 'B2C total', kind: 'b2c', value: (d, m) => (d.b2c ? d.b2c[m] : null) },
  { key: 'b2cUnsynced', label: 'B2C unsynced', kind: 'b2c', value: (d) => d.b2c?.unsyncedUnits ?? null },
  { key: 'b2b', label: 'B2B total', kind: 'b2b', value: (d, m) => (d.b2b ? d.b2b[m] : null) },
  { key: 'b2bSoh', label: 'B2B stock on hand', kind: 'b2b', value: (d) => d.b2b?.soh ?? null },
  { key: 'b2bIt', label: 'B2B total in-transit', kind: 'b2b', value: (d) => d.b2b?.totalIntransit ?? null },
]
const EXTRA = new Set(['b2cUnsynced', 'b2bSoh', 'b2bIt'])
/** POST_FG marker kinds: report = B2C, qc_report = B2B. */
const markerKind = (k: string): 'b2c' | 'b2b' | null => (k === 'report' || k === 'b2c' ? 'b2c' : k === 'qc_report' || k === 'b2b' ? 'b2b' : null)

export default function TrendPanel({ scope, dash, days, onDays }: { scope: DashScope; dash: Dashboard; days: number; onDays: (d: number) => void }) {
  const [metric, setMetric] = useState<DashMetric>('units')
  const trend = dash.trend.data
  const single = scope !== 'both'
  const series = SERIES.filter((s) => (scope === 'both' || s.kind === scope) && (!EXTRA.has(s.key) || (single && metric === 'units')))
  const list = trend?.days ?? []
  const data = list.map((d) => Object.fromEntries([['day', d.day], ...series.map((s) => [s.key, s.value(d, metric)])]) as Record<string, string | number | null>)
  const markers = (trend?.markers ?? []).filter((m) => { const k = markerKind(m.kind); return !k || scope === 'both' || k === scope })
  const empty = !list.some((d) => series.some((s) => s.value(d, metric) !== null))
  const tick = { fontSize: 11.5, fill: 'var(--color-ink-600)' }
  return (
    <Block title="Trend" sub={`${DASH_TEXT.TREND_GAPS} ${DASH_TEXT.DAY_HINT}`}
      right={
        <div className="flex flex-wrap items-center gap-2">
          <PillToggle value={metric} onChange={setMetric} options={DASH_METRICS.map((m) => ({ key: m.key, label: m.label }))} />
          <PillToggle value={String(days)} onChange={(v) => onDays(Number(v))} options={DASH_TREND_DAYS.CHOICES.map((d) => ({ key: String(d), label: `${d} d` }))} />
        </div>
      }>
      {dash.trend.isError && <Note tone="warn">{DASH_TEXT.LOAD_FAILED}: {errText(dash.trend.error)}</Note>}
      {dash.trend.isPending && <Note>{DASH_TEXT.LOADING}</Note>}
      {trend && empty && <Note>{DASH_TEXT.TREND_EMPTY}</Note>}
      {trend && !empty && (
        <div className={dash.trend.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ left: 8, right: 16, top: 16 }}>
                <CartesianGrid stroke="var(--color-alt)" vertical={false} />
                <XAxis dataKey="day" tick={tick} tickFormatter={(d: string) => shortDay(d)} minTickGap={16} />
                <YAxis tick={tick} width={72} tickFormatter={(v: number) => fmtMetric(metric, v, true)} />
                <Tooltip labelFormatter={(d) => (typeof d === 'string' ? shortDay(d) : '')} formatter={(v) => fmtMetric(metric, Number(v))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {markers.map((m, i) => (
                  <ReferenceLine key={`${m.kind}${m.day}${i}`} x={m.day} stroke="var(--color-ink-400)" strokeDasharray="4 3"
                    label={{ value: String(i + 1), position: 'insideTopLeft', fontSize: 10.5, fill: 'var(--color-ink-600)' }} />
                ))}
                {series.map((s, i) => (
                  <Line key={s.key} dataKey={s.key} name={s.label} type="monotone" stroke={DASH_COLORS[i % DASH_COLORS.length]} strokeWidth={EXTRA.has(s.key) ? 1.5 : 2.25}
                    strokeDasharray={EXTRA.has(s.key) ? '5 3' : undefined} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          {markers.length > 0 && (
            <ol className="mt-2 space-y-0.5 text-[11.5px] text-ink-600">
              {markers.map((m, i) => <li key={`${m.kind}${m.day}${i}`}><span className="font-semibold">{i + 1}</span> · {shortDay(m.day)} · {markerKind(m.kind) === 'b2b' ? 'B2B' : 'B2C'}: {m.text}</li>)}
            </ol>
          )}
          <div className="mt-3 max-h-96 overflow-auto">
            <table className="w-full">
              <thead className="sticky top-0 bg-surface">
                <tr><Th>Day</Th>{series.flatMap((s) => [<Th key={s.key} right>{s.label}</Th>, <Th key={`${s.key}d`} right>Change</Th>])}</tr>
              </thead>
              <tbody>
                {list.map((d, i) => ({ d, prev: list[i - 1] })).reverse().map(({ d, prev }) => (
                  <tr key={d.day} className="border-t border-line">
                    <Td>{shortDay(d.day)}</Td>
                    {series.map((s) => {
                      const v = s.value(d, metric)
                      const p = prev ? s.value(prev, metric) : null
                      const m = EXTRA.has(s.key) ? 'units' : metric
                      const ch = v !== null && p !== null ? v - p : null
                      return [
                        <Td key={s.key} right mono>{v === null ? '–' : fmtMetric(m, v)}</Td>,
                        <Td key={`${s.key}d`} right mono className={ch === null || ch === 0 ? 'text-ink-400' : ch > 0 ? 'text-ok' : 'text-crit'}>{ch === null ? '–' : fmtDelta(m, v as number, p as number)}</Td>,
                      ]
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Block>
  )
}
