import { createContext, useContext, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowDownRight, ArrowRight, ArrowUpRight, Check, ChevronDown, EyeOff, Moon, SlidersHorizontal } from 'lucide-react'
import { getNightInsights, NightInsights, PoRef, Steps } from '../../api/analytics'
import {
  DATA_GAP_FIX, DEEP_HIDDEN_STORE_KEY, DEEP_PRESETS, DEEP_SECTIONS, DeepCardKey, OPEN_STAGE_ORDER, WEEKDAY_LABEL, WEEKDAY_NAME,
} from '../../constants/analytics'
import { Pop, usePopover } from '../../components/pickers'
import { Card, PillToggle } from '../../components/ui'
import { ErrorNote } from '../../components/ErrorNote'
import { count, short } from './format'
import { Loading } from './shared'
import { B, Chips, InsightCard, RankBars, Section, SkuList, Spark } from './Insights'

/*
 * Operations Analytics -> Deep dive (2026-12-15, user: "deep overview, heavy calculations with all the channels at a
 * higher level, what is happening in the POs activity, useful for business improvement"). Everything here is worked out
 * by the server ONCE A NIGHT (modules/analytics/night.ts, ~2 am) from all of PO Overview and read as stored: opening the
 * page runs no PO query. Not changed by the page filters. Same card style as Insights: label, one plain sentence, the
 * picture, what to do.
 */

const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const dayText = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const pct = (p: number | null) => (p === null ? 'new' : `${p >= 0 ? '+' : ''}${Math.round(p)}%`)
const gapText = (d: number | null) => (d === null ? '—' : d <= 1.2 ? 'every day' : `every ${Math.round(d)} days`)
const days = (d: number | null) => (d === null ? '—' : d === 0 ? 'same day' : `${d} day${d === 1 ? '' : 's'}`)
const tooltipStyle = { background: 'var(--color-surface)', border: '1px solid var(--color-line)', borderRadius: 8, fontSize: 12, color: 'var(--color-ink-900)' }
const primary = () => getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() || '#4f46e5'

