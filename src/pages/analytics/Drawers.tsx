import { ANALYTICS_STALE_MS } from '../../constants/analytics'
import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { BulkLine, BulkOrderRow, getBulkSummary, getPoList, PoListFilters, PoListRow } from '../../api/analytics'
import { UNIWARE_HOW, UNIWARE_HOWS } from '../../constants/analytics'
import { Drawer } from '../../components/ui'
import { ErrorNote } from '../../components/ErrorNote'
import { Col, count, dayLabel, inr, short } from './format'
import { BULK_STAGES, downloadBulk, downloadPoList, statusLabel, typeLabel } from './downloads'
import { Loading, Table } from './shared'

/* Analytics side panels (2026-12-15): the PO list (opened from the 'How it reached Uniware' ring) and Bulk orders. */

const howTone: Record<string, string> = {
  [UNIWARE_HOW.CREATED]: 'bg-primary-soft text-primary',
  [UNIWARE_HOW.UPLOADED]: 'bg-ok-soft text-ok',
  [UNIWARE_HOW.WAITING]: 'bg-warn-soft text-warn',
}
const Pill = ({ text, tone }: { text: string; tone?: string }) => (
  <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${tone ?? 'bg-alt text-ink-600'}`}>{text}</span>
)

const poCols: Col<PoListRow>[] = [
  { label: 'PO number', get: (r) => r.poNumber, kind: 'mono' },
  { label: 'PO date', get: (r) => r.poDate, render: (r) => (r.poDate ? dayLabel(r.poDate) : '—') },
  { label: 'Channel', get: (r) => r.channel },
  { label: 'Sale order', get: (r) => r.saleOrderCode, kind: 'mono' },
  { label: 'How', get: (r) => r.how, render: (r) => <Pill text={r.how} tone={howTone[r.how]} /> },
  { label: 'By', get: (r) => r.createdBy ?? r.uploadedBy ?? r.downloadedBy },
  { label: 'Qty', get: (r) => r.qty, kind: 'num' },
  { label: 'PO value', get: (r) => r.poValue, kind: 'money' },
]

const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" onClick={onClick}
    className={`rounded-full border px-3 py-1 text-[12px] transition-colors duration-150 ${on ? 'border-primary bg-primary-soft text-primary' : 'border-line text-ink-600 hover:border-ink-400'}`}>
    {children}
  </button>
)

export function PoListDrawer({ base, startHow, onClose }: { base: Omit<PoListFilters, 'how'>; startHow: string[]; onClose: () => void }) {
  const [how, setHow] = useState(startHow)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<unknown>(null)
  const f: PoListFilters = { ...base, how }
  const q = useQuery({ staleTime: ANALYTICS_STALE_MS, queryKey: ['analytics', 'po-list', f], queryFn: ({ signal }) => getPoList(f, signal), placeholderData: keepPreviousData })
  const byHow = q.data?.byHow ?? []
  const all = byHow.reduce((t, h) => t + h.pos, 0)
  const download = async () => {
    setBusy(true); setFailed(null)
    try { await downloadPoList(f, how.length === 1 ? `POs ${how[0]}` : 'PO list') } catch (err) { setFailed(err) } finally { setBusy(false) }
  }
  return (
    <Drawer open onClose={onClose} wide title="PO list" sub={`${dayLabel(base.from)} – ${dayLabel(base.to)} · how each PO reached Uniware`}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <Chip on={!how.length} onClick={() => setHow([])}>All · {count(all)}</Chip>
          {UNIWARE_HOWS.map((h) => (
            <Chip key={h} on={how.length === 1 && how[0] === h} onClick={() => setHow([h])}>{h} · {count(byHow.find((x) => x.how === h)?.pos ?? 0)}</Chip>
          ))}
        </div>
        {failed !== null && <ErrorNote error={failed} />}
        {q.error ? <ErrorNote error={q.error} /> : !q.data ? <Loading /> : (
          <>
            {q.data.truncated && <p className="text-[12px] text-warn">Showing the newest {count(q.data.rows.length)} POs; pick a shorter period to see all.</p>}
            <Table cols={poCols} rows={q.data.rows} rowKey={(r) => String(r.uid)} searchOf={(r) => `${r.poNumber ?? ''} ${r.saleOrderCode ?? ''} ${r.channel ?? ''}`}
              fileName="POs" empty="No POs here" onDownload={() => { void download() }} downloadBusy={busy}
              totals={['Total', null, null, null, null, null, q.data.rows.reduce((t, r) => t + r.qty, 0), q.data.rows.reduce((t, r) => t + r.poValue, 0)]} />
            <p className="text-[11px] text-ink-400">Excel = these POs + a Lines sheet (one row per SKU).</p>
          </>
        )}
      </div>
    </Drawer>
  )
}

const orderCols: Col<BulkOrderRow>[] = [
  { label: 'Order', get: (r) => r.poNumber, kind: 'mono' },
  { label: 'Type', get: (r) => typeLabel(r.type) },
  { label: 'Status', get: (r) => statusLabel(r.status) },
  { label: 'Placed', get: (r) => r.createdAt },
  { label: 'By', get: (r) => r.institution ?? r.orderedBy },
  { label: 'Sale order', get: (r) => r.saleOrderCode, kind: 'mono' },
  { label: 'Units', get: (r) => r.units, kind: 'num' },
  { label: 'Value', get: (r) => r.value, kind: 'money' },
]
const lineCols: Col<BulkLine>[] = [
  { label: 'SKU', get: (r) => r.pepCode, kind: 'mono' },
  { label: 'Product', get: (r) => r.productName },
  { label: 'MRP', get: (r) => r.mrp, kind: 'money' },
  { label: 'Qty', get: (r) => r.qty, kind: 'num' },
  { label: 'Unit price', get: (r) => r.unitPrice, kind: 'money' },
  { label: 'Total', get: (r) => r.lineTotal, kind: 'money' },
]

function OrderLines({ order, range, onBack }: { order: BulkOrderRow; range: { from: string; to: string }; onBack: () => void }) {
  const q = useQuery({ staleTime: ANALYTICS_STALE_MS, queryKey: ['analytics', 'bulk-order', order.id], queryFn: ({ signal }) => getBulkSummary({ ...range, type: [], id: order.id, lines: true }, signal) })
  const facts: [string, string | null][] = [
    ['Type', typeLabel(order.type)], ['Status', statusLabel(order.status)], ['Placed by', order.orderedBy], ['Institution', order.institution],
    ['City', order.city], ['Placed', order.createdAt], ['Sale order', order.saleOrderCode], ['Delivered', order.deliveredAt],
  ]
  return (
    <div className="pf-fade-in space-y-3">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-[12px] text-primary hover:underline"><ArrowLeft className="size-3.5" />All orders</button>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[14px] font-semibold text-ink-900">{order.poNumber}</span>
        <span className="tnum text-[12.5px] text-ink-600">{count(order.units)} units · {inr(order.value)}</span>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-md bg-alt p-3 text-[12.5px] sm:grid-cols-4">
        {facts.filter(([, v]) => v).map(([k, v]) => (<div key={k}><dt className="text-[10.5px] text-ink-400">{k}</dt><dd className="text-ink-900">{v}</dd></div>))}
      </dl>
      {q.error ? <ErrorNote error={q.error} /> : !q.data ? <Loading /> : (
        <Table cols={lineCols} rows={q.data.lines ?? []} rowKey={(r) => String(r.lineNo)} searchOf={(r) => `${r.pepCode} ${r.productName ?? ''}`} fileName={`${order.poNumber} lines`} empty="No lines" />
      )}
    </div>
  )
}

export function BulkDrawer({ range, startStage, onClose }: { range: { from: string; to: string }; startStage: string | null; onClose: () => void }) {
  const [stage, setStage] = useState(startStage)
  const [open, setOpen] = useState<BulkOrderRow | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<unknown>(null)
  const q = useQuery({ staleTime: ANALYTICS_STALE_MS, queryKey: ['analytics', 'bulk', { ...range, type: [] }], queryFn: ({ signal }) => getBulkSummary({ ...range, type: [] }, signal) })
  const orders = q.data?.orders ?? []
  const statuses = BULK_STAGES.find((s) => s.key === stage)?.statuses
  const rows = statuses ? orders.filter((o) => statuses.includes(o.status)) : orders
  const download = async () => {
    setBusy(true); setFailed(null)
    try { await downloadBulk(range) } catch (err) { setFailed(err) } finally { setBusy(false) }
  }
  return (
    <Drawer open onClose={onClose} wide title="Bulk orders" sub={`Placed ${dayLabel(range.from)} – ${dayLabel(range.to)}`}>
      <div className="space-y-3">
        {open ? <OrderLines order={open} range={range} onBack={() => setOpen(null)} /> : (
          <>
            <div className="flex flex-wrap gap-1.5">
              <Chip on={!stage} onClick={() => setStage(null)}>All · {count(orders.length)}</Chip>
              {BULK_STAGES.map((s) => (
                <Chip key={s.key} on={stage === s.key} onClick={() => setStage(s.key)}>{s.label} · {count(orders.filter((o) => s.statuses.includes(o.status)).length)}</Chip>
              ))}
            </div>
            {failed !== null && <ErrorNote error={failed} />}
            {q.error ? <ErrorNote error={q.error} /> : !q.data ? <Loading /> : (
              <Table cols={orderCols} rows={rows} rowKey={(r) => String(r.id)} onRowClick={setOpen}
                searchOf={(r) => `${r.poNumber} ${r.orderedBy} ${r.institution ?? ''} ${r.saleOrderCode ?? ''}`}
                totals={['Total', null, null, null, null, null, rows.reduce((t, r) => t + r.units, 0), rows.reduce((t, r) => t + r.value, 0)]}
                fileName="Bulk orders" empty="No orders here" onDownload={() => { void download() }} downloadBusy={busy} />
            )}
            <p className="text-[11px] text-ink-400">Click an order to see its lines · Excel = every order of the period + a Lines sheet · {short(q.data?.totals.value ?? 0)} in all</p>
          </>
        )}
      </div>
    </Drawer>
  )
}
