import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Inbox, RefreshCw, Send } from 'lucide-react'
import { getOpwMfgRequests, replyOpwMfgRequest, sendOpwPlanningNow, type OpwMfgRequest } from '../../api/poWorking'
import { Button, Modal } from '../../components/ui'
import { DataGrid, exportRowsExcel, inputCls } from '../../components/kit'
import { OPW_PLANNING_TEXT as T } from '../../constants/poWorking'
import { errorText } from '../../lib/friendlyError'
import type { ColKind } from '../../lib/ops'
import { OPW_KEYS, useCanEditOpw } from '../../lib/opwFinal'
import { planningBadge, planningState, type PlanningState } from '../../lib/opwPlanning'
import { istDateTime } from '../../lib/time'
import { OpwBadge as Badge, OpwChipRow, OpwEmpty, OpwFade, OpwHelp, OpwLoading, OpwNote, OpwSummary } from './OpwUi'

/*
 * Open PO Working > Planning requests (2026-12-17, user): the planning team's page (the link in their email). Every
 * request planners made from the SKU short tab: SKU, qty, needed by, warehouse, who asked, emailed or not, and the
 * planning answer. Editors answer (planned day + qty, or cannot) -> the engine counts it; the asker hears it in the bell.
 * 'Email now' sends the requests not emailed yet to the planning team (settings: Users & Roles > Settings > Open PO
 * Working).
 */

const KEY = ['po-working', 'planning-requests']
const num = (v: number) => v.toLocaleString('en-IN')
const fmtShort = (d: string | null | undefined) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—')
const FILTERS = ['open', 'planned', 'cannot', 'cancelled', 'all'] as const
type Filter = (typeof FILTERS)[number]

type Row = OpwMfgRequest & { state: PlanningState; answerText: string; mailedText: string; product: string; asked: string; neededText: string }

export default function OpwPlanning() {
  const qc = useQueryClient()
  const canEdit = useCanEditOpw()
  const q = useQuery({ queryKey: KEY, queryFn: ({ signal }) => getOpwMfgRequests({}, signal) })
  const [filter, setFilter] = useState<Filter>('open')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<Row | null>(null)
  const [note, setNote] = useState<{ tone: 'ok' | 'crit'; text: string } | null>(null)
  const [sending, setSending] = useState(false)

  const all: Row[] = useMemo(() => (q.data?.requests ?? []).map((r) => ({
    ...r, state: planningState(r), answerText: planningBadge(r).text, product: r.productName ?? '',
    mailedText: r.status === 'cancelled' ? '—' : r.mailedAt ? T.MAILED(istDateTime(r.mailedAt)) : T.NOT_MAILED,
    asked: `${r.byEmail ?? '—'} · ${istDateTime(String(r.createdAt))}`, neededText: fmtShort(r.neededBy),
  })), [q.data])
  const needle = search.trim().toLowerCase()
  const searched = all.filter((r) => !needle || [r.sku, r.product, r.warehouse].some((v) => v.toLowerCase().includes(needle)))
  const rows = filter === 'all' ? searched : searched.filter((r) => r.state === filter)
  const count = (f: Filter) => (f === 'all' ? searched.length : searched.filter((r) => r.state === f).length)
  const waiting = all.filter((r) => r.status !== 'cancelled' && !r.mailedAt).length
  const refresh = () => { void qc.invalidateQueries({ queryKey: KEY }); void qc.invalidateQueries({ queryKey: ['po-working', 'mfg-requests'] }); void qc.invalidateQueries({ queryKey: OPW_KEYS.OPEN }) }

  const sendNow = () => {
    setSending(true); setNote(null)
    sendOpwPlanningNow()
      .then((r) => { setNote({ tone: 'ok', text: T.SENT(r.sent, num(r.units)) }); refresh() })
      .catch((e: unknown) => setNote({ tone: 'crit', text: errorText(e) }))
      .finally(() => setSending(false))
  }

  if (q.error) return <OpwNote tone="crit">{errorText(q.error)}</OpwNote>
  if (!q.data) return <OpwLoading />
  const cols: [string, keyof Row, ColKind][] = [
    [T.COLS.sku, 'sku', 'mono'], [T.COLS.product, 'product', 'text'], [T.COLS.warehouse, 'warehouse', 'mono'], [T.COLS.qty, 'qty', 'num'],
    [T.COLS.neededBy, 'neededBy', 'date'], [T.COLS.answer, 'answerText', 'text'], [T.COLS.mailed, 'mailedText', 'text'], [T.COLS.asked, 'asked', 'text'],
  ]
  const planned = searched.filter((r) => r.state === 'planned')

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <OpwHelp>{T.HELP}</OpwHelp>
        <span className="ml-auto" />
        {canEdit && <Button variant="primary" icon={<Send className="size-3.5" />} disabled={!waiting || sending} onClick={sendNow}>{T.SEND_NOW(waiting)}</Button>}
        <Button icon={<RefreshCw className="size-3.5" />} onClick={() => void q.refetch()}>Refresh</Button>
      </div>
      {note && <OpwNote tone={note.tone}>{note.text}</OpwNote>}
      <OpwSummary items={[
        { label: 'waiting for planning', value: num(count('open')) },
        { label: 'planned', value: num(planned.length), title: `${num(planned.reduce((a, r) => a + (r.plannedQty ?? r.qty), 0))} units` },
        { label: 'cannot make it', value: num(count('cannot')) },
        { label: 'not emailed yet', value: num(waiting) },
      ]} />
      <OpwChipRow label={T.FILTER} items={FILTERS.filter((f) => f !== 'all').map((f) => ({ key: f, label: T.FILTERS[f], count: count(f) }))}
        value={filter === 'all' ? [] : [filter]} onChange={(v) => setFilter((v[v.length - 1] as Filter | undefined) ?? 'all')} allCount={count('all')} />
      <div className="flex flex-wrap items-center gap-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={T.SEARCH} className={`${inputCls} max-w-[16rem]`} />
        <span className="ml-auto" />
        <Button icon={<Download className="size-3.5" />} onClick={() => void exportRowsExcel('open_po_working_planning_requests', cols, rows)}>Excel</Button>
      </div>
      {rows.length === 0 ? <OpwEmpty icon={<Inbox className="size-5" />} title={T.EMPTY_TITLE} sub={T.EMPTY_SUB} /> : (
        <OpwFade dep={`${filter}|${needle}`}><DataGrid<Row>
          pageSizeKey="opw-planning" cols={cols} rows={rows} rowKey={(r) => String(r.id)} sticky={1}
          onRowClick={canEdit ? (r) => { if (r.status !== 'cancelled') setOpen(r) } : undefined}
          renderCell={{
            neededBy: (r) => <span className="tnum">{r.neededText}</span>,
            answerText: (r) => <span title={r.planningNote ?? undefined}><Badge tone={planningBadge(r).tone}>{r.answerText}</Badge>{r.repliedByEmail && <span className="block text-[11px] text-ink-400">{r.repliedByEmail}</span>}</span>,
            mailedText: (r) => <span className={`text-[12px] ${r.mailedAt || r.status === 'cancelled' ? 'text-ink-600' : 'font-medium text-warn'}`}>{r.mailedText}</span>,
            asked: (r) => <span className="text-[12px] text-ink-600">{r.asked}</span>,
          }}
          trailing={canEdit ? [{ label: '', render: (r) => (r.status === 'cancelled' ? null : <Button onClick={() => setOpen(r)}>{r.planningStatus ? T.CHANGE : T.ANSWER}</Button>) }] : undefined}
        /></OpwFade>
      )}
      {open && <ReplyDialog r={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); setNote({ tone: 'ok', text: T.SAVED }); refresh() }} />}
    </div>
  )
}