function Table({ head, rows, right = [] }: { head: string[]; rows: ReactNode[][]; right?: number[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[12px]">
        <thead className="text-left text-[11px] text-ink-400">
          <tr>{head.map((h, i) => <th key={h} className={`pb-1.5 pr-3 font-normal ${right.includes(i) ? 'text-right' : ''}`}>{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, k) => (
            <tr key={k} className="transition-colors hover:bg-alt">
              {r.map((c, i) => <td key={head[i]} className={`py-1.5 pr-3 ${i === 0 ? 'font-medium text-ink-900' : 'text-ink-600'} ${right.includes(i) ? 'tnum text-right' : ''}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PoList({ pos, daysLabel }: { pos: PoRef[]; daysLabel: string }) {
  if (!pos.length) return <div className="py-2 text-[12px] text-ink-400">None</div>
  return <Table head={['PO', 'Channel', daysLabel, 'PO value']} right={[2, 3]} rows={pos.map((p) => [p.poNumber, p.channel, p.days ?? '—', short(p.value)])} />
}

// ---- A. How POs move -----------------------------------------------------------------------------------------------
function JourneyCard({ j }: { j: NightInsights['journey'] }) {
  const [by, setBy] = useState<'channel' | 'warehouse'>('channel')
  const o = j.overall
  const steps: { label: string; d: number | null }[] = [
    { label: 'PO date → Ready to ship', d: o.poToRts }, { label: 'Ready to ship → Dispatched', d: o.rtsToDispatch },
    { label: 'Dispatched → Invoiced', d: o.dispatchToInvoice }, { label: 'Dispatched → Delivered', d: o.dispatchToDelivery },
  ]
  const longest = steps.filter((s) => s.d !== null).sort((a, b) => (b.d ?? 0) - (a.d ?? 0))[0]
  const rows: (Steps & { name: string })[] = by === 'channel' ? j.byChannel.map((r) => ({ ...r, name: r.channel })) : j.byWarehouse.map((r) => ({ ...r, name: r.facility }))
  const slowest = [...rows].filter((r) => r.poToDispatch !== null).sort((a, b) => (b.poToDispatch ?? 0) - (a.poToDispatch ?? 0))[0]
  return (
    <InsightCard label={`A1 · The PO journey · ${count(o.pos)} dispatched POs, usual (middle) days`}
      headline={o.poToDispatch !== null ? <>A PO usually goes out <B>{days(o.poToDispatch)}</B> after its PO date{longest ? <>; the longest wait is <B>{longest.label.toLowerCase()}</B> ({days(longest.d)})</> : ''}.</> : 'No dispatched POs with dates yet.'}
      hint={slowest && slowest.poToDispatch !== null && o.poToDispatch !== null && slowest.poToDispatch > o.poToDispatch ? `${slowest.name} is the slowest (${days(slowest.poToDispatch)} to dispatch): look at what holds its POs before ready to ship.` : undefined}>
      <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
        {['PO date', 'Ready to ship', 'Dispatched', 'Invoiced'].map((s, i, a) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className="rounded-full bg-alt px-2.5 py-1 font-medium text-ink-900">{s}</span>
            {i < a.length - 1 && <span className="inline-flex items-center gap-1 text-ink-400"><ArrowRight className="size-3.5" />{days([o.poToRts, o.rtsToDispatch, o.dispatchToInvoice][i])}</span>}
          </span>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <span className="text-[11.5px] text-ink-400">By {by}</span>
        <PillToggle value={by} onChange={setBy} options={[{ key: 'channel' as const, label: 'Channels' }, { key: 'warehouse' as const, label: 'Warehouses' }]} />
      </div>
      <div className="mt-2">
        <Table head={[by === 'channel' ? 'Channel' : 'Warehouse', 'POs', 'PO → RTS', 'RTS → dispatch', 'PO → dispatch', 'Dispatch → invoice']} right={[1, 2, 3, 4, 5]}
          rows={rows.map((r) => [r.name, count(r.pos), days(r.poToRts), days(r.rtsToDispatch), days(r.poToDispatch), days(r.dispatchToInvoice)])} />
      </div>
    </InsightCard>
  )
}

function DeadlineCard({ d }: { d: NightInsights['deadlines'] }) {
  return (
    <InsightCard label="A2 · Dispatched before the PO expired"
      headline={d.checked ? <><B>{d.onTimePct}%</B> of POs went out before their expiry date{d.late ? <>; {count(d.late)} went late (<span className="text-crit">{short(d.lateValue)}</span>)</> : ''}.{d.pastExpiryOpen ? <> <span className="text-crit">{count(d.pastExpiryOpen)}</span> open POs ({short(d.pastExpiryValue)}) are already past expiry.</> : ''}</> : 'No dispatched POs with an expiry date yet.'}
      hint={d.pastExpiryOpen ? 'Expired open POs are likely lost: dispatch with a new appointment or close them (Data gaps below lists them).' : d.apptChecked ? `Appointments kept: ${count(d.apptKept)} of ${count(d.apptChecked)} dispatched by the appointment date.` : undefined}>
      <RankBars tone="crit" rows={d.byChannel.slice(0, 8).map((c) => ({
        key: c.channel, label: c.channel, sub: c.checked ? `${c.onTimePct}% on time` : null, value: c.lateValue + c.pastExpiryValue,
        text: `${short(c.lateValue + c.pastExpiryValue)}${c.pastExpiryOpen ? ` · ${count(c.pastExpiryOpen)} expired open` : ''}`,
      }))} />
    </InsightCard>
  )
}

function AppointmentCard({ a }: { a: NightInsights['appointments'] }) {
  const share = a.pos ? Math.round((a.rescheduled / a.pos) * 100) : 0
  return (
    <InsightCard label="A3 · Appointments"
      headline={a.pos ? <><B>{count(a.rescheduled)}</B> of {count(a.pos)} appointments were moved ({share}%){a.medianDaysPushed !== null ? <>, usually by <B>{days(a.medianDaysPushed)}</B></> : ''}.</> : 'No appointments in this period.'}
      hint={a.byChannel[0]?.rescheduled ? `${a.byChannel[0].channel} moves the most appointments: ask COPT why (slot not given, stock not ready, truck late?).` : undefined}>
      <RankBars rows={a.byChannel.slice(0, 8).map((c) => ({ key: c.channel, label: c.channel, sub: `${count(c.pos)} appointments`, value: c.rescheduled, text: `${count(c.rescheduled)} moved${c.medianDaysPushed !== null ? ` · ${days(c.medianDaysPushed)}` : ''}` }))} />
    </InsightCard>
  )
}

function OpenCard({ o }: { o: NightInsights['open'] }) {
  const buckets = o.buckets.map((b) => b.label)
  const cell = (stage: string, bucket: string) => o.grid.find((g) => g.stage === stage && g.bucket === bucket) ?? { pos: 0, value: 0 }
  const max = Math.max(1, ...o.grid.map((g) => g.value))
  const old = o.buckets[o.buckets.length - 1]
  const topStage = [...o.byStage].sort((a, b) => b.value - a.value)[0]
  return (
    <InsightCard label="A4 · Open POs today, by age and stage"
      headline={o.pos ? <><B>{short(o.value)}</B> sits in {count(o.pos)} open POs{old?.pos ? <>; <span className="text-crit">{count(old.pos)}</span> are older than {old.label.replace('+ days', '')} days</> : ''}{topStage?.pos ? <>, most at <B>{topStage.stage.toLowerCase()}</B></> : ''}.</> : 'No open POs. Everything is dispatched.'}
      hint={topStage?.pos ? (topStage.stage === OPEN_STAGE_ORDER[0] ? 'Most open value is not in Uniware yet: create / upload these sale orders first.' : `Most open value is at "${topStage.stage}": that is where to push.`) : undefined}>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-[11.5px]">
          <thead><tr><th />{buckets.map((b) => <th key={b} className="px-1 text-center font-normal text-ink-400">{b}</th>)}</tr></thead>
          <tbody>
            {OPEN_STAGE_ORDER.map((stage) => (
              <tr key={stage}>
                <td className="max-w-[150px] truncate pr-2 text-ink-900">{stage}</td>
                {buckets.map((b) => {
                  const c = cell(stage, b)
                  const a = c.value / max
                  return (
                    <td key={b} title={`${stage} · ${b}: ${count(c.pos)} POs, ${short(c.value)}`}
                      className={`tnum h-9 min-w-[70px] rounded-md text-center transition-colors duration-300 ${a > 0.55 ? 'text-white' : 'text-ink-900'}`}
                      style={{ background: c.pos ? `color-mix(in srgb, var(--color-crit) ${Math.round(10 + a * 80)}%, var(--color-surface))` : 'var(--color-alt)' }}>
                      {c.pos ? <><div className="font-medium">{count(c.pos)}</div><div className="text-[10px] opacity-80">{short(c.value)}</div></> : '—'}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {o.oldest.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-[11.5px] text-ink-400">Oldest open POs</div>
          <Table head={['PO', 'Channel', 'Stage', 'Age (days)', 'PO value']} right={[3, 4]} rows={o.oldest.map((p) => [p.poNumber, p.channel, p.stage, p.days ?? '—', short(p.value)])} />
        </div>
      )}
    </InsightCard>
  )
}

// ---- B. Money ------------------------------------------------------------------------------------------------------
function InvoiceCard({ m }: { m: NightInsights['money'] }) {
  return (
    <InsightCard label="B5 · Invoiced vs ordered"
      headline={m.invoicedPos ? <>Invoices cover <B>{m.invoicedPct}%</B> of what was ordered on invoiced POs; <span className="text-crit">{short(m.shortValue)}</span> ordered was not invoiced.</> : 'No invoiced POs yet.'}
      hint={m.fill.pct !== null ? `Units dispatched vs ordered: ${m.fill.pct}% (from ${count(m.fill.pos)} POs that have dispatched quantities).` : 'Units dispatched vs ordered: comes once dispatched quantities are filled on POs.'}>
      <RankBars tone="crit" rows={m.byChannel.slice(0, 8).map((c) => ({ key: c.channel, label: c.channel, sub: `${c.orderedValue ? Math.round((c.invoicedValue / c.orderedValue) * 100) : 0}% invoiced`, value: c.shortValue, text: `${short(c.shortValue)} short` }))} />
      {m.closed.length > 0 && <p className="mt-3 text-[12px] text-ink-600">Closed with a reason: {m.closed.map((c, i) => <span key={c.reason}>{i ? ', ' : ''}<span className="font-medium text-ink-900">{c.reason.replace(/_/g, ' ')}</span> {count(c.pos)} ({short(c.value)})</span>)}</p>}
    </InsightCard>
  )
}

function CancelCard({ c }: { c: NightInsights['money']['cancelled'] }) {
  const top = c.reasons[0]
  return (
    <InsightCard label="B6 · Cancelled POs"
      headline={c.pos ? <><B>{short(c.value)}</B> of POs were cancelled ({c.share}% of PO value, {count(c.pos)} POs){top ? <>; mostly <B>{top.reason.replace(/_/g, ' ').toLowerCase()}</B></> : ''}.</> : 'No cancelled POs.'}
      hint={c.byChannel[0] ? `${c.byChannel[0].channel} cancels the most value: check stock, deadlines and appointments with them.` : undefined}>
      <RankBars tone="crit" rows={c.byMonth.map((x) => ({ key: x.month, label: monthLabel(x.month), value: x.value, text: `${short(x.value)} · ${count(x.pos)} POs` }))} />
      <div className="mt-3 flex flex-wrap gap-1.5 text-[11.5px]">
        {c.byChannel.slice(0, 6).map((x) => <span key={x.channel} className="rounded-full bg-alt px-2 py-0.5 text-ink-600">{x.channel} <span className="text-ink-900">{short(x.value)}</span></span>)}
      </div>
    </InsightCard>
  )
}

function InvoiceSpeedCard({ m }: { m: NightInsights['money'] }) {
  const rows = m.byChannel.filter((c) => c.poToInvoiceDays !== null).sort((a, b) => (b.poToInvoiceDays ?? 0) - (a.poToInvoiceDays ?? 0))
  return (
    <InsightCard label="B7 · PO date to invoice"
      headline={m.poToInvoiceDays !== null ? <>A PO is usually invoiced <B>{days(m.poToInvoiceDays)}</B> after its PO date.</> : 'No invoiced POs yet.'}
      hint={rows[0] && m.poToInvoiceDays !== null && (rows[0].poToInvoiceDays ?? 0) > m.poToInvoiceDays ? `${rows[0].channel} takes the longest (${days(rows[0].poToInvoiceDays)}): money comes in later from them.` : undefined}>
      <RankBars rows={rows.slice(0, 8).map((c) => ({ key: c.channel, label: c.channel, value: c.poToInvoiceDays ?? 0, text: days(c.poToInvoiceDays) }))} />
    </InsightCard>
  )
}

// ---- C. Channels and SKUs ------------------------------------------------------------------------------------------
type WeekdayRow = NightInsights['weekdays'][number]
function WeekdayChart({ data }: { data: WeekdayRow[] }) {
  const c = primary()
  const order = [1, 2, 3, 4, 5, 6, 0].map((d) => data.find((x) => x.day === d) ?? { day: d, pos: 0, value: 0 })
  const top = Math.max(...order.map((x) => x.pos))
  return (
    <ResponsiveContainer width="100%" height={170} debounce={40}>
      <BarChart data={order} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <XAxis dataKey="day" tickFormatter={(d: number) => WEEKDAY_LABEL[d]} tick={{ fontSize: 11, fill: 'var(--color-ink-400)' }} axisLine={false} tickLine={false} />
        <YAxis hide />
        <Tooltip cursor={{ fill: 'var(--color-alt)' }} contentStyle={tooltipStyle} labelFormatter={(d) => (typeof d === 'number' ? WEEKDAY_NAME[d] : '')}
          formatter={(_v, _n, item) => { const r = item.payload as WeekdayRow; return [`${count(r.pos)} POs · ${short(r.value)}`, 'Last 90 days'] }} />
        <Bar dataKey="pos" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false}>
          {order.map((x) => <Cell key={x.day} fill={c} fillOpacity={x.pos === top ? 1 : 0.4} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

function NewLostCard({ rows }: { rows: NightInsights['newLost'] }) {
  const [pick, setPick] = useState(rows[0]?.channel ?? '')
  const cur = rows.find((r) => r.channel === pick) ?? rows[0]
  const worst = [...rows].sort((a, b) => b.lostValue - a.lostValue)[0]
  const best = [...rows].sort((a, b) => b.newValue - a.newValue)[0]
  return (
    <InsightCard label="New and lost SKUs · last 30 days vs the 90 before"
      headline={rows.length ? (
        <>{worst?.lostCount ? <><B>{worst.channel}</B> stopped ordering {count(worst.lostCount)} SKU{worst.lostCount > 1 ? 's' : ''} ({short(worst.lostValue)} before)</> : 'No channel stopped ordering SKUs'}
          {best?.newCount ? <>; <B>{best.channel}</B> started {count(best.newCount)} new ({short(best.newValue)})</> : ''}.</>
      ) : 'No SKU came in or dropped out.'}
      hint={worst?.lostCount ? `Ask ${worst.channel} why these SKUs stopped: out of stock with us, delisted, or a price issue?` : undefined}>
      {cur && (
        <>
          <Chips items={rows.slice(0, 10).map((r) => r.channel)} value={cur.channel} onChange={setPick}
            badge={(c) => { const r = rows.find((x) => x.channel === c); return r ? `+${r.newCount} / −${r.lostCount}` : null }} />
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <div className="min-w-0"><div className="mb-1 flex items-center gap-1 text-[12px] font-semibold text-ok"><ArrowUpRight className="size-4" />New ({count(cur.newCount)})</div><SkuList skus={cur.newSkus} tone="ok" /></div>
            <div className="min-w-0"><div className="mb-1 flex items-center gap-1 text-[12px] font-semibold text-crit"><ArrowDownRight className="size-4" />Stopped ({count(cur.lostCount)})</div><SkuList skus={cur.lostSkus} tone="crit" /></div>
          </div>
        </>
      )}
    </InsightCard>
  )
}

function WhitespaceCard({ ws }: { ws: NightInsights['whitespace'] }) {
  const [pick, setPick] = useState(ws.channels[0]?.channel ?? '')
  const cur = ws.channels.find((c) => c.channel === pick) ?? ws.channels[0]
  const top = ws.channels[0]
  return (
    <InsightCard label={`Our top ${ws.topSkus.length} SKUs a channel does not order · last 90 days`}
      headline={top ? <><B>{top.channel}</B> did not order {top.missing.length} of our top {ws.topSkus.length} SKUs.</> : 'Every big channel orders all our top SKUs.'}
      hint={top ? `Sales / KAM: pitch these SKUs to ${top.channel}; they sell well on other channels.` : undefined}>
      {cur && (
        <>
          <Chips items={ws.channels.slice(0, 10).map((c) => c.channel)} value={cur.channel} onChange={setPick} badge={(c) => ws.channels.find((x) => x.channel === c)?.missing.length ?? null} />
          <div className="mt-3"><SkuList skus={cur.missing.slice(0, 8)} /></div>
        </>
      )}
    </InsightCard>
  )
}

function ChannelCards({ n }: { n: NightInsights }) {
  const quiet = n.rhythm.filter((r) => r.quiet)
  const topDay = [...n.weekdays].sort((a, b) => b.pos - a.pos)[0]
  const allPos = n.weekdays.reduce((t, w) => t + w.pos, 0)
  const conc = n.concentration[0]
  const behind = n.runRate.filter((r) => r.pct !== null && r.pct < 0).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0))[0]
  const ahead = n.runRate.filter((r) => r.pct !== null && r.pct > 0).sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0))[0]
  const projTotal = n.runRate.reduce((t, r) => t + r.projected, 0)
  const usualTotal = n.runRate.reduce((t, r) => t + r.usualMonth, 0)
  return (
    <>
        <Pick k="quiet">
        <InsightCard label="Channels that went quiet"
          headline={quiet.length ? <><B>{quiet.map((r) => r.channel).join(', ')}</B> {quiet.length > 1 ? 'have' : 'has'} not sent a PO for longer than usual.</> : 'Every channel is ordering at its usual pace.'}
          hint={quiet.length ? `Check with ${quiet[0].channel}: usually orders ${gapText(quiet[0].usualGapDays)}, last PO ${quiet[0].daysSince} days ago.` : undefined}>
          <Table head={['Channel', 'Usually orders', 'POs / week', 'Avg PO', 'Last PO']} right={[2, 3, 4]}
            rows={[...quiet, ...n.rhythm.filter((r) => !r.quiet)].slice(0, 10).map((r) => [
              r.quiet ? <span className="text-crit">{r.channel}</span> : r.channel, gapText(r.usualGapDays), r.posPerWeek, short(r.avgPoValue),
              <span key="d" className={r.quiet ? 'font-medium text-crit' : ''}>{r.daysSince === 0 ? 'that day' : `${r.daysSince} d ago`}</span>,
            ])} />
        </InsightCard>
        </Pick>
        <Pick k="pace">
        <InsightCard label={`This month so far vs the usual pace · ${monthLabel(n.windows.month)}`}
          headline={usualTotal ? <>At this pace the month ends near <B>{short(projTotal)}</B>, {projTotal >= usualTotal ? <span className="text-ok">{Math.round(((projTotal - usualTotal) / usualTotal) * 100)}% above</span> : <span className="text-crit">{Math.round(((usualTotal - projTotal) / usualTotal) * 100)}% below</span>} a usual month.</> : 'Not enough history yet.'}
          hint={behind ? `${behind.channel} is ${Math.abs(Math.round(behind.pct ?? 0))}% behind its usual pace${ahead ? `; ${ahead.channel} is ${Math.round(ahead.pct ?? 0)}% ahead` : ''}. A rough estimate from the last 3 full months.` : 'A rough estimate from the last 3 full months.'}>
          <RankBars rows={n.runRate.slice(0, 8).map((r) => ({ key: r.channel, label: r.channel, sub: `usual ${short(r.usualMonth)}`, value: r.projected, text: `${short(r.projected)} · ${pct(r.pct)}` }))} />
        </InsightCard>
        </Pick>
        <Pick k="newLost"><NewLostCard rows={n.newLost} /></Pick>
        <Pick k="whitespace"><WhitespaceCard ws={n.whitespace} /></Pick>
        <Pick k="steady">
        <InsightCard label="SKUs up or down 3 months in a row"
          headline={n.steady.growers.length || n.steady.fallers.length ? <><B>{count(n.steady.growers.length)}</B> SKU{n.steady.growers.length === 1 ? '' : 's'} grew 3 months in a row; <span className="text-crit">{count(n.steady.fallers.length)}</span> fell.</> : 'No SKU moved the same way 3 months in a row.'}
          hint={n.steady.fallers.length ? `Planning: watch ${n.steady.fallers[0].sku}, falling every month.` : n.steady.growers.length ? `Planning: keep stock ready for ${n.steady.growers[0].sku}.` : undefined}>
          <ul className="divide-y divide-line text-[12px]">
            {[...n.steady.growers.slice(0, 4).map((s) => ({ ...s, up: true })), ...n.steady.fallers.slice(0, 4).map((s) => ({ ...s, up: false }))].map((s) => (
              <li key={`${s.up ? 'g' : 'f'}${s.sku}`} className="flex items-center justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate" title={s.name ?? s.sku}><span className="font-medium text-ink-900">{s.sku}</span>{s.name && <span className="ml-1.5 text-ink-400">{s.name}</span>}</span>
                <Spark values={s.months} up={s.up} />
              </li>
            ))}
          </ul>
        </InsightCard>
        </Pick>
        <Pick k="concentration">
        <InsightCard label="Depends on a few SKUs · last 90 days"
          headline={conc ? <><B>{conc.channel}</B> gets {conc.topShare}% of its PO value from just {conc.top.length} SKUs.</> : 'Nothing here.'}
          hint={conc && conc.topShare >= 70 ? `If one of these runs out, ${conc.channel} orders drop a lot: keep them in stock first.` : undefined}>
          <RankBars rows={n.concentration.slice(0, 6).map((c) => ({ key: c.channel, label: c.channel, sub: `${count(c.skus)} SKUs`, value: c.topShare, text: `${c.topShare}%` }))} />
        </InsightCard>
        </Pick>
        <Pick k="weekdays">
        <InsightCard label="Which days POs arrive · last 90 days"
          headline={topDay && allPos ? <>Most POs come on <B>{WEEKDAY_NAME[topDay.day]}</B> ({Math.round((topDay.pos / allPos) * 100)}% of the week).</> : 'Nothing here.'}
          hint={topDay && allPos ? `Keep more people on PO review and packing on ${WEEKDAY_NAME[topDay.day]}s.` : undefined}>
          <WeekdayChart data={n.weekdays} />
        </InsightCard>
        </Pick>
    </>
  )
}

// ---- D. Team and data ----------------------------------------------------------------------------------------------
function TeamCard({ t }: { t: NightInsights['team'] }) {
  const peoplePct = t.total ? Math.round((t.people / t.total) * 100) : 0
  const busiest = [...t.byTeam].filter((x) => x.team !== 'other').sort((a, b) => b.perDay - a.perDay)[0]
  return (
    <InsightCard label="D8 · Who keeps PO Overview up to date · last 30 days"
      headline={t.total ? <><B>{count(t.total)}</B> updates ({count(Math.round(t.perDay))} a day): <B>{peoplePct}%</B> typed by people, the rest filled by the app and the Uniware sync.</> : 'No updates in the last 30 days.'}
      hint={busiest ? `${busiest.label} gets the most updates (${busiest.perDay} a day), mostly ${busiest.topFields.map((f) => f.field).slice(0, 2).join(' and ')}.` : undefined}>
      <Table head={['Team (whose columns)', 'By people', 'By the app / sync', 'A day', 'Most updated']} right={[1, 2, 3]}
        rows={t.byTeam.map((x) => [x.label, count(x.people), count(x.system), x.perDay, x.topFields.map((f) => f.field).join(', ') || '—'])} />
      {t.byDay.length > 1 && (
        <div className="mt-3">
          <ResponsiveContainer width="100%" height={150} debounce={40}>
            <BarChart data={t.byDay} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <XAxis dataKey="day" tickFormatter={(d: string) => dayText(d)} tick={{ fontSize: 10, fill: 'var(--color-ink-400)' }} axisLine={false} tickLine={false} minTickGap={16} />
              <YAxis hide />
              <Tooltip cursor={{ fill: 'var(--color-alt)' }} contentStyle={tooltipStyle} labelFormatter={(d) => (typeof d === 'string' ? dayText(d) : '')} />
              <Legend iconSize={8} wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="people" name="By people" stackId="a" fill="var(--color-viz-blue)" isAnimationActive={false} />
              <Bar dataKey="system" name="By the app / sync" stackId="a" fill="var(--color-viz-grey)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </InsightCard>
  )
}

function LateEntryCard({ rows }: { rows: NightInsights['team']['lateEntry'] }) {
  const worst = [...rows].sort((a, b) => b.latePct - a.latePct)[0]
  return (
    <InsightCard label="D8 · Dates typed late"
      headline={worst ? (worst.latePct ? <><B>{worst.latePct}%</B> of {worst.label.toLowerCase()}s were entered more than a day after they happened.</> : 'Dates are entered on time.') : 'No dates entered in the last 30 days.'}
      hint={worst?.latePct ? 'Late entries make the dashboards wrong for a while: fill dates the same day.' : undefined}>
      <RankBars tone="crit" rows={rows.map((r) => ({ key: r.field, label: r.label, sub: `${count(r.n)} entered`, value: r.latePct, text: `${r.latePct}% late · usually ${days(r.medianLagDays)}` }))} />
    </InsightCard>
  )
}

function GapsCard({ gaps }: { gaps: NightInsights['gaps'] }) {
  const withGaps = gaps.filter((g) => g.pos)
  const [pick, setPick] = useState(withGaps[0]?.type ?? '')
  const cur = withGaps.find((g) => g.type === pick) ?? withGaps[0]
  const total = withGaps.reduce((t, g) => t + g.pos, 0)
  return (
    <InsightCard label="D9 · Data gaps to fix"
      headline={total ? <><B>{count(total)}</B> PO entries are missing something{withGaps[0] ? <>; the biggest: <B>{withGaps.sort((a, b) => b.pos - a.pos)[0].type.toLowerCase()}</B> ({count(withGaps[0].pos)})</> : ''}.</> : 'No data gaps. Everything is filled.'}
      hint={cur ? DATA_GAP_FIX[cur.type] : undefined}>
      {cur && (
        <>
          <Chips items={withGaps.map((g) => g.type)} value={cur.type} onChange={setPick} badge={(t) => count(withGaps.find((g) => g.type === t)?.pos ?? 0)} />
          <p className="mt-3 text-[12px] text-ink-600">
            {count(cur.pos)} POs, {short(cur.value)}. Most in: {cur.byChannel.map((c, i) => <span key={c.channel}>{i ? ', ' : ''}<span className="font-medium text-ink-900">{c.channel}</span> {count(c.pos)}</span>)}
          </p>
          <div className="mt-2"><PoList pos={cur.top} daysLabel="Days" /></div>
        </>
      )}
    </InsightCard>
  )
}


// ---- what to show (2026-12-15, user: "filter what all to show ... hide option at every section") ---------------------
const ALL_CARDS: DeepCardKey[] = DEEP_SECTIONS.flatMap((x) => x.cards.map((c) => c.key))
const WIDE = new Set<DeepCardKey>(['groups', 'journey', 'open', 'gaps', 'newLost', 'whitespace'])
const readHidden = (): DeepCardKey[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(DEEP_HIDDEN_STORE_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((k): k is DeepCardKey => ALL_CARDS.includes(k as DeepCardKey)) : []
  } catch { return [] }
}
const saveHidden = (h: DeepCardKey[]) => { try { localStorage.setItem(DEEP_HIDDEN_STORE_KEY, JSON.stringify(h)) } catch { /* kept for this visit only */ } }
const ShowCtx = createContext<(k: DeepCardKey) => boolean>(() => true)
function Pick({ k, children }: { k: DeepCardKey; children: ReactNode }) {
  const show = useContext(ShowCtx)
  if (!show(k)) return null
  return <div className={`pf-fade-in min-w-0 ${WIDE.has(k) ? 'lg:col-span-full' : ''}`}>{children}</div>
}
const Grid = ({ children }: { children: ReactNode }) => <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">{children}</div>

function Box({ on, part }: { on: boolean; part?: boolean }) {
  return (
    <span className={`grid size-4 shrink-0 place-items-center rounded border transition-colors duration-150 ${on || part ? 'border-primary bg-primary text-white' : 'border-line bg-surface'}`}>
      {on ? <Check className="size-3" strokeWidth={3} /> : part ? <span className="h-0.5 w-2 rounded bg-white" /> : null}
    </span>
  )
}

function ShowMenu({ hidden, setHidden }: { hidden: DeepCardKey[]; setHidden: (h: DeepCardKey[]) => void }) {
  const p = usePopover()
  const shown = ALL_CARDS.length - hidden.length
  const toggle = (keys: DeepCardKey[], on: boolean) => setHidden(on ? hidden.filter((k) => !keys.includes(k)) : [...new Set([...hidden, ...keys])])
  const preset = DEEP_PRESETS.find((x) => (x.cards === null ? hidden.length === 0 : ALL_CARDS.filter((k) => !x.cards?.includes(k)).every((k) => hidden.includes(k)) && x.cards.every((k) => !hidden.includes(k))))
  return (
    <div ref={p.ref} className="relative">
      <button type="button" onClick={p.toggle}
        className="pf-press inline-flex h-8 items-center gap-1.5 rounded-[var(--radius)] border border-line bg-surface px-3 text-[12.5px] text-ink-900 hover:border-primary hover:text-primary">
        <SlidersHorizontal className="size-3.5" />Show: {preset ? preset.label : `${shown} of ${ALL_CARDS.length} cards`}
        <ChevronDown className={`size-3.5 transition-transform duration-200 ${p.open ? 'rotate-180' : ''}`} />
      </button>
      {p.open && (
        <Pop leaving={p.leaving} className="!left-auto right-0 max-h-[70vh] w-80 overflow-y-auto p-2">
          <div className="px-1 pb-1 text-[11px] text-ink-400">Quick views</div>
          <div className="flex flex-wrap gap-1.5 px-1 pb-2">
            {DEEP_PRESETS.map((x) => (
              <button key={x.key} type="button" onClick={() => setHidden(x.cards ? ALL_CARDS.filter((k) => !x.cards?.includes(k)) : [])}
                className={`rounded-full border px-2.5 py-1 text-[11.5px] transition-colors duration-150 ${preset?.key === x.key ? 'border-primary bg-primary text-white' : 'border-line text-ink-600 hover:border-primary hover:text-primary'}`}>
                {x.label}
              </button>
            ))}
          </div>
          <div className="my-1 h-px bg-line" />
          {DEEP_SECTIONS.map((sec) => {
            const keys = sec.cards.map((c) => c.key)
            const on = keys.filter((k) => !hidden.includes(k)).length
            return (
              <div key={sec.key} className="py-1">
                <button type="button" onClick={() => toggle(keys, on < keys.length)}
                  className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12.5px] font-medium text-ink-900 hover:bg-alt">
                  <Box on={on === keys.length} part={on > 0 && on < keys.length} />{sec.title}
                </button>
                {keys.length > 1 && sec.cards.map((c) => (
                  <button key={c.key} type="button" onClick={() => toggle([c.key], hidden.includes(c.key))}
                    className="ml-5 flex w-[calc(100%-1.25rem)] items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12px] text-ink-600 hover:bg-alt">
                    <Box on={!hidden.includes(c.key)} />{c.label}
                  </button>
                ))}
              </div>
            )
          })}
          <div className="mt-1 flex justify-between border-t border-line px-1 pt-2 text-[11.5px]">
            <span className="text-ink-400">Saved in this browser</span>
            <button type="button" onClick={() => setHidden([])} className="text-primary hover:underline">Show everything</button>
          </div>
        </Pop>
      )}
    </div>
  )
}

function HideButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title="Hide this section (bring it back from Show)"
      className="pf-press inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-ink-400 transition-colors hover:bg-alt hover:text-ink-900">
      <EyeOff className="size-3.5" />Hide
    </button>
  )
}

// ---- page ----------------------------------------------------------------------------------------------------------
function GroupsCard({ n }: { n: NightInsights }) {
  const open = n.groups.reduce((t, g) => t + g.openValue, 0)
  const openPos = n.groups.reduce((t, g) => t + g.open, 0)
  return (
    <InsightCard label={`At a glance · POs with a PO date since ${dayText(n.windows.journeyFrom)}, all groups`}
      headline={<><B>{short(open)}</B> is in {count(openPos)} open POs{n.deadlines.onTimePct !== null ? <>; <B>{n.deadlines.onTimePct}%</B> of dispatched POs went out before expiry</> : ''}; {n.money.cancelled.share}% of value was cancelled.</>}>
      <Table head={['PO group', 'POs', 'PO value', 'Dispatched', 'Open', 'Open value', 'Cancelled', 'On time']} right={[1, 2, 3, 4, 5, 6, 7]}
        rows={n.groups.map((g) => [g.group, count(g.pos), short(g.value), count(g.dispatched), count(g.open), short(g.openValue), count(g.cancelled), g.onTimePct === null ? '—' : `${g.onTimePct}%`])} />
    </InsightCard>
  )
}

export default function DeepDive() {
  const [hidden, setHiddenState] = useState<DeepCardKey[]>(readHidden)
  const setHidden = (h: DeepCardKey[]) => { setHiddenState(h); saveHidden(h) }
  const q = useQuery({ staleTime: 60 * 60_000, gcTime: 2 * 60 * 60_000, refetchOnWindowFocus: false, queryKey: ['analytics', 'night'], queryFn: ({ signal }) => getNightInsights(signal) })
  if (q.error) return <ErrorNote error={q.error} />
  if (!q.data) return <Card className="p-4"><Loading /></Card>
  const n = q.data.data
  const visible = (sec: string) => DEEP_SECTIONS.find((x) => x.key === sec)?.cards.some((c) => !hidden.includes(c.key)) ?? false
  const hideSection = (sec: string) => setHidden([...new Set([...hidden, ...(DEEP_SECTIONS.find((x) => x.key === sec)?.cards.map((c) => c.key) ?? [])])])
  const hiddenSections = DEEP_SECTIONS.filter((x) => !visible(x.key))
  if (!n) {
    return (
      <Card className="p-6 text-center text-[13px] text-ink-600">
        <Moon className="mx-auto mb-2 size-6 text-primary" />
        Nothing yet: the server works the Deep dive out once a night (around 2 am). Come back tomorrow morning.
        {q.data.error && <div className="mt-1 text-[12px] text-crit">Last night&apos;s run failed: {q.data.error}</div>}
      </Card>
    )
  }
  return (
    <div className="pf-fade-in space-y-6">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-[12px] text-ink-600">
        <Moon className="size-4 text-primary" />
        Worked out last night from all of PO Overview, up to <span className="font-medium text-ink-900">{dayText(n.asOf)}</span>. The filters do not change these numbers.
        {q.data.error && <span className="text-crit">Last night&apos;s run failed; showing the one before.</span>}
        <span className="ml-auto"><ShowMenu hidden={hidden} setHidden={setHidden} /></span>
      </div>
      <ShowCtx.Provider value={(k) => !hidden.includes(k)}>
        {visible('glance') && <Grid><Pick k="groups"><GroupsCard n={n} /></Pick></Grid>}
        {visible('a') && <Section title="A · How POs move" right={<HideButton onClick={() => hideSection('a')} />}>{() => (
          <Grid>
            <Pick k="journey"><JourneyCard j={n.journey} /></Pick>
            <Pick k="deadlines"><DeadlineCard d={n.deadlines} /></Pick>
            <Pick k="appointments"><AppointmentCard a={n.appointments} /></Pick>
            <Pick k="open"><OpenCard o={n.open} /></Pick>
          </Grid>
        )}</Section>}
        {visible('b') && <Section title="B · Money" right={<HideButton onClick={() => hideSection('b')} />}>{() => (
          <Grid>
            <Pick k="invoice"><InvoiceCard m={n.money} /></Pick>
            <Pick k="cancelled"><CancelCard c={n.money.cancelled} /></Pick>
            <Pick k="invoiceSpeed"><InvoiceSpeedCard m={n.money} /></Pick>
          </Grid>
        )}</Section>}
        {visible('c') && <Section title="C · Channels and SKUs" sub="Channel POs only (not D2C, Bulk or transfers)." right={<HideButton onClick={() => hideSection('c')} />}>{() => <Grid><ChannelCards n={n} /></Grid>}</Section>}
        {visible('d') && <Section title="D · Team and data" right={<HideButton onClick={() => hideSection('d')} />}>{() => (
          <Grid>
            <Pick k="team"><TeamCard t={n.team} /></Pick>
            <Pick k="lateEntry"><LateEntryCard rows={n.team.lateEntry} /></Pick>
            <Pick k="gaps"><GapsCard gaps={n.gaps} /></Pick>
          </Grid>
        )}</Section>}
        {hidden.length === ALL_CARDS.length && <Card className="p-6 text-center text-[13px] text-ink-600">Everything is hidden. Pick what to see from <span className="font-medium">Show</span> above.</Card>}
      </ShowCtx.Provider>
      {hiddenSections.length > 0 && hidden.length < ALL_CARDS.length && (
        <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-ink-400">
          Hidden:
          {hiddenSections.map((x) => (
            <button key={x.key} type="button" onClick={() => setHidden(hidden.filter((k) => !x.cards.some((c) => c.key === k)))}
              className="rounded-full border border-dashed border-line px-2.5 py-0.5 text-ink-600 transition-colors hover:border-primary hover:text-primary">
              {x.title} · show
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
