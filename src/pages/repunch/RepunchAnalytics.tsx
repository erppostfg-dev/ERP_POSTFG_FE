import { useState, type ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, KPI, PageTitle, PillToggle } from '../../components/ui'
import { ErrorNote } from '../../components/ErrorNote'
import { getRepunchSummary, type Outcome, type RepunchSummary } from '../../api/d2cRepunch'
import { REPUNCH_GRAINS, REPUNCH_PAGES, REPUNCH_READ_TEXT as T, REPUNCH_STALE_MS, REPUNCH_STATUS, REPUNCH_TABS, REPUNCH_TOP, type RepunchGrain } from '../../constants/d2cRepunch'
import { PATHS } from '../../constants/pages'
import { oneOf, useUrlParam } from '../../lib/urlState'
import { count, inr, short, type Col } from '../analytics/format'
import { Loading, Table } from '../analytics/shared'
import { Donut, type Slice, type VizColor } from '../analytics/Donut'
import { Empty, FilterBar } from './shared'
import { pct, settledRate, useRepunchFilters, useRepunchMeta } from './repunchState'

/*
 * D2C Repunching > Analytics (2026-12-17, port of his dashboard): Overview (KPIs, repunches over time, reasons, couriers),
 * Breakdowns (reason / courier / channel / requester / code shape / state tables), Original vs Repunch (what the
 * original order did vs what the repunch did, the matrix, NDR reasons). One summary call per filter set; read only.
 */

type Tab = (typeof REPUNCH_TABS.ANALYTICS)[number]['key']
const TABS = REPUNCH_TABS.ANALYTICS.map((t) => t.key)
const tooltipStyle = { background: 'var(--color-surface)', border: '1px solid var(--color-line)', borderRadius: 8, fontSize: 12, color: 'var(--color-ink-900)' }
const axisTick = { fontSize: 11, fill: 'var(--color-ink-400)' }

function Panel({ title, note, children, className = '' }: { title: string; note?: string; children: ReactNode; className?: string }) {
  return (
    <Card className={`min-w-0 p-4 ${className}`}>
      <div className="mb-3"><div className="text-[13px] font-semibold text-ink-900">{title}</div>{note && <div className="text-[11.5px] text-ink-400">{note}</div>}</div>
      {children}
    </Card>
  )
}

/** Top N slices + Other (grey). */
const ring = <R,>(rows: R[], label: (r: R) => string, value: (r: R) => number, colorOf?: (r: R) => VizColor | undefined): Slice[] => {
  const top = rows.slice(0, REPUNCH_TOP).map((r) => ({ key: label(r), label: label(r), value: value(r), color: colorOf?.(r) }))
  const rest = rows.slice(REPUNCH_TOP).reduce((s, r) => s + value(r), 0)
  return rest > 0 ? [...top, { key: '__other', label: `Other (${rows.length - REPUNCH_TOP})`, value: rest, other: true }] : top
}
const statusColor = (s: string): VizColor | undefined => (s === REPUNCH_STATUS.DELIVERED ? 'green' : s === REPUNCH_STATUS.RTO ? 'orange' : s.startsWith('(') ? 'grey' : undefined)

/** Count + delivered / RTO + delivered rate columns for any breakdown row. */
const outcomeCols = <R extends Outcome>(): Col<R>[] => [
  { label: 'Repunches', get: (r) => r.n, kind: 'num' },
  { label: 'Delivered', get: (r) => r.delivered, kind: 'num' },
  { label: 'RTO', get: (r) => r.rto, kind: 'num' },
  { label: 'Delivered rate', get: (r) => settledRate(r), render: (r) => pct(settledRate(r)) },
]

function PeriodChart({ data }: { data: RepunchSummary['period'] }) {
  const rows = data.map((p) => ({ ...p, other: p.n - p.delivered - p.rto }))
  return (
    <ResponsiveContainer width="100%" height={240} debounce={40}>
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 4" />
        <XAxis dataKey="bucket" tick={axisTick} axisLine={false} tickLine={false} minTickGap={20} />
        <YAxis tick={axisTick} axisLine={false} tickLine={false} width={44} />
        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'var(--color-line)', opacity: 0.4 }} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Bar dataKey="delivered" name="Delivered" stackId="a" fill="var(--color-viz-green)" isAnimationActive={false} />
        <Bar dataKey="rto" name="RTO" stackId="a" fill="var(--color-viz-orange)" isAnimationActive={false} />
        <Bar dataKey="other" name="Moving / no AWB" stackId="a" fill="var(--color-viz-grey)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  )
}

