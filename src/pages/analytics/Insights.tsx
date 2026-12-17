import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowDownRight, ArrowUpRight, Lightbulb } from 'lucide-react'
import {
  getInsights, InsightFilters, InsightsGrowth, Mover, SkuRef,
} from '../../api/analytics'
import {
  ANALYTICS_STALE_MS, INSIGHTS_PART, InsightsPart, REVIEW_REASON_FIX, REVIEW_REASON_LABEL,
} from '../../constants/analytics'
import { Card, PillToggle } from '../../components/ui'
import { ErrorNote } from '../../components/ErrorNote'
import { count, short } from './format'
import { Loading } from './shared'
import { Donut, Slice } from './Donut'

/*
 * Operations Analytics -> Insights (2026-12-15, user: "show all of these so users understand by just looking"). Every
 * card = a small label, ONE plain sentence with the answer, the picture behind it, and (where someone can act) a
 * 'What to do' line. Sections load only when they scroll into view (each asks the server for its own part, cached
 * there 60 s / past periods 1 h and here 5 min). 'Found overnight' = the server's night run (all Channel POs, up to
 * yesterday), read as stored: no PO query while people look.
 */

const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const monthShort = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' })
const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${short(Math.abs(n))}`
const pct = (p: number | null) => (p === null ? 'new' : `${p >= 0 ? '+' : ''}${Math.round(p)}%`)
const hoursText = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`)
export const B = ({ children }: { children: ReactNode }) => <span className="text-primary">{children}</span>
const chartColor = () => getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() || '#4f46e5'
const tooltipStyle = { background: 'var(--color-surface)', border: '1px solid var(--color-line)', borderRadius: 8, fontSize: 12, color: 'var(--color-ink-900)' }

/** accent = a CSS colour: the card gets a coloured top edge, a tinted header and its label in that colour. */
export function InsightCard({ label, headline, hint, children, className = '', accent }: { label: string; headline: ReactNode; hint?: ReactNode; children?: ReactNode; className?: string; accent?: string }) {
  return (
    <div className={`flex min-w-0 flex-col rounded-[var(--radius-card)] border border-line bg-surface p-4 ${accent ? 'pa-card-accent pa-head-tint' : ''} ${className}`}
      style={accent ? { '--a': accent } as CSSProperties : undefined}>
      <div className={`text-[10.5px] font-semibold uppercase tracking-wide ${accent ? 'pa-ink' : 'text-ink-400'}`}>{label}</div>
      <div className="mt-1 text-[15px] font-semibold leading-snug text-ink-900">{headline}</div>
      {children && <div className="mt-3 flex-1">{children}</div>}
      {hint && (
        <div className="mt-3 flex items-start gap-1.5 rounded-md bg-primary-soft/60 px-2.5 py-2 text-[12px] text-ink-600">
          <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-primary" /><span>{hint}</span>
        </div>
      )}
    </div>
  )
}

