import { useState } from 'react'
import { ArrowRight, Check, X } from 'lucide-react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge, Button, SubTabs } from '../components/ui'
import { inputCls } from '../components/kit'
import { ErrorNote } from '../components/ErrorNote'
import { approveTransferRequest, listTransferRequests, rejectTransferRequest, type TransferRequest, type TransferRequestStatus } from '../api/approvals'
import { PO_REVIEW_REMARK_MAX, TRANSFER_APPROVAL_TABS, TRANSFER_APPROVAL_TEXT as T } from '../constants/poReview'
import { errorText } from '../lib/friendlyError'
import { istDateTime } from '../lib/time'

/*
 * Approvals > Transfers (2026-12-28, POSTFG-64): stock transfers between two cities asked for in Open PO Working >
 * Transfers. Approve = the D2C internal transfer DRAFT is made (nothing goes to Uniware yet); the server says who may.
 */

const num = (v: number) => v.toLocaleString('en-IN')

function RequestCard({ r, onDone }: { r: TransferRequest; onDone: (text: string) => void }) {
  const qc = useQueryClient()
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const act = async (approve: boolean) => {
    if (!approve && !remark.trim()) { setError(T.REMARK_NEEDED); return }
    setBusy(true)
    setError('')
    try {
      const done = approve ? await approveTransferRequest(r.id, remark.trim()) : await rejectTransferRequest(r.id, remark.trim())
      onDone(approve ? T.APPROVED(done.transferCode ?? '') : T.REJECTED(r.id))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
      void qc.invalidateQueries({ queryKey: ['approvals', 'transfers'] })
      void qc.invalidateQueries({ queryKey: ['po-working', 'transfers'] })
    }
  }
  return (
    <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-[13.5px] font-semibold text-ink-900">#{r.id} · <span className="font-mono">{r.from}</span><ArrowRight className="size-3.5 text-ink-400" /><span className="font-mono">{r.to}</span></div>
          <div className="text-[12px] text-ink-600">{num(r.units)} units · {num(r.skus.length)} SKUs · avoids ₹{num(Math.round(r.valueSaved))} loss · asked by {r.requestedBy ?? '—'} · {istDateTime(r.requestedAt)}</div>
        </div>
        <Badge tone={r.status === 'created' ? 'ok' : r.status === 'rejected' || r.status === 'failed' ? 'crit' : 'warn'}>{T.STATUS[r.status] ?? r.status}</Badge>
      </div>
      <div className="max-h-52 overflow-auto rounded-md border border-line">
        <table className="w-full text-[12.5px]">
          <tbody className="divide-y divide-line">
            {r.skus.map((s) => (
              <tr key={s.sku}>
                <td className="px-3 py-1.5"><span className="font-mono">{s.sku}</span><span className="block text-[11.5px] text-ink-400">{s.productName ?? ''}</span></td>
                <td className="tnum px-3 py-1.5 text-right">{num(s.qty)}<span className="block text-[11.5px] text-ink-400">{num(s.pos)} PO{s.pos === 1 ? '' : 's'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {r.transferCode && <div className="text-[12.5px] text-ok">{T.DRAFT} <span className="font-mono">{r.transferCode}</span> · {r.reference}</div>}
      {r.error && <div className="text-[12.5px] text-crit">{r.error}</div>}
      {r.decidedAt && <div className="text-[12px] text-ink-600">{T.DECIDED_BY} {r.decidedBy ?? '—'} · {istDateTime(r.decidedAt)}{r.remark ? ` · “${r.remark}”` : ''}</div>}
      {r.canDecide ? (
        <div className="space-y-2">
          <textarea id={`transfer-remark-${r.id}`} value={remark} onChange={(e) => setRemark(e.target.value)} maxLength={PO_REVIEW_REMARK_MAX} rows={2} placeholder={T.REMARK} className={`${inputCls} w-full`} />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={<Check className="size-4" />} disabled={busy} onClick={() => void act(true)}>{T.APPROVE}</Button>
            <Button icon={<X className="size-4" />} disabled={busy} onClick={() => void act(false)}>{T.REJECT}</Button>
            {error && <span className="text-[12px] text-crit">{error}</span>}
          </div>
        </div>
      ) : r.status === 'pending' && <div className="text-[12px] text-ink-400">You can't decide this one: {r.whyNot}</div>}
    </div>
  )
}

export default function TransferApprovals() {
  const [tab, setTab] = useState<TransferRequestStatus>('open')
  const [notice, setNotice] = useState('')
  const list = useQuery({ queryKey: ['approvals', 'transfers', tab], queryFn: ({ signal }) => listTransferRequests(tab, signal), placeholderData: keepPreviousData })
  return (
    <div className="space-y-4">
      <p className="text-[12.5px] text-ink-600">{T.SUB}</p>
      <SubTabs value={tab} onChange={(t) => { setTab(t); setNotice('') }} tabs={TRANSFER_APPROVAL_TABS.map((t) => ({ ...t, ...(t.key === 'open' && list.data ? { count: list.data.open } : {}) }))} />
      {notice && <div className="rounded-md bg-ok-soft px-3 py-2 text-[12.5px] text-ok">{notice}</div>}
      <ErrorNote error={list.error} onRetry={() => void list.refetch()} />
      {list.isPending ? <div className="text-[13px] text-ink-400">Loading…</div> : !list.data?.items.length ? (
        <div className="rounded-[var(--radius-card)] border border-dashed border-line px-4 py-10 text-center text-[13px] text-ink-400">{T.EMPTY}</div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">{list.data.items.map((r) => <RequestCard key={r.id} r={r} onDone={setNotice} />)}</div>
      )}
    </div>
  )
}
