import { ANALYTICS_STALE_MS } from '../constants/analytics'
import { useMemo, useState, type ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ChevronRight } from 'lucide-react'
import {
  ChannelRow, DayRow, getBulkSummary, getPoList, getPoReceived, getPoReceivedOptions, PoReceivedFilters, PoRow, SkuRow, Totals,
} from '../api/analytics'
import {
  ANALYTICS_VIEW, AnalyticsView, DEFAULT_PO_GROUPS, PAGE_SHOW, PageShow, PERIOD, PERIOD_OPTIONS, Period, UNIWARE_HOWS,
} from '../constants/analytics'
import { PATHS } from '../constants/pages'
import { Card, Drawer, KPI, PageTitle, PillToggle } from '../components/ui'
import { DateRangePicker } from '../components/pickers'
import { MultiSelect } from '../components/kit'
import { ErrorNote } from '../components/ErrorNote'
import { change, Col, count, dayLabel, inr, pctText, periodRange, rangeLabel, short } from './analytics/format'
import { measureCols } from './analytics/columns'
import { Label, Loading, Table } from './analytics/shared'
import { Donut, Slice } from './analytics/Donut'
import { BulkDrawer, PoListDrawer } from './analytics/Drawers'
import { DownloadMenu } from './analytics/DownloadMenu'
import Insights from './analytics/Insights'
import DeepDive from './analytics/DeepDive'
import { BULK_STAGES, HOW_RING } from './analytics/downloads'
import { oneOf, useUrlParam } from '../lib/urlState'

/*
 * Operations Analytics (2026-12-15, user): one page, no tabs. POs received in a period (MTD by default) with qty, PO
 * value and GMV vs the same days last month; a trend; rings for the channel share, how the POs reached Uniware and what
 * Bulk Orders made (click a ring -> its list in a side panel); the channel / SKU table (click -> SKUs / channels / POs);
 * one Download menu for the ready Excel files. Read only.
 */

// ---- trend (one series: the app's primary colour, soft area, tooltip on hover) ----------------------------------------
const chartColor = () => getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() || '#4f46e5'
const tooltipStyle = { background: 'var(--color-surface)', border: '1px solid var(--color-line)', borderRadius: 8, fontSize: 12, color: 'var(--color-ink-900)' }
const axisTick = { fontSize: 11, fill: 'var(--color-ink-400)' }
const tipText = (r: { poValue: number; pos: number; qty: number }) => `${inr(r.poValue)} · ${count(r.pos)} POs · ${count(r.qty)} units`

function DailyChart({ daily }: { daily: DayRow[] }) {
  const c = chartColor()
  return (
    <ResponsiveContainer width="100%" height={230} debounce={40}>
      <AreaChart data={daily} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="an-trend" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c} stopOpacity={0.28} />
            <stop offset="100%" stopColor={c} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 4" />
        <XAxis dataKey="day" tickFormatter={dayLabel} tick={axisTick} axisLine={false} tickLine={false} minTickGap={24} />
        <YAxis tickFormatter={(v: number) => short(v).replace('₹', '')} tick={axisTick} axisLine={false} tickLine={false} width={60} />
        <Tooltip cursor={{ stroke: 'var(--color-ink-400)', strokeDasharray: '3 3' }} contentStyle={tooltipStyle}
          labelFormatter={(d) => (typeof d === 'string' ? dayLabel(d) : '')} formatter={(_v, _n, item) => [tipText(item.payload as DayRow), 'PO value']} />
        <Area type="monotone" dataKey="poValue" stroke={c} strokeWidth={2} fill="url(#an-trend)" animationDuration={600} isAnimationActive={false}
          dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--color-surface)' }} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

/** A card with a title, a small grey note and an optional 'View all' link. */
function Panel({ title, note, onMore, children, className = '' }: { title: string; note?: string; onMore?: () => void; children: ReactNode; className?: string }) {
  return (
    <Card className={`min-w-0 p-4 ${className}`}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <div className="text-[13px] font-semibold text-ink-900">{title}</div>
          {note && <div className="text-[11.5px] text-ink-400">{note}</div>}
        </div>
        {onMore && (
          <button type="button" onClick={onMore} className="inline-flex shrink-0 items-center gap-0.5 text-[12px] text-primary hover:underline">
            View all<ChevronRight className="size-3.5" />
          </button>
        )}
      </div>
      {children}
    </Card>
  )
}