function Overview({ s, grain, setGrain }: { s: RepunchSummary; grain: RepunchGrain; setGrain: (g: RepunchGrain) => void }) {
  const k = s.kpi
  return (
    <div className="pf-fade-in space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 [&>*]:min-w-0">
        <KPI label="Repunches" value={count(k.repunches)} hint={`${count(k.orders)} orders · ${count(k.resuffixed)} as _1 / _2`} />
        <KPI label="Delivered rate" value={pct(k.deliveredRate)} tone="ok" hint={`${count(k.delivered)} of ${count(k.settled)} settled`} />
        <KPI label="RTO rate" value={pct(k.rtoRate)} tone="crit" hint={`${count(k.rto)} came back`} />
        <KPI label="Still moving" value={count(k.moving)} hint={`${count(k.noAwb)} without an AWB`} />
        <KPI label="Order value" value={short(k.value)} hint={`${count(k.fromPipeline)} via the repunch pipeline`} />
      </div>
      <Panel title="Repunches over time" note="By the day the repunch was created; colour = what the repunch shipment did">
        <div className="mb-2 flex justify-end"><PillToggle value={grain} onChange={setGrain} options={[...REPUNCH_GRAINS]} /></div>
        {s.period.length ? <PeriodChart data={s.period} /> : <Empty>No repunches for these filters</Empty>}
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Why repunched" note="Reason picked by the person (empty = not captured)">
          <Donut slices={ring(s.reason, (r) => r.reason, (r) => r.n)} format={count} center={count(k.repunches)} centerSub="repunches" />
        </Panel>
        <Panel title="Courier of the repunch" note="Courier group of the repunch shipment">
          <Donut slices={ring(s.courier, (r) => r.courier, (r) => r.n)} format={count} center={count(k.repunches)} centerSub="repunches" />
        </Panel>
      </div>
    </div>
  )
}

function Breakdowns({ s }: { s: RepunchSummary }) {
  const file = 'D2C repunches'
  return (
    <div className="pf-fade-in grid gap-4 xl:grid-cols-2">
      <Panel title="By reason">
        <Table cols={[{ label: 'Reason', get: (r) => r.reason }, ...outcomeCols<RepunchSummary['reason'][number]>(), { label: 'Moving', get: (r) => r.moving, kind: 'num' }, { label: 'No AWB', get: (r) => r.noAwb, kind: 'num' }]}
          rows={s.reason} rowKey={(r) => r.reason} searchOf={(r) => r.reason} fileName={`${file} by reason`} empty="Nothing here" />
      </Panel>
      <Panel title="By courier group" note="Days = average dispatch to delivery">
        <Table cols={[{ label: 'Courier', get: (r) => r.courier }, ...outcomeCols<RepunchSummary['courier'][number]>(), { label: 'Days', get: (r) => r.days, kind: 'num' }]}
          rows={s.courier} rowKey={(r) => r.courier} searchOf={(r) => r.courier} fileName={`${file} by courier`} empty="Nothing here" />
      </Panel>
      <Panel title="By channel">
        <Table cols={[{ label: 'Channel', get: (r) => r.channel }, ...outcomeCols<RepunchSummary['channel'][number]>()]}
          rows={s.channel} rowKey={(r) => r.channel} searchOf={(r) => r.channel} fileName={`${file} by channel`} empty="Nothing here" />
      </Panel>
      <Panel title="Who repunches" note="Top 40 requesters">
        <Table cols={[{ label: 'Requested by', get: (r) => r.requester }, ...outcomeCols<RepunchSummary['requester'][number]>()]}
          rows={s.requester} rowKey={(r) => r.requester} searchOf={(r) => r.requester} fileName={`${file} by requester`} empty="Nothing here" />
      </Panel>
      <Panel title="Code shape" note="base = first repunch on a new channel; _1 / _2 = repunched again">
        <Table cols={[{ label: 'Shape', get: (r) => r.shape, kind: 'mono' }, ...outcomeCols<RepunchSummary['suffix'][number]>()]}
          rows={s.suffix} rowKey={(r) => r.shape} searchOf={(r) => r.shape} fileName={`${file} by code shape`} empty="Nothing here" />
      </Panel>
      <Panel title="By state" note="Top 20 shipping states">
        <Table cols={[{ label: 'State', get: (r) => r.state }, ...outcomeCols<RepunchSummary['state'][number]>()]}
          rows={s.state} rowKey={(r) => r.state} searchOf={(r) => r.state} fileName={`${file} by state`} empty="Nothing here" />
      </Panel>
    </div>
  )
}

/** His FINDINGS 1a on the page: how many 'delivered twice' were really waste, and is it falling. */
function DeliveredTwice({ s }: { s: RepunchSummary }) {
  const k = Object.fromEntries(s.deliveredTwice.kinds.map((x) => [x.kind, x]))
  const avoid = k.avoidable
  const total = s.deliveredTwice.kinds.reduce((a, x) => a + x.n, 0)
  return (
    <Panel title={T.TWICE_TITLE} note={T.TWICE_NOTE}>
      {!total ? <Empty>Nothing here</Empty> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="grid grid-cols-2 gap-3">
            <KPI label="Delivered twice" value={count(total)} />
            <KPI label="Avoidable" value={count(avoid?.n ?? 0)} tone={avoid?.n ? 'crit' : 'neutral'} hint={avoid ? `${inr(avoid.value)} order value (where recorded) · ${count(avoid.pipeline)} via the sheet` : undefined} />
            <KPI label="A race (not waste)" value={count(k.race?.n ?? 0)} />
            <KPI label="No date to tell" value={count(k.no_date?.n ?? 0)} />
          </div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={s.deliveredTwice.avoidableByMonth} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 4" />
                <XAxis dataKey="bucket" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis tick={axisTick} axisLine={false} tickLine={false} width={36} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'var(--color-line)', opacity: 0.4 }} />
                <Bar dataKey="n" name="Avoidable, by month repunched" fill="var(--color-viz-orange)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </Panel>
  )
}

