import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Send } from 'lucide-react'
import { askBulkSoChange, listBulkSoRequests, type BulkOrderFull, type BulkSoAskBody } from '../../api/bulkOrders'
import { Badge } from '../../components/ui'
import { BULK_SO_REASONS, BULK_SO_TEXT as T } from '../../constants/bulkOrders'
import { errorText } from '../../lib/friendlyError'
import { istDateTime } from '../../lib/time'

/*
 * Re-punch v2 step 2 (2026-12-23, PM point 9: "request cancellation like request order"): on a placed order (its sale order
 * is made) the order's team / approver asks to cancel it (one receiver or all) or to lower / remove lines of one receiver.
 * It goes to POST FG Approvals (Operations / Warehouse Manager by the order's stage); the requests show here with their state.
 * After a cancel: "Copy as new order" (a new order with the same receivers + SKUs; the cancelled one stays closed).
 */
export function BulkSoRequestBox({ d, onToast, onCopy }: { d: BulkOrderFull; onToast?: (t: string) => void; onCopy?: (o: BulkOrderFull) => void }) {
  const qc = useQueryClient()
  const key = ['bulk', 'so-requests', d.id]
  const reqs = useQuery({ queryKey: key, queryFn: ({ signal }) => listBulkSoRequests(d.id, signal) })
  const [open, setOpen] = useState(false)
  const [action, setAction] = useState<'cancel' | 'change'>('cancel')
  const several = d.receivers.length > 1
  const placed = d.receivers.filter((r) => !!r.saleOrderCode)
  const [receiverNo, setReceiverNo] = useState<number | ''>(several ? '' : (placed[0]?.receiverNo ?? ''))
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [qty, setQty] = useState<Record<number, string>>({})
  const [removed, setRemoved] = useState<Set<number>>(new Set())
  const [error, setError] = useState('')

  const lines = d.lines.filter((l) => !several || l.receiverNo === receiverNo)
  const lowered = lines.filter((l) => qty[l.lineNo] !== undefined && qty[l.lineNo] !== '' && Number(qty[l.lineNo]) !== l.qty && !removed.has(l.lineNo))
  const linesOk = lowered.every((l) => { const n = Number(qty[l.lineNo]); return Number.isInteger(n) && n >= 1 && n < l.qty })
  const anyChange = lowered.length + removed.size > 0 && removed.size < lines.length
  const ready = !!reason && !!note.trim() && (action === 'cancel' || (receiverNo !== '' && anyChange && linesOk))
  const reset = () => { setOpen(false); setReason(''); setNote(''); setQty({}); setRemoved(new Set()); setError('') }

  const send = useMutation({
    mutationFn: () => {
      const body: BulkSoAskBody = { action, reason, note: note.trim(), ...(receiverNo !== '' ? { receiverNo } : {}) }
      if (action === 'change') {
        body.lines = lowered.map((l) => ({ lineNo: l.lineNo, qty: Number(qty[l.lineNo]) }))
        body.removeLines = [...removed]
      }
      return askBulkSoChange(d.id, body)
    },
    onSuccess: (r) => {
      const ok = r.filter((x) => x.status === 'pending').length
      onToast?.(T.SENT(ok, r.length - ok))
      if (ok < r.length) setError(r.filter((x) => x.status === 'refused').map((x) => `${x.saleOrderCode}: ${x.error ?? ''}`).join(' · '))
      else reset()
      void qc.invalidateQueries({ queryKey: key })
      void qc.invalidateQueries({ queryKey: ['bulk', 'order', d.id] })
    },
    onError: (e: Error) => setError(errorText(e)),
  })

  const list = reqs.data ?? []
  const waiting = list.some((x) => x.status === 'pending')
  const cancelledDone = list.some((x) => x.action === 'cancel' && x.status === 'approved')
  const input = 'w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] outline-none focus:border-primary'
  const btn = 'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-semibold disabled:opacity-50'

  return (
    <section className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-[14px] font-semibold text-ink-900">{T.TITLE}</div>
          <p className="text-[12px] text-ink-600">{T.SUB}</p>
        </div>
        <div className="flex gap-2">
          {cancelledDone && onCopy && <button title={T.COPY_HINT} onClick={() => onCopy(d)} className={`${btn} border border-line`}><Copy className="size-3.5" />{T.COPY}</button>}
          {!open && !waiting && placed.length > 0 && <button onClick={() => setOpen(true)} className={`${btn} border border-crit text-crit`}>{T.ASK}</button>}
        </div>
      </div>

      {open && (
        <div className="mt-3 space-y-3 rounded-[var(--radius)] bg-alt/50 p-3">
          {error && <div className="rounded-md bg-crit-soft px-3 py-2 text-[12px] text-crit">{error}</div>}
          <div className="flex gap-2">
            {(['cancel', 'change'] as const).map((a) => (
              <button key={a} onClick={() => { setAction(a); setReason('') }}
                className={`${btn} border ${action === a ? 'border-primary bg-primary-soft text-primary' : 'border-line text-ink-900'}`}>{a === 'cancel' ? T.CANCEL : T.CHANGE}</button>
            ))}
          </div>
          {several && (
            <label className="block text-[12px] text-ink-600">{T.WHO}
              <select className={input} value={receiverNo} onChange={(e) => { setReceiverNo(e.target.value === '' ? '' : Number(e.target.value)); setQty({}); setRemoved(new Set()) }}>
                <option value="">{action === 'cancel' ? T.ALL : T.PICK_RECEIVER}</option>
                {placed.map((r) => <option key={r.receiverNo} value={r.receiverNo}>{r.receiverNo}. {r.receiverName} · {r.saleOrderCode}</option>)}
              </select>
            </label>
          )}
          <label className="block text-[12px] text-ink-600">{T.REASON}
            <select className={input} value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">{T.PICK_REASON}</option>
              {BULK_SO_REASONS[action].map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </label>
          {action === 'change' && receiverNo !== '' && (
            <div>
              <div className="mb-1 text-[12px] text-ink-600">{T.LINES}</div>
              <table className="w-full text-[12.5px]">
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.lineNo} className={removed.has(l.lineNo) ? 'text-ink-400 line-through' : ''}>
                      <td className="py-1 pr-2 font-mono">{l.pepCode}</td>
                      <td className="py-1 pr-2 text-ink-600">{l.name}</td>
                      <td className="py-1 pr-2 text-right">{l.qty}</td>
                      <td className="w-24 py-1 pr-2"><input type="number" min={1} max={l.qty - 1} placeholder={T.NEW_QTY} disabled={removed.has(l.lineNo)} value={qty[l.lineNo] ?? ''}
                        onChange={(e) => setQty((q) => ({ ...q, [l.lineNo]: e.target.value }))} className={input} /></td>
                      <td className="py-1"><label className="inline-flex items-center gap-1 text-[12px]"><input type="checkbox" checked={removed.has(l.lineNo)}
                        onChange={() => setRemoved((s) => { const x = new Set(s); if (x.has(l.lineNo)) x.delete(l.lineNo); else x.add(l.lineNo); return x })} />{T.REMOVE}</label></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <label className="block text-[12px] text-ink-600">{T.NOTE}
            <textarea rows={2} maxLength={500} className={input} placeholder={T.NOTE_PH} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="flex justify-end gap-2">
            <button onClick={reset} className={`${btn} border border-line`}>{T.CLOSE}</button>
            <button disabled={!ready || send.isPending} onClick={() => send.mutate()} className={`${btn} bg-crit text-white`}><Send className="size-3.5" />{send.isPending ? T.SENDING : T.SEND}</button>
          </div>
        </div>
      )}

      {list.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-[12px] font-semibold text-ink-600">{T.REQUESTS}</div>
          <ul className="space-y-2">
            {list.map((x) => (
              <li key={x.submissionId} className="rounded-md border border-line px-3 py-2 text-[12.5px]">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>{T.ACTION[x.action] ?? x.action}</strong>
                  <span className="font-mono">{x.saleOrderCode}</span>
                  <Badge tone={x.status === 'approved' ? 'ok' : x.status === 'pending' ? 'warn' : 'crit'}>{T.STATUS[x.status] ?? x.status}</Badge>
                  {x.status === 'pending' && x.waitingFor.length > 0 && <span className="text-ink-600">{T.WAITING(x.waitingFor.map((p) => T.PART[p] ?? p).join(' + '))}</span>}
                  <span className="ml-auto text-ink-400">{x.by ?? ''} · {istDateTime(x.at)}</span>
                </div>
                <div className="text-ink-600">{[x.reason, x.note].filter(Boolean).join(': ')}</div>
                {x.lines.map((l) => <div key={l.lineNo} className="text-ink-600">{T.LINE(l.lineNo, l.pepCode, l.from, l.to)}</div>)}
                {x.remark && x.status !== 'pending' && <div className="text-ink-400">{x.remark}</div>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