const SHARE_TOP = 5
const SHOWS = [PAGE_SHOW.OVERVIEW, PAGE_SHOW.INSIGHTS, PAGE_SHOW.DEEP] as const

// ---- drill-down drawer -------------------------------------------------------------------------------------------
type Drill = { kind: 'channel'; channel: string } | { kind: 'sku'; sku: string; name: string | null }

const channelCols = (): Col<ChannelRow>[] => [
  { label: 'Channel', get: (r) => r.channel || '(no channel)' },
  { label: 'SKUs', get: (r) => r.skus, kind: 'num' },
  ...measureCols<ChannelRow>(true),
]
const skuCols = (): Col<SkuRow>[] => [
  { label: 'SKU', get: (r) => r.skuCode, kind: 'mono' },
  { label: 'Name', get: (r) => r.skuName },
  { label: 'Brand', get: (r) => r.brand },
  { label: 'Status', get: (r) => r.status, kind: 'status' },
  { label: 'Channels', get: (r) => r.channels, kind: 'num' },
  ...measureCols<SkuRow>(true),
]
const poCols: Col<PoRow>[] = [
  { label: 'PO number', get: (r) => r.poNumber, kind: 'mono' },
  { label: 'PO date', get: (r) => r.poDate, render: (r) => (r.poDate ? dayLabel(r.poDate) : '—') },
  { label: 'Channel', get: (r) => r.channel },
  { label: 'Group', get: (r) => r.poGroup },
  { label: 'Lines', get: (r) => r.lines, kind: 'num' },
  { label: 'Qty', get: (r) => r.qty, kind: 'num' },
  { label: 'PO value', get: (r) => r.poValue, kind: 'money' },
  { label: 'GMV', get: (r) => r.gmv, kind: 'money' },
]