function Compare({ s }: { s: RepunchSummary }) {
  const rpStatuses = [...new Set(s.matrix.map((m) => m.rp))].sort()
  const origStatuses = [...new Set(s.matrix.map((m) => m.orig))].sort()
  const cell = (o: string, r: string) => s.matrix.find((m) => m.orig === o && m.rp === r)?.n ?? 0
  return (
    <div className="pf-fade-in space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="What the original order did" note="Latest shipment of the original order (same display code)">
          <Donut slices={ring(s.statusOrig, (r) => r.status, (r) => r.n, (r) => statusColor(r.status))} format={count} center={count(s.kpi.repunches)} centerSub="originals" />
        </Panel>
        <Panel title="What the repunch did" note="Latest shipment of the repunch">
          <Donut slices={ring(s.statusRp, (r) => r.status, (r) => r.n, (r) => statusColor(r.status))} format={count} center={count(s.kpi.repunches)} centerSub="repunches" />
        </Panel>
      </div>
      <Panel title="Did repunching help?" note="Rows = what the original did, columns = what the repunch did">
        {!s.matrix.length ? <Empty>Nothing here</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead><tr className="text-left text-ink-400">
                <th className="py-1.5 pr-3 font-medium">Original \ Repunch</th>
                {rpStatuses.map((r) => <th key={r} className="px-2 py-1.5 text-right font-medium">{r}</th>)}
              </tr></thead>
              <tbody>{origStatuses.map((o) => (
                <tr key={o} className="border-t border-line">
                  <td className="py-1.5 pr-3 text-ink-900">{o}</td>
                  {rpStatuses.map((r) => { const v = cell(o, r); return <td key={r} className={`tnum px-2 py-1.5 text-right ${v ? 'text-ink-900' : 'text-ink-300'} ${r === REPUNCH_STATUS.DELIVERED && v ? 'font-semibold text-ok' : ''}`}>{v ? count(v) : '·'}</td> })}
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
      <DeliveredTwice s={s} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Why the original failed" note="NDR reason on the original shipment (top 15)">
          <Table cols={[{ label: 'NDR reason', get: (r) => r.ndrReason }, { label: 'Repunches', get: (r) => r.n, kind: 'num' }]}
            rows={s.ndr} rowKey={(r) => r.ndrReason} searchOf={(r) => r.ndrReason} fileName="D2C repunch NDR reasons" empty="Nothing here" />
        </Panel>
        <Panel title="Where the rows come from" note="Sale-order export, or found only in courier tracking (the export misses some)">
          <Donut slices={s.origin.map((o) => ({ key: o.origin, label: T.ORIGIN[o.origin] ?? o.origin, value: o.n }))} format={count} center={count(s.kpi.repunches)} centerSub="repunches" />
        </Panel>
      </div>
    </div>
  )
}

export default function RepunchAnalytics() {
  const [tab, setTab] = useUrlParam<Tab>(PATHS.REPUNCH_ANALYTICS, 'tab', oneOf(TABS), 'overview')
  const [grain, setGrain] = useState<RepunchGrain>('day')
  const f = useRepunchFilters()
  const meta = useRepunchMeta()
  const q = useQuery({
    staleTime: REPUNCH_STALE_MS, queryKey: ['d2c-repunch', 'summary', grain, f.filters], placeholderData: keepPreviousData,
    queryFn: ({ signal }) => getRepunchSummary(f.filters, grain, signal),
  })
  const page = REPUNCH_PAGES.ANALYTICS
  return (
    <div className="space-y-4">
      <PageTitle title={page.title} sub="How many orders were repunched, why, and whether the repunch reached the customer"
        right={<PillToggle value={tab} onChange={setTab} options={[...REPUNCH_TABS.ANALYTICS]} />} />
      <FilterBar f={f} meta={meta.data} right={q.isFetching ? <span className="text-[11px] text-ink-400">Updating…</span> : undefined} />
      {q.error ? <ErrorNote error={q.error} /> : !q.data ? <Loading /> : !q.data.kpi.repunches && !f.active ? <Card className="p-4"><Empty>{T.EMPTY}</Empty></Card>
        : tab === 'overview' ? <Overview s={q.data} grain={grain} setGrain={setGrain} /> : tab === 'breakdowns' ? <Breakdowns s={q.data} /> : <Compare s={q.data} />}
    </div>
  )
}
