import { useEffect, useState, type ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { Badge, Card, Drawer, PageTitle, PillToggle } from '../../components/ui'
import { ErrorNote } from '../../components/ErrorNote'
import { getRepunchExplorer, getRepunchOrder, type RepunchRow } from '../../api/d2cRepunch'
import { REPUNCH_PAGE_SIZE, REPUNCH_PAGES, REPUNCH_READ_TEXT as T, REPUNCH_STALE_MS, REPUNCH_STATUS, REPUNCH_TABS } from '../../constants/d2cRepunch'
import { PATHS } from '../../constants/pages'
import { oneOf, useUrlParam } from '../../lib/urlState'
import { count, inr } from '../analytics/format'
import { Loading } from '../analytics/shared'
import { Empty, FilterBar } from './shared'
import { useRepunchFilters, useRepunchMeta } from './repunchState'
import BulkLookup from './BulkLookup'

/*
 * D2C Repunching > Explorer & Lookup (2026-12-17, port of his explorer + order lookup). Explorer = every repunch row,
 * filters / search / sort, server paging; click a row = that order's whole story. Order lookup = type a display order
 * code: its repunches, every shipment (original + repunch), the old sheet's entries and the console's attempts
 * (also the skipped ones Uniware never saw). Read only.
 */

type Tab = (typeof REPUNCH_TABS.EXPLORER)[number]['key']
const TABS = REPUNCH_TABS.EXPLORER.map((t) => t.key)
type V = string | number | null | undefined
const day = (v: V) => (v ? String(v).slice(0, 16).replace('T', ' ') : '—')
const txt = (v: V) => (v === null || v === undefined || v === '' ? '—' : String(v))

const statusTone = (s: V) => (s === REPUNCH_STATUS.DELIVERED ? 'ok' : s === REPUNCH_STATUS.RTO ? 'crit' : s ? 'info' : 'neutral')
const outcomeTone = (o: V) => (o === 'SUCCESS' ? 'ok' : String(o ?? '').startsWith('SKIPPED') ? 'warn' : o ? 'crit' : 'neutral')

const COLS: { key: string; label: string; sort?: string; render: (r: RepunchRow) => ReactNode }[] = [
  { key: 'created', label: 'Repunched', sort: 'created_at', render: (r) => <span className="tnum">{day(r.created_at)}</span> },
  { key: 'doc', label: 'Display code', sort: 'display_order_code', render: (r) => <span className="font-mono">{r.display_order_code}</span> },
  { key: 'soc', label: 'Sale order', render: (r) => <span className="font-mono">{r.sale_order_code}</span> },
  { key: 'channel', label: 'Channel', sort: 'channel', render: (r) => txt(r.channel) },
  { key: 'reason', label: 'Reason', sort: 'reason', render: (r) => txt(r.reason) },
  { key: 'req', label: 'Requested by', sort: 'requested_by', render: (r) => txt(r.requested_by) },
  { key: 'orig', label: 'Original did', render: (r) => (r.orig_status ? <Badge tone={statusTone(r.orig_status)}>{r.orig_status}</Badge> : '—') },
  { key: 'courier', label: 'Courier', sort: 'rp_courier_group', render: (r) => txt(r.rp_courier_group) },
  { key: 'status', label: 'Repunch did', sort: 'rp_status', render: (r) => (r.rp_status ? <Badge tone={statusTone(r.rp_status)}>{r.rp_status}</Badge> : <span className="text-ink-400">no AWB</span>) },
  { key: 'value', label: 'Value', sort: 'value', render: (r) => (r.value === null ? '—' : <span className="tnum">{inr(Number(r.value))}</span>) },
]

function Explorer({ onOpen }: { onOpen: (code: string) => void }) {
  const f = useRepunchFilters()
  const meta = useRepunchMeta()
  const [search, setSearch] = useState('')
  const [typed, setTyped] = useState('')
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<{ col: string; desc: boolean }>({ col: 'created_at', desc: true })
  useEffect(() => { const id = setTimeout(() => { setSearch(typed.trim()); setPage(1) }, 350); return () => clearTimeout(id) }, [typed])
  useEffect(() => { setPage(1) }, [f.filters.from, f.filters.to, f.filters.values])
  const q = useQuery({
    staleTime: REPUNCH_STALE_MS, placeholderData: keepPreviousData,
    queryKey: ['d2c-repunch', 'explorer', f.filters, search, page, sort],
    queryFn: ({ signal }) => getRepunchExplorer(f.filters, { search: search || undefined, page, size: REPUNCH_PAGE_SIZE, sort: sort.col, desc: sort.desc }, signal),
  })
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / REPUNCH_PAGE_SIZE)) : 1
  return (
    <div className="pf-fade-in space-y-4">
      <FilterBar f={f} meta={meta.data} />
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <label className="relative w-80 max-w-full">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-400" />
            <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={80} placeholder="Display / sale order code, AWB, original sale order"
              className="h-8 w-full rounded-md border border-line bg-surface pl-8 pr-2 text-[12.5px] text-ink-900 outline-none focus:border-primary" />
          </label>
          <span className="text-[11.5px] text-ink-400">{q.data ? `${count(q.data.total)} repunches · click a row for the whole story` : ''}{q.isFetching ? ' · updating…' : ''}</span>
        </div>
        {q.error ? <ErrorNote error={q.error} /> : !q.data ? <Loading /> : !q.data.rows.length ? <Empty>{q.data.total || f.active || search ? 'No repunch matches' : T.EMPTY}</Empty> : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead><tr className="text-left text-ink-400">
                  {COLS.map((c) => (
                    <th key={c.key} className="whitespace-nowrap px-2 py-1.5 font-medium">
                      {c.sort ? (
                        <button type="button" className="hover:text-ink-900" onClick={() => setSort((s) => ({ col: c.sort ?? s.col, desc: s.col === c.sort ? !s.desc : true }))}>
                          {c.label}{sort.col === c.sort ? (sort.desc ? ' ↓' : ' ↑') : ''}
                        </button>
                      ) : c.label}
                    </th>
                  ))}
                </tr></thead>
                <tbody>{q.data.rows.map((r) => (
                  <tr key={r.sale_order_code} onClick={() => onOpen(r.display_order_code)} className="cursor-pointer border-t border-line hover:bg-primary-soft/40">
                    {COLS.map((c) => <td key={c.key} className="whitespace-nowrap px-2 py-1.5 text-ink-900">{c.render(r)}</td>)}
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="mt-3 flex items-center justify-end gap-2 text-[12px] text-ink-500">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded border border-line px-2 py-0.5 disabled:opacity-40">Previous</button>
              <span className="tnum">Page {page} of {pages}</span>
              <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="rounded border border-line px-2 py-0.5 disabled:opacity-40">Next</button>
            </div>
          </>
        )}
      </Card>
    </div>
  )
}

function Section({ title, n, children }: { title: string; n: number; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="text-[12.5px] font-semibold text-ink-900">{title} <span className="font-normal text-ink-400">({n})</span></div>
      {n ? children : <div className="text-[12px] text-ink-400">None</div>}
    </div>
  )
}

function MiniTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-line">
      <table className="w-full text-[12px]">
        <thead><tr className="bg-slate-50 text-left text-ink-400 dark:bg-transparent">{head.map((h) => <th key={h} className="whitespace-nowrap px-2 py-1.5 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, j) => <td key={j} className="whitespace-nowrap px-2 py-1.5 text-ink-900">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

/** The whole story of one display order code. */
function OrderStory({ code }: { code: string }) {
  const q = useQuery({ staleTime: REPUNCH_STALE_MS, queryKey: ['d2c-repunch', 'order', code], queryFn: ({ signal }) => getRepunchOrder(code, signal), retry: false })
  if (q.error) return (q.error as { code?: string }).code === 'D2C_REPUNCH_ORDER_NOT_FOUND' ? <Empty>{T.NOT_FOUND(code)}</Empty> : <ErrorNote error={q.error} />
  if (!q.data) return <Loading />
  const o = q.data
  return (
    <div className="space-y-5">
      <Section title="Repunches" n={o.repunches.length}>
        <MiniTable head={['Sale order', 'Channel', 'Repunched', 'Reason', 'Requested by', 'Courier', 'Status', 'Delivered', 'Via']}
          rows={o.repunches.map((r) => [<span key="s" className="font-mono">{r.sale_order_code}</span>, txt(r.channel), day(r.created_at), txt(r.reason), txt(r.requested_by),
            txt(r.rp_courier_group), r.rp_status ? <Badge key="b" tone={statusTone(r.rp_status)}>{r.rp_status}</Badge> : 'no AWB', day(r.rp_delivered), T.SOURCE[String(r.source)] ?? txt(r.source)])} />
      </Section>
      <Section title="Shipments (original and repunch)" n={o.shipments.length}>
        <MiniTable head={['AWB', 'Sale order', 'Channel', 'Courier', 'Status', 'Ordered', 'Dispatched', 'Delivered', 'NDR reason']}
          rows={o.shipments.map((s) => [<span key="a" className="font-mono">{txt(s.awb)}</span>, <span key="s" className="font-mono">{txt(s.sale_order_code)}</span>, txt(s.channel),
            txt(s.courier_group), s.final_status ? <Badge key="b" tone={statusTone(s.final_status)}>{s.final_status}</Badge> : '—', day(s.order_date), day(s.dispatch_date), day(s.delivery_time), txt(s.ndr_reason)])} />
      </Section>
      <Section title="Repunch console attempts" n={o.attempts.length}>
        <MiniTable head={['When', 'Outcome', 'New code', 'From → to', 'Reason', 'By', 'Detail']}
          rows={o.attempts.map((a) => [day(a.requested_at), <Badge key="b" tone={outcomeTone(a.outcome)}>{txt(a.outcome)}</Badge>, <span key="n" className="font-mono">{txt(a.new_so_code)}</span>,
            `${txt(a.channel_from)} → ${txt(a.channel_to)}`, txt(a.reason), txt(a.requested_by), <span key="d" className="text-ink-500">{txt(a.outcome_detail)}</span>])} />
      </Section>
      <Section title="Old repunch sheet" n={o.sheet.length}>
        <MiniTable head={['Date', 'Outcome', 'Reason', 'By', 'Detail']}
          rows={o.sheet.map((s) => [txt(s.requested_on ?? s.raw_date), <Badge key="b" tone={outcomeTone(s.outcome)}>{txt(s.outcome)}</Badge>, txt(s.reason), txt(s.requested_by), <span key="d" className="text-ink-500">{txt(s.status_detail)}</span>])} />
      </Section>
    </div>
  )
}

function Lookup({ start, onOpen }: { start: string; onOpen: (code: string) => void }) {
  const [typed, setTyped] = useState(start)
  const [code, setCode] = useState(start)
  return (
    <div className="pf-fade-in space-y-4">
      <Card className="p-4">
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); setCode(typed.trim()) }}>
          <label className="relative w-80 max-w-full">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-400" />
            <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={80} placeholder="Display order code" autoFocus
              className="h-8 w-full rounded-md border border-line bg-surface pl-8 pr-2 font-mono text-[12.5px] text-ink-900 outline-none focus:border-primary" />
          </label>
          <button type="submit" className="h-8 rounded-md bg-primary px-3 text-[12.5px] font-medium text-white">Look up</button>
          <span className="text-[11.5px] text-ink-400">{T.LOOKUP_HINT}</span>
        </form>
      </Card>
      {code && <Card className="p-4"><OrderStory key={code} code={code} /></Card>}
      <BulkLookup onOpen={onOpen} />
    </div>
  )
}

export default function RepunchExplorer() {
  const [tab, setTab] = useUrlParam<Tab>(PATHS.REPUNCH_EXPLORER, 'tab', oneOf(TABS), 'explorer')
  const [open, setOpen] = useState<string | null>(null)
  const page = REPUNCH_PAGES.EXPLORER
  return (
    <div className="space-y-4">
      <PageTitle title={page.title} sub="Every repunch row, and the whole story of one order"
        right={<PillToggle value={tab} onChange={setTab} options={[...REPUNCH_TABS.EXPLORER]} />} />
      {tab === 'explorer' ? <Explorer onOpen={setOpen} /> : <Lookup start="" onOpen={setOpen} />}
      <Drawer open={!!open} onClose={() => setOpen(null)} title={<span className="font-mono">{open}</span>} sub="Repunches, shipments and history" wide>
        {open && <OrderStory key={open} code={open} />}
      </Drawer>
    </div>
  )
}