function DrillDrawer({ drill, filters, onClose }: { drill: Drill; filters: PoReceivedFilters; onClose: () => void }) {
  const isChannel = drill.kind === 'channel'
  const [tab, setTab] = useState<'split' | 'pos'>('split')
  /** A slice picked in the ring: the POs of this SKU in that channel (or this channel for that SKU). */
  const [narrow, setNarrow] = useState<string | null>(null)
  const f: PoReceivedFilters = isChannel ? { ...filters, channel: [drill.channel] } : { ...filters, sku: [drill.sku] }
  const fPos: PoReceivedFilters = !narrow ? f : isChannel ? { ...f, sku: [narrow] } : { ...f, channel: [narrow === '(no channel)' ? '' : narrow] }
  const splitView: AnalyticsView = isChannel ? ANALYTICS_VIEW.SKU : ANALYTICS_VIEW.CHANNEL
  const split = useQuery({ staleTime: ANALYTICS_STALE_MS, queryKey: ['analytics', splitView, f], queryFn: ({ signal }) => getPoReceived<ChannelRow | SkuRow>(splitView, f, signal) })
  const pos = useQuery({ staleTime: ANALYTICS_STALE_MS, queryKey: ['analytics', 'po', fPos], queryFn: ({ signal }) => getPoReceived<PoRow>(ANALYTICS_VIEW.PO, fPos, signal), enabled: tab === 'pos' })
  const t = split.data?.totals
  const prev = split.data?.previous?.totals
  const name = isChannel ? drill.channel || '(no channel)' : drill.sku
  const sub = `${isChannel ? 'Channel' : drill.name ?? 'SKU'} · ${rangeLabel(filters.from, filters.to)}`
  const file = (what: string) => `POs received ${name} ${what} ${filters.from} to ${filters.to}`
  const keyOf = (r: ChannelRow | SkuRow) => (isChannel ? (r as SkuRow).skuCode : (r as ChannelRow).channel || '(no channel)')
  const rows = split.data?.rows ?? []
  const ring: Slice[] = [
    ...rows.slice(0, SHARE_TOP).map((r) => ({ key: keyOf(r), label: keyOf(r), value: r.poValue })),
    ...(rows.length > SHARE_TOP ? [{ key: '__other', label: `Other (${count(rows.length - SHARE_TOP)})`, value: rows.slice(SHARE_TOP).reduce((s, r) => s + r.poValue, 0), other: true }] : []),
  ]
  const pick = (s: Slice) => { if (s.other) return; setNarrow(s.key); setTab('pos') }
  const stat = (label: string, now: number | undefined, before: number | undefined, fmt: (n: number) => string) => {
    const c = now !== undefined && before !== undefined ? change(now, before) : null
    return (
      <div className="rounded-md bg-alt px-3 py-2">
        <div className="text-[10.5px] text-ink-400">{label}</div>
        <div className="tnum text-[15px] font-semibold text-ink-900">{now === undefined ? '—' : fmt(now)}</div>
        {now !== undefined && <div className={`tnum text-[10.5px] ${c === null ? 'text-ink-400' : c >= 0 ? 'text-ok' : 'text-crit'}`}>{pctText(c)} vs last month</div>}
      </div>
    )
  }
  return (
    <Drawer open onClose={onClose} wide title={name} sub={sub}>
      <div className="space-y-4">
        <div className="grid gap-4 rounded-lg border border-line p-4 md:grid-cols-[minmax(0,1fr)_200px]">
          <div className="min-w-0">
            <div className="mb-2 text-[12.5px] font-semibold text-ink-900">
              {isChannel ? 'Which SKUs' : 'Which channels'} <span className="font-normal text-ink-400">· PO value · click a part to see its POs</span>
            </div>
            {split.error ? <ErrorNote error={split.error} /> : !split.data ? <Loading />
              : <Donut slices={ring} format={short} center={short(t?.poValue ?? 0)} centerSub="PO value" onPick={pick} />}
          </div>
          <div className="grid grid-cols-2 gap-2 self-start md:grid-cols-1">
            {stat('POs', t?.pos, prev?.pos, count)}
            {stat('Quantity', t?.qty, prev?.qty, count)}
            {stat('PO value', t?.poValue, prev?.poValue, short)}
            {stat('GMV', t?.gmv, prev?.gmv, short)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PillToggle value={tab} onChange={setTab} options={[{ key: 'split' as const, label: isChannel ? 'SKUs' : 'Channels' }, { key: 'pos' as const, label: 'POs' }]} />
          {tab === 'pos' && narrow && (
            <button type="button" onClick={() => setNarrow(null)}
              className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary-soft px-2.5 py-1 text-[12px] text-primary">
              {isChannel ? 'SKU' : 'Channel'}: {narrow}<span aria-hidden>✕</span>
            </button>
          )}
        </div>
        <div>
          {tab === 'split' && (split.error ? null : !split.data ? <Loading /> : isChannel ? (
            <Table cols={skuCols()} rows={split.data.rows as SkuRow[]} rowKey={(r) => r.skuCode} onRowClick={(r) => pick({ key: r.skuCode, label: r.skuCode, value: r.poValue })}
              searchOf={(r) => `${r.skuCode} ${r.skuName ?? ''} ${r.brand ?? ''}`} fileName={file('SKUs')} empty="No SKUs" />
          ) : (
            <Table cols={channelCols()} rows={split.data.rows as ChannelRow[]} rowKey={(r) => r.channel} onRowClick={(r) => pick({ key: r.channel || '(no channel)', label: r.channel, value: r.poValue })}
              searchOf={(r) => r.channel} fileName={file('channels')} empty="No channels" />
          ))}
          {tab === 'pos' && (pos.error ? <ErrorNote error={pos.error} /> : !pos.data ? <Loading /> : (
            <>
              {pos.data.truncated && <p className="mb-2 text-[12px] text-warn">Showing the newest {count(pos.data.rows.length)} POs; pick a shorter period to see all.</p>}
              <Table cols={poCols} rows={pos.data.rows} rowKey={(r) => String(r.uid)} searchOf={(r) => `${r.poNumber ?? ''} ${r.channel ?? ''}`}
                fileName={file(narrow ? `${narrow} POs` : 'POs')} empty="No POs" />
            </>
          ))}
        </div>
      </div>
    </Drawer>
  )
}

// ---- page --------------------------------------------------------------------------------------------------------
const VIEWS = [ANALYTICS_VIEW.CHANNEL, ANALYTICS_VIEW.SKU] as const
type PageView = (typeof VIEWS)[number]

const Stat = ({ value, label }: { value: string; label: string }) => (
  <div><div className="tnum text-[15px] font-semibold text-ink-900">{value}</div><div className="text-[11px] text-ink-400">{label}</div></div>
)

export default function Analytics() {
  const [show, setShow] = useUrlParam<PageShow>(PATHS.OPS_ANALYTICS, 'show', oneOf(SHOWS), PAGE_SHOW.OVERVIEW)
  const [view, setView] = useUrlParam<PageView>(PATHS.OPS_ANALYTICS, 'view', oneOf(VIEWS), ANALYTICS_VIEW.CHANNEL)
  const [period, setPeriod] = useState<Period>(PERIOD.MTD)
  const [custom, setCustom] = useState(() => periodRange(PERIOD.MTD))
  const [poGroup, setPoGroup] = useState<string[]>(DEFAULT_PO_GROUPS)
  const [channel, setChannel] = useState<string[]>([])
  const [brand, setBrand] = useState<string[]>([])
  const [status, setStatus] = useState<string[]>([])
  const [drill, setDrill] = useState<Drill | null>(null)
  const [poList, setPoList] = useState<string[] | null>(null)
  const [bulk, setBulk] = useState<{ stage: string | null } | null>(null)

  const range = period === PERIOD.CUSTOM ? custom : periodRange(period)
  const isDeep = show === PAGE_SHOW.DEEP
  const isInsights = show === PAGE_SHOW.INSIGHTS || isDeep
  const isSku = view === ANALYTICS_VIEW.SKU && !isInsights
  const filters: PoReceivedFilters = { ...range, poGroup, channel, brand, sku: [], status: isSku ? status : [] }
  const options = useQuery({ staleTime: ANALYTICS_STALE_MS, queryKey: ['analytics', 'options'], queryFn: ({ signal }) => getPoReceivedOptions(signal) })
  const q = useQuery({ staleTime: ANALYTICS_STALE_MS, queryKey: ['analytics', view, filters],
    queryFn: ({ signal }) => getPoReceived<ChannelRow | SkuRow>(view, filters, signal),
    placeholderData: keepPreviousData,
    enabled: !isInsights,
  })
  const howBase = { ...range, poGroup, channel }
  const how = useQuery({ staleTime: ANALYTICS_STALE_MS, queryKey: ['analytics', 'po-list-summary', howBase],
    queryFn: ({ signal }) => getPoList({ ...howBase, how: [], summary: true }, signal),
    placeholderData: keepPreviousData,
    enabled: !isInsights,
  })
  const bulkQ = useQuery({ staleTime: ANALYTICS_STALE_MS, queryKey: ['analytics', 'bulk', { ...range, type: [] }],
    queryFn: ({ signal }) => getBulkSummary({ ...range, type: [] }, signal),
    placeholderData: keepPreviousData,
    enabled: !isInsights,
  })

  const data = q.data?.view === view ? q.data : undefined
  const t: Totals | undefined = data?.totals
  const p = data?.previous
  const vs = p ? `vs ${rangeLabel(p.from, p.to)}` : undefined
  const pct = (k: keyof Totals) => (t && p ? change(t[k], p.totals[k]) : null)
  const delta = (k: keyof Totals) => (t && p ? pctText(pct(k)) : undefined)
  const tone = (k: keyof Totals) => { const c = pct(k); return c === null ? 'info' : c >= 0 ? 'ok' : 'crit' }

  const share = useMemo((): Slice[] => {
    if (!data) return []
    const name = (r: ChannelRow | SkuRow) => (isSku ? (r as SkuRow).skuCode : (r as ChannelRow).channel || '(no channel)')
    const top = data.rows.slice(0, SHARE_TOP).map((r) => ({ key: name(r), label: name(r), value: r.poValue }))
    const rest = data.rows.slice(SHARE_TOP).reduce((s, r) => s + r.poValue, 0)
    return rest > 0 ? [...top, { key: '__other', label: `Other (${count(data.rows.length - SHARE_TOP)})`, value: rest, other: true }] : top
  }, [data, isSku])
  const howSlices: Slice[] = HOW_RING.filter((r) => UNIWARE_HOWS.includes(r.how))
    .map((r) => ({ key: r.how, label: r.how, color: r.color, value: how.data?.byHow.find((x) => x.how === r.how)?.pos ?? 0 }))
  const howTotal = howSlices.reduce((s, x) => s + x.value, 0)
  const bt = bulkQ.data?.totals
  const bulkSlices: Slice[] = BULK_STAGES.map((s) => ({
    key: s.key, label: s.label, color: s.color, value: (bulkQ.data?.orders ?? []).filter((o) => s.statuses.includes(o.status)).length,
  }))
  const pickShare = (s: Slice) => {
    if (s.other) return
    if (!isSku) { setDrill({ kind: 'channel', channel: s.key === '(no channel)' ? '' : s.key }); return }
    const r = (data?.rows as SkuRow[] | undefined)?.find((x) => x.skuCode === s.key)
    setDrill({ kind: 'sku', sku: s.key, name: r?.skuName ?? null })
  }

  const fileBase = `POs received by ${view} ${range.from} to ${range.to}`

  return (
    <div className="space-y-4">
      <PageTitle title="Analytics"
        sub={isDeep ? 'Worked out every night from all of PO Overview: how POs move, money, channels, team activity and data gaps' : isInsights ? 'What is growing, where money is at risk and how fast POs move, in plain words' : 'POs received, how they reached Uniware and what Bulk Orders made, for the period you pick'}
        right={<>
          <PillToggle value={show} onChange={setShow} options={[{ key: PAGE_SHOW.OVERVIEW, label: 'Overview' }, { key: PAGE_SHOW.INSIGHTS, label: 'Insights' }, { key: PAGE_SHOW.DEEP, label: 'Deep dive' }]} />
          <DownloadMenu range={range} channels={options.data?.channels ?? []} />
        </>} />

      {!isDeep && <Card className="flex flex-wrap items-end gap-3 p-3">
        <div>
          <Label>Period</Label>
          <PillToggle value={period} onChange={(v) => { if (v === PERIOD.CUSTOM) setCustom(range); setPeriod(v) }} options={PERIOD_OPTIONS} />
        </div>
        <div className="w-60">
          <Label>Dates (PO date)</Label>
          <DateRangePicker from={range.from} to={range.to} onChange={(from, to) => { setPeriod(PERIOD.CUSTOM); setCustom({ from: from || to, to: to || from }) }} />
        </div>
        <div className="w-44"><Label>PO group</Label>
          <MultiSelect value={poGroup} onChange={setPoGroup} options={options.data?.poGroups ?? DEFAULT_PO_GROUPS} placeholder="Channel" /></div>
        <div className="w-48"><Label>Channel</Label>
          <MultiSelect value={channel} onChange={setChannel} options={options.data?.channels ?? []} placeholder="All channels" /></div>
        <div className="w-44"><Label>Brand</Label>
          <MultiSelect value={brand} onChange={setBrand} options={options.data?.brands ?? []} placeholder="All brands" /></div>
        {isSku && (
          <div className="w-44"><Label>SKU status</Label>
            <MultiSelect value={status} onChange={setStatus} options={options.data?.statuses ?? []} placeholder="All" /></div>
        )}
        <div className="ml-auto text-[11px] text-ink-400">{!isInsights && q.isFetching ? 'Updating…' : rangeLabel(range.from, range.to)}</div>
      </Card>}

      {isDeep ? <DeepDive /> : isInsights ? <Insights filters={{ ...range, poGroup, channel, brand }} /> : q.error ? <ErrorNote error={q.error} /> : (
        <div className="pf-fade-in space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
            <KPI label="POs received" value={t ? count(t.pos) : '—'} delta={delta('pos')} tone={tone('pos')} hint={vs} />
            <KPI label="Quantity" value={t ? count(t.qty) : '—'} unit="units" delta={delta('qty')} tone={tone('qty')} hint={vs} />
            <KPI label="PO value" value={t ? short(t.poValue) : '—'} delta={delta('poValue')} tone={tone('poValue')} hint={vs} />
            <KPI label="GMV" value={t ? short(t.gmv) : '—'} delta={delta('gmv')} tone={tone('gmv')} hint={vs} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="PO value by day" className="lg:col-span-2"
              note={t ? `${count(t.pos)} POs from ${count(isSku ? t.skus : t.channels)} ${isSku ? 'SKUs' : 'channels'}` : undefined}>
              {!data ? <Loading /> : data.daily.length ? <DailyChart daily={data.daily} /> : <div className="py-16 text-center text-[12.5px] text-ink-400">No POs in this period</div>}
            </Panel>
            <Panel title={`Share by ${isSku ? 'SKU' : 'channel'}`} note="PO value · click to open">
              {!data ? <Loading /> : <Donut slices={share} format={short} center={short(t?.poValue ?? 0)} centerSub="PO value" onPick={pickShare} />}
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="How the POs reached Uniware" note="POs · click a part to see its list" onMore={() => setPoList([])}>
              {how.error ? <ErrorNote error={how.error} /> : !how.data ? <Loading />
                : <Donut slices={howSlices} format={count} center={count(howTotal)} centerSub="POs" onPick={(s) => setPoList([s.key])} />}
            </Panel>
            <Panel title="Bulk orders" note="Orders placed in the period · click a part to see them" onMore={() => setBulk({ stage: null })}>
              {bulkQ.error ? <ErrorNote error={bulkQ.error} /> : !bulkQ.data ? <Loading /> : (
                <>
                  <Donut slices={bulkSlices} format={count} center={count(bt?.orders ?? 0)} centerSub="orders"
                    onPick={(s) => setBulk({ stage: s.key })} empty="No bulk orders in this period" />
                  {bt && bt.orders > 0 && (
                    <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center">
                      <Stat value={count(bt.units)} label="units" />
                      <Stat value={short(bt.value)} label="order value" />
                      <Stat value={`${Math.round((bt.withSaleOrder / bt.orders) * 100)}%`} label="became a sale order" />
                    </div>
                  )}
                </>
              )}
            </Panel>
          </div>

          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <PillToggle value={view} onChange={setView} options={[{ key: ANALYTICS_VIEW.CHANNEL, label: 'By channel' }, { key: ANALYTICS_VIEW.SKU, label: 'By SKU' }]} />
              <span className="text-[11.5px] text-ink-400">Click a row to see its {isSku ? 'channels' : 'SKUs'} and POs</span>
            </div>
            {!data ? <Loading /> : !isSku ? (
              <Table key="channel" cols={channelCols()} rows={data.rows as ChannelRow[]} rowKey={(r) => r.channel}
                onRowClick={(r) => setDrill({ kind: 'channel', channel: r.channel })} searchOf={(r) => r.channel}
                totals={['Total', t?.skus ?? null, t?.pos ?? null, t?.qty ?? null, t?.poValue ?? null, t?.gmv ?? null, null]}
                fileName={fileBase} empty="No POs received in this period" />
            ) : (
              <Table key="sku" cols={skuCols()} rows={data.rows as SkuRow[]} rowKey={(r) => r.skuCode}
                onRowClick={(r) => setDrill({ kind: 'sku', sku: r.skuCode, name: r.skuName })} searchOf={(r) => `${r.skuCode} ${r.skuName ?? ''} ${r.brand ?? ''}`}
                totals={['Total', null, null, null, t?.channels ?? null, t?.pos ?? null, t?.qty ?? null, t?.poValue ?? null, t?.gmv ?? null, null]}
                fileName={fileBase} empty="No POs received in this period" />
            )}
          </Card>
        </div>
      )}

      {drill && <DrillDrawer key={drill.kind === 'channel' ? drill.channel : drill.sku} drill={drill} filters={filters} onClose={() => setDrill(null)} />}
      {poList && <PoListDrawer base={howBase} startHow={poList} onClose={() => setPoList(null)} />}
      {bulk && <BulkDrawer range={range} startStage={bulk.stage} onClose={() => setBulk(null)} />}
    </div>
  )
}