/** Simple ranked bars: label, bar sized to the biggest value, number on the right. */
/** A row's color (any CSS colour) wins over the tone. */
export function RankBars({ rows, tone = 'primary' }: { rows: { key: string; label: string; sub?: string | null; value: number; text: string; color?: string }[]; tone?: 'primary' | 'ok' | 'crit' }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)))
  const bar = tone === 'ok' ? 'bg-ok' : tone === 'crit' ? 'bg-crit' : 'bg-primary'
  if (!rows.length) return <div className="py-4 text-center text-[12px] text-ink-400">Nothing here</div>
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className="text-[12.5px]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="min-w-0 truncate text-ink-900" title={r.sub ? `${r.label} · ${r.sub}` : r.label}>
              {r.label}{r.sub && <span className="ml-1.5 text-[11px] text-ink-400">{r.sub}</span>}
            </span>
            <span className="tnum shrink-0 font-medium text-ink-900">{r.text}</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-alt">
            <div className={`h-full rounded-full ${r.color ? '' : bar} transition-[width] duration-700 ease-out`} style={{ width: `${(Math.abs(r.value) / max) * 100}%`, background: r.color }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

/** A short list of SKUs (code + name + value). */
export function SkuList({ skus, tone }: { skus: SkuRef[]; tone?: 'ok' | 'crit' }) {
  if (!skus.length) return <div className="py-2 text-[12px] text-ink-400">None</div>
  return (
    <ul className="divide-y divide-line text-[12px]">
      {skus.map((s) => (
        <li key={s.sku} className="flex items-baseline justify-between gap-2 py-1.5">
          <span className="min-w-0 truncate" title={s.name ?? s.sku}><span className="font-medium text-ink-900">{s.sku}</span>{s.name && <span className="ml-1.5 text-ink-400">{s.name}</span>}</span>
          <span className={`tnum shrink-0 ${tone === 'ok' ? 'text-ok' : tone === 'crit' ? 'text-crit' : 'text-ink-600'}`}>{short(s.value)}</span>
        </li>
      ))}
    </ul>
  )
}

/** Tiny line of monthly values. */
export function Spark({ values, up }: { values: number[]; up: boolean }) {
  const max = Math.max(1, ...values)
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 60},${18 - (v / max) * 16}`).join(' ')
  return (
    <svg viewBox="0 0 60 20" className="h-5 w-16 shrink-0" aria-hidden>
      <polyline points={pts} fill="none" stroke={up ? 'var(--color-ok)' : 'var(--color-crit)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Clickable chips to pick one item (a channel) of a card. */
export function Chips({ items, value, onChange, badge }: { items: string[]; value: string; onChange: (v: string) => void; badge?: (v: string) => ReactNode }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((it) => (
        <button key={it} type="button" onClick={() => onChange(it)}
          className={`rounded-full border px-2.5 py-1 text-[11.5px] transition-colors duration-200 ${it === value ? 'border-primary bg-primary-soft text-primary' : 'border-line text-ink-600 hover:bg-alt'}`}>
          {it || '(no channel)'}{badge && <span className="ml-1 text-ink-400">{badge(it)}</span>}
        </button>
      ))}
    </div>
  )
}

function MoverList({ movers, up, isSku }: { movers: Mover[]; up: boolean; isSku: boolean }) {
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <div className="min-w-0">
      <div className={`mb-2 flex items-center gap-1 text-[12px] font-semibold ${up ? 'text-ok' : 'text-crit'}`}>
        <Icon className="size-4" />{up ? 'Growing' : 'Falling'}
      </div>
      <RankBars tone={up ? 'ok' : 'crit'} rows={movers.map((m) => ({
        key: m.name, label: m.name || '(no channel)', sub: isSku ? m.label : null, value: m.change, text: `${signed(m.change)} · ${pct(m.pct)}`,
      }))} />
    </div>
  )
}

type MonthRow = InsightsGrowth['monthly'][number]
function MonthlyChart({ data }: { data: MonthRow[] }) {
  const c = chartColor()
  return (
    <ResponsiveContainer width="100%" height={220} debounce={40}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 4" />
        <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fontSize: 11, fill: 'var(--color-ink-400)' }} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={(v: number) => short(v).replace('₹', '')} tick={{ fontSize: 11, fill: 'var(--color-ink-400)' }} axisLine={false} tickLine={false} width={60} />
        <Tooltip cursor={{ fill: 'var(--color-alt)' }} contentStyle={tooltipStyle} labelFormatter={(m) => (typeof m === 'string' ? monthLabel(m) : '')}
          formatter={(_v, _n, item) => { const r = item.payload as MonthRow; return [`${short(r.poValue)} · ${count(r.pos)} POs · ${count(r.qty)} units`, 'PO value'] }} />
        <Bar dataKey="poValue" radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false}>
          {data.map((m, i) => <Cell key={m.month} fill={c} fillOpacity={i === data.length - 1 ? 1 : 0.45} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

function ChannelGrid({ rows }: { rows: InsightsGrowth['channelMonths'] }) {
  const months = [...new Set(rows.map((r) => r.month))].sort().slice(-6)
  const totals = new Map<string, number>()
  for (const r of rows) if (months.includes(r.month)) totals.set(r.channel, (totals.get(r.channel) ?? 0) + r.poValue)
  const channels = [...totals].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([c]) => c)
  const val = (c: string, m: string) => rows.find((r) => r.channel === c && r.month === m)?.poValue ?? 0
  const max = Math.max(1, ...channels.flatMap((c) => months.map((m) => val(c, m))))
  if (!channels.length) return <div className="py-6 text-center text-[12px] text-ink-400">Nothing here</div>
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-1 text-[11.5px]">
        <thead>
          <tr><th className="text-left font-normal text-ink-400" />{months.map((m) => <th key={m} className="px-1 text-center font-normal text-ink-400">{monthShort(m)}</th>)}</tr>
        </thead>
        <tbody>
          {channels.map((c) => (
            <tr key={c}>
              <td className="max-w-[120px] truncate pr-2 text-ink-900" title={c}>{c || '(no channel)'}</td>
              {months.map((m) => {
                const v = val(c, m)
                const a = v / max
                return (
                  <td key={m} title={`${c} · ${monthLabel(m)}: ${short(v)}`}
                    className={`tnum h-8 min-w-[56px] rounded-md text-center transition-colors duration-300 ${a > 0.55 ? 'text-white' : 'text-ink-900'}`}
                    style={{ background: v ? `color-mix(in srgb, var(--color-primary) ${Math.round(12 + a * 88)}%, var(--color-surface))` : 'var(--color-alt)' }}>
                    {v ? short(v).replace('₹', '') : '—'}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function SpeedBar({ fast, mid, slow }: { fast: number; mid: number; slow: number }) {
  const total = Math.max(1, fast + mid + slow)
  const parts = [
    { label: 'Within 4 h', n: fast, color: 'var(--color-viz-aqua)' },
    { label: '4 to 24 h', n: mid, color: 'var(--color-viz-yellow)' },
    { label: 'More than a day', n: slow, color: 'var(--color-viz-orange)' },
  ]
  return (
    <div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {parts.filter((p) => p.n).map((p) => <div key={p.label} className="h-full transition-[width] duration-700" style={{ width: `${(p.n / total) * 100}%`, background: p.color }} />)}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px]">
        {parts.map((p) => (
          <span key={p.label} className="inline-flex items-center gap-1.5 text-ink-600">
            <span className="size-2.5 rounded-full" style={{ background: p.color }} />{p.label}
            <span className="tnum font-medium text-ink-900">{count(p.n)}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

/** Section heading + body that mounts (and asks the server) only once it is near the screen. */
export function Section({ title, sub, right, children }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; children: () => ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setSeen(true) }, { rootMargin: '300px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [seen])
  return (
    <section ref={ref} className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-serif text-[18px] font-medium text-ink-900">{title}</h2>
          {sub && <p className="mt-0.5 text-[12px] text-ink-400">{sub}</p>}
        </div>
        {right}
      </div>
      {seen ? children() : <Card className="min-h-[220px] p-4"><Loading /></Card>}
    </section>
  )
}

const usePart = (filters: InsightFilters, part: InsightsPart) => useQuery({
  staleTime: ANALYTICS_STALE_MS, queryKey: ['analytics', 'insights', part, filters],
  queryFn: ({ signal }) => getInsights(filters, part, signal), placeholderData: keepPreviousData,
})

// ---- How we are doing (live, the page filters) ---------------------------------------------------------------------
function GrowthCards({ d }: { d: InsightsGrowth & { period: { from: string; to: string }; previous: { from: string; to: string } } }) {
  const [moverKind, setMoverKind] = useState<'channels' | 'skus'>('channels')
  const last = d.monthly.at(-1)
  const prevM = d.monthly.at(-2)
  const mChange = last && prevM && prevM.poValue ? ((last.poValue - prevM.poValue) / prevM.poValue) * 100 : null
  const best = [...d.monthly].sort((a, b) => b.poValue - a.poValue)[0]
  const partial = last ? d.period.to.slice(0, 7) === last.month && d.period.to.slice(8) !== '31' : false

  const mv = d[moverKind]
  const isSku = moverKind === 'skus'
  const topUp = mv.risers[0]
  const topDown = mv.fallers[0]
  const nameOf = (m: Mover) => (isSku ? `${m.name}${m.label ? ` (${m.label})` : ''}` : m.name || '(no channel)')

  const brandTotal = d.brands.reduce((t, b) => t + b.poValue, 0)
  const brandSlices: Slice[] = [
    ...d.brands.slice(0, 4).map((b) => ({ key: b.brand, label: b.brand, value: b.poValue })),
    ...(d.brands.length > 4 ? [{ key: '__other', label: 'Other brands', value: d.brands.slice(4).reduce((t, b) => t + b.poValue, 0), other: true }] : []),
  ]
  const topBrand = d.brands[0]

  const whTotal = d.warehouses.reduce((t, w) => t + w.poValue, 0)
  const whSlices: Slice[] = [
    ...d.warehouses.slice(0, 4).map((w) => ({ key: w.facility, label: w.facility, value: w.poValue })),
    ...(d.warehouses.length > 4 ? [{ key: '__other', label: 'Other warehouses', value: d.warehouses.slice(4).reduce((t, w) => t + w.poValue, 0), other: true }] : []),
  ]
  const topWh = d.warehouses[0]

  const monthsSorted = [...new Set(d.channelMonths.map((r) => r.month))].sort()
  const topOf = (m: string) => d.channelMonths.filter((r) => r.month === m).sort((a, b) => b.poValue - a.poValue)[0]?.channel
  const leader = monthsSorted.length ? topOf(monthsSorted[monthsSorted.length - 1]) : undefined
  let run = 0
  for (let i = monthsSorted.length - 1; i >= 0 && topOf(monthsSorted[i]) === leader; i--) run++

  const bigTotal = d.bigPos.reduce((t, p) => t + p.poValue, 0)
  const bigShare = whTotal ? Math.round((bigTotal / whTotal) * 100) : 0

  return (
    <>
      <InsightCard label="Month by month"
        headline={last ? (
          <>{monthLabel(last.month)}{partial ? ' so far' : ''}: <B>{short(last.poValue)}</B> of POs
            {mChange !== null && prevM && <>, <span className={mChange >= 0 ? 'text-ok' : 'text-crit'}>{mChange >= 0 ? 'up' : 'down'} {Math.abs(Math.round(mChange))}%</span> on {monthLabel(prevM.month)}</>}.
            {best && best.month !== last.month && <span className="font-normal text-ink-600"> Best month: {monthLabel(best.month)} ({short(best.poValue)}).</span>}
          </>
        ) : 'No POs in these months.'}
        hint={partial ? 'The latest month is still running, so it looks smaller than full months.' : undefined}>
        {d.monthly.length ? <MonthlyChart data={d.monthly} /> : null}
      </InsightCard>

      <InsightCard label={`What is moving · vs ${dayLabel(d.previous.from)} – ${dayLabel(d.previous.to)}`}
        headline={topUp || topDown ? (
          <>
            {topUp && <><B>{nameOf(topUp)}</B> grew the most (<span className="text-ok">{signed(topUp.change)}</span>)</>}
            {topUp && topDown && '; '}
            {topDown && <><B>{nameOf(topDown)}</B> fell the most (<span className="text-crit">{signed(topDown.change)}</span>)</>}.
          </>
        ) : 'No big changes compared with the same days last month.'}
        hint={topDown ? `Ask why ${nameOf(topDown)} dropped: stock, listing, or the channel ordering less?` : undefined}>
        <PillToggle value={moverKind} onChange={setMoverKind} options={[{ key: 'channels' as const, label: 'Channels' }, { key: 'skus' as const, label: 'SKUs' }]} />
        <div className="mt-3 grid gap-6 md:grid-cols-2">
          <MoverList movers={mv.risers} up isSku={isSku} />
          <MoverList movers={mv.fallers} up={false} isSku={isSku} />
        </div>
      </InsightCard>

      <div className="grid gap-4 lg:grid-cols-3">
        <InsightCard label="Brands"
          headline={topBrand ? <><B>{topBrand.brand}</B> is {brandTotal ? Math.round((topBrand.poValue / brandTotal) * 100) : 0}% of PO value.</> : 'No POs.'}>
          <Donut slices={brandSlices} format={short} center={short(brandTotal)} centerSub="PO value" />
        </InsightCard>
        <InsightCard label="Channels month by month" className="lg:col-span-2"
          headline={leader !== undefined ? <><B>{leader || '(no channel)'}</B> is the top channel{run > 1 ? ` for ${run} months running` : ' this month'}.</> : 'No POs.'}
          hint="Darker = more PO value. Hover a box to see the exact number.">
          <ChannelGrid rows={d.channelMonths} />
        </InsightCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <InsightCard label="Warehouses"
          headline={topWh ? <><B>{topWh.facility}</B> sends {whTotal ? Math.round((topWh.poValue / whTotal) * 100) : 0}% of PO value{d.warehouses.length > 1 ? ` (${d.warehouses.length} warehouses in all)` : ''}.</> : 'No POs.'}>
          <Donut slices={whSlices} format={short} center={String(d.warehouses.length)} centerSub={d.warehouses.length === 1 ? 'warehouse' : 'warehouses'} />
        </InsightCard>
        <InsightCard label="Biggest POs" className="lg:col-span-2"
          headline={d.bigPos.length ? <>The {d.bigPos.length} biggest POs are <B>{short(bigTotal)}</B> ({bigShare}% of the period). Biggest: {d.bigPos[0].channel} {short(d.bigPos[0].poValue)}.</> : 'No POs.'}
          hint={d.bigPos.length ? 'Big POs are worth a look first: stock, appointment and dispatch on time.' : undefined}>
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead className="text-left text-[11px] text-ink-400">
                <tr><th className="pb-1.5 font-normal">PO</th><th className="pb-1.5 font-normal">Channel</th><th className="pb-1.5 font-normal">PO date</th><th className="pb-1.5 font-normal">Warehouse</th><th className="pb-1.5 text-right font-normal">Units</th><th className="pb-1.5 text-right font-normal">PO value</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {d.bigPos.map((p) => (
                  <tr key={p.uid} className="transition-colors hover:bg-alt">
                    <td className="py-1.5 pr-3 font-medium text-ink-900">{p.poNumber}</td>
                    <td className="py-1.5 pr-3 text-ink-600">{p.channel}</td>
                    <td className="py-1.5 pr-3 text-ink-600">{p.poDate ? dayLabel(p.poDate) : '—'}</td>
                    <td className="py-1.5 pr-3 text-ink-600">{p.facility ?? '—'}</td>
                    <td className="tnum py-1.5 pr-3 text-right text-ink-600">{count(p.qty)}</td>
                    <td className="tnum py-1.5 text-right font-medium text-ink-900">{short(p.poValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </InsightCard>
      </div>
    </>
  )
}

function GrowthPart({ filters }: { filters: InsightFilters }) {
  const q = usePart(filters, INSIGHTS_PART.GROWTH)
  if (q.error) return <ErrorNote error={q.error} />
  const d = q.data
  if (!d?.monthly || !d.channels || !d.skus || !d.brands || !d.channelMonths || !d.warehouses || !d.bigPos) return <Card className="p-4"><Loading /></Card>
  return <GrowthCards d={{ ...d, monthly: d.monthly, channels: d.channels, skus: d.skus, brands: d.brands, channelMonths: d.channelMonths, warehouses: d.warehouses, bigPos: d.bigPos }} />
}

// ---- Money at risk (live) ------------------------------------------------------------------------------------------
function RiskPart({ filters }: { filters: InsightFilters }) {
  const q = usePart(filters, INSIGHTS_PART.RISK)
  if (q.error) return <ErrorNote error={q.error} />
  const d = q.data
  if (!d?.cancelled || !d.price || !d.discontinued) return <Card className="p-4"><Loading /></Card>
  const { cancelled, price, discontinued } = d
  const worstPrice = price.byChannel[0]
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <InsightCard label="Cancelled POs"
        headline={cancelled.pos ? <><B>{short(cancelled.poValue)}</B> of POs were cancelled ({cancelled.share}% of PO value, {count(cancelled.pos)} POs).</> : 'No cancelled POs in this period.'}
        hint={cancelled.pos ? 'Check with planning / the channel why these were cancelled (stock, late, expired?).' : undefined}>
        <RankBars rows={cancelled.byChannel.slice(0, 5).map((c) => ({ key: c.channel, label: c.channel || '(no channel)', value: c.poValue, text: `${short(c.poValue)} · ${count(c.pos)} POs` }))} tone="crit" />
      </InsightCard>
      <InsightCard label="Price differences"
        headline={price.lines ? (price.gap < 0
          ? <>Channels priced <span className="text-crit">{short(-price.gap)}</span> below our rate on {count(price.lines)} lines{worstPrice && worstPrice.gap < 0 ? <>, mostly <B>{worstPrice.channel}</B></> : null}.</>
          : <>Channels priced {short(price.gap)} above our rate on {count(price.lines)} lines.</>)
          : 'No price differences kept at our rate in this period.'}
        hint={price.lines ? 'We billed our rate. Send the list to the channel from PO Processing → Price differences, or fix the rate in Channel SKUs.' : undefined}>
        <RankBars rows={price.byChannel.slice(0, 5).map((c) => ({ key: c.channel, label: c.channel, value: c.gap, text: `${c.gap < 0 ? '−' : '+'}${short(Math.abs(c.gap))} · ${count(c.lines)} lines` }))} tone="crit" />
      </InsightCard>
      <InsightCard label="Discontinued SKUs still ordered"
        headline={discontinued.skus ? <><B>{count(discontinued.skus)}</B> discontinued SKU{discontinued.skus > 1 ? 's' : ''} still ordered: {short(discontinued.poValue)} ({count(discontinued.qty)} units).</> : 'No discontinued SKUs were ordered. Good.'}
        hint={discontinued.skus ? 'Masters team: confirm these are really stopped; if yes, ask the channels to delist them.' : undefined}>
        <RankBars rows={discontinued.top.slice(0, 5).map((s) => ({ key: s.sku, label: s.sku, sub: s.name, value: s.poValue, text: `${short(s.poValue)} · ${count(s.channels)} ch` }))} />
      </InsightCard>
    </div>
  )
}

// ---- How fast POs move (live) --------------------------------------------------------------------------------------
function SpeedPart({ filters }: { filters: InsightFilters }) {
  const q = usePart(filters, INSIGHTS_PART.SPEED)
  if (q.error) return <ErrorNote error={q.error} />
  const d = q.data
  if (!d?.speed || !d.review) return <Card className="p-4"><Loading /></Card>
  const { speed, review } = d
  const reviewPct = review.uploads ? Math.round((review.reviewed / review.uploads) * 100) : 0
  const topReason = review.byReason[0]
  const reasonSlices: Slice[] = [
    ...review.byReason.slice(0, 4).map((r) => ({ key: r.reason, label: REVIEW_REASON_LABEL[r.reason] ?? r.reason, value: r.pos })),
    ...(review.byReason.length > 4 ? [{ key: '__other', label: 'Other reasons', value: review.byReason.slice(4).reduce((t, r) => t + r.pos, 0), other: true }] : []),
  ]
  const reviewHeavy = review.byChannel.filter((c) => c.uploads >= 5).map((c) => ({ ...c, share: c.reviewed / c.uploads })).sort((a, b) => b.share - a.share).slice(0, 3)
  const fastPct = speed.pos ? Math.round((speed.fast / speed.pos) * 100) : 0
  const slowest = speed.byChannel.filter((c) => c.pos >= 3).slice(0, 5)
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <InsightCard label="PO received → sale order"
        headline={speed.pos ? <><B>{fastPct}%</B> of POs became a sale order within 4 hours{speed.slow ? <>; <span className="text-crit">{count(speed.slow)}</span> took more than a day</> : ''}.</> : 'No sale orders made in this period yet.'}
        hint={slowest[0] && slowest[0].medianHours > 4 ? `${slowest[0].channel} is the slowest (usually ${hoursText(slowest[0].medianHours)}): check what holds its POs.` : undefined}>
        <SpeedBar fast={speed.fast} mid={speed.pos - speed.fast - speed.slow} slow={speed.slow} />
        {slowest.length > 0 && (
          <div className="mt-4">
            <div className="mb-2 text-[11.5px] text-ink-400">Slowest channels (usual time)</div>
            <RankBars rows={slowest.map((c) => ({ key: c.channel, label: c.channel, sub: `${count(c.pos)} POs`, value: c.medianHours, text: hoursText(c.medianHours) }))} />
          </div>
        )}
      </InsightCard>
      <InsightCard label="POs that needed a person"
        headline={review.uploads ? <><B>{count(review.reviewed)}</B> of {count(review.uploads)} POs ({reviewPct}%) needed a person{topReason ? <>, mostly: <B>{(REVIEW_REASON_LABEL[topReason.reason] ?? topReason.reason).toLowerCase()}</B></> : ''}.</> : 'No POs in this period.'}
        hint={topReason ? REVIEW_REASON_FIX[topReason.reason] : undefined}>
        <Donut slices={reasonSlices} format={count} center={`${reviewPct}%`} centerSub="needed a person" empty="Every PO went through by itself" />
        {reviewHeavy.length > 0 && (
          <p className="mt-3 text-[12px] text-ink-600">
            Most often in review: {reviewHeavy.map((c, i) => <span key={c.channel}>{i ? ', ' : ''}<span className="font-medium text-ink-900">{c.channel}</span> {Math.round(c.share * 100)}%</span>)}
          </p>
        )}
      </InsightCard>
    </div>
  )
}

export default function Insights({ filters }: { filters: InsightFilters }) {
  return (
    <div className="pf-fade-in space-y-6">
      <Section title="How we are doing">{() => <GrowthPart filters={filters} />}</Section>
      <Section title="Money at risk">{() => <RiskPart filters={filters} />}</Section>
      <Section title="How fast POs move">{() => <SpeedPart filters={filters} />}</Section>
      <p className="text-[12px] text-ink-400">Deeper numbers worked out every night (PO journey, deadlines, open POs by age, money, team activity, data gaps, channel and SKU patterns) are in <span className="font-medium text-ink-600">Deep dive</span>.</p>
      <p className="text-[11.5px] text-ink-400">
        Coming later: fill rate (ordered vs dispatched qty). It needs dispatched quantities, which are not filled on POs yet.
      </p>
    </div>
  )
}