function ReplyDialog({ r, onClose, onDone }: { r: Row; onClose: () => void; onDone: () => void }) {
  const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10)
  const [status, setStatus] = useState<'planned' | 'cannot'>(r.planningStatus === 'cannot' ? 'cannot' : 'planned')
  const [date, setDate] = useState(r.plannedDate ?? (r.neededBy >= today ? r.neededBy : today))
  const [qty, setQty] = useState(String(r.plannedQty ?? r.qty))
  const [text, setText] = useState(r.planningNote ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const n = Number(qty)
  const ok = status === 'cannot' || (Number.isInteger(n) && n > 0 && date >= today)
  const save = () => {
    setBusy(true); setErr('')
    const note = text.trim() || undefined
    replyOpwMfgRequest(r.id, status === 'planned' ? { status, plannedDate: date, plannedQty: n, note } : { status, note })
      .then(onDone).catch((e: unknown) => setErr(errorText(e))).finally(() => setBusy(false))
  }
  const field = 'block space-y-1 text-[12.5px] text-ink-600'
  const choice = (v: 'planned' | 'cannot', label: string) => (
    <button type="button" onClick={() => setStatus(v)}
      className={`rounded-md border px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${status === v ? (v === 'planned' ? 'border-ok bg-ok-soft text-ok' : 'border-crit bg-crit-soft text-crit') : 'border-line text-ink-600 hover:bg-surface-2'}`}>{label}</button>
  )
  return (
    <Modal open onClose={onClose} title={<span>{T.REPLY_TITLE} · <span className="font-mono">{r.sku}</span></span>} sub={T.REPLY_SUB}
      footer={(close) => <div className="flex justify-end gap-2"><Button onClick={close}>Close</Button><Button variant="primary" disabled={!ok || busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</Button></div>}>
      <div className="space-y-3">
        {err && <OpwNote tone="crit">{err}</OpwNote>}
        <div className="text-[12.5px] text-ink-600">{r.product || r.sku} · <span className="font-mono text-ink-900">{r.warehouse}</span> · {num(r.qty)} units needed by {r.neededText}</div>
        <div className="flex gap-2">{choice('planned', T.PLANNED)}{choice('cannot', T.CANNOT)}</div>
        {status === 'planned' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={field}><span>{T.PLANNED_DATE}</span><input className={inputCls} type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} /></label>
            <label className={field}><span>{T.PLANNED_QTY}</span><input className={inputCls} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} /></label>
          </div>
        )}
        <label className={field}><span>{T.NOTE}</span><input className={inputCls} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} /></label>
      </div>
    </Modal>
  )
}
