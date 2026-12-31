import { useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { SO_CHIP, SO_CHIP_BTN, SO_TICK_BTN, canDecideSo, createOffOf, soButtonLabel, soWaiting, useSoSettings } from '../../lib/soActions'
import { RepunchPanel } from './RepunchPanel'
import { useMutation } from '@tanstack/react-query'
import { CheckCheck, RotateCcw, Upload } from 'lucide-react'
import type { BulkOrderFull, BulkUniwareItem } from '../../api/bulkOrders'
import { createInUniware, soCancelledByHand } from '../../api/poReview'
import { Badge } from '../../components/ui'
import { BULK_UNIWARE_TEXT as T } from '../../constants/bulkOrders'
import { LOSES_QUANTITY_CHANNELS, SO_TEXT, UNIWARE_CREATE_STATUS as S, UNIWARE_CREATE_TEXT } from '../../constants/poReview'
import { errorText } from '../../lib/friendlyError'

/*
 * 2026-12-03 (user: "create the sale order from Bulk Orders, why send it to Processed"): where each sale order of the
 * order stands in Uniware (one, or one per receiver): In Uniware / Creating / Failed (Uniware's words) / Not sent yet,
 * with Try again or Create in Uniware (POST_FG Create in Uniware, when switched on; PO review editors).
 * 2026-12-16: Cancel / Re-punch per sale order (COPT approves), its state, and "Cancelled in Uniware" when Uniware says so.
 */

type Look = { tone: 'ok' | 'warn' | 'crit' | 'neutral' | 'info'; label: string }
const lookOf = (i: BulkUniwareItem): Look => {
  const c = i.create?.status
  if (c === S.CREATED || c === S.EXISTS) return { tone: 'ok', label: T.IN_UNIWARE_API }
  if (i.uploadedAt) return { tone: 'ok', label: T.IN_UNIWARE_MARKED }
  if (c === S.QUEUED || c === S.CREATING) return { tone: 'info', label: T.CREATING }
  if (c === S.FAILED) return { tone: 'crit', label: T.FAILED }
  return { tone: 'neutral', label: T.NOT_SENT }
}
export function BulkUniwareStatus({ d, canAct, onChanged }: { d: BulkOrderFull; canAct: boolean; onChanged: () => void }) {
  const u = d.uniware
  const [error, setError] = useState('')
  const [panel, setPanel] = useState<string | null>(null)
  const [done, setDone] = useState('')
  const auth = useAuth()
  const mayDecide = canDecideSo('user' in auth ? auth.user : undefined)
  const settings = useSoSettings().data
  const soLabel = soButtonLabel(settings)
  const off = createOffOf(settings)
  const handDone = useMutation({
    mutationFn: (x: { id: string; code: string }) => soCancelledByHand(x.id).then(() => x.code),
    onSuccess: (code) => { setDone(SO_TEXT.HAND_DONE_OK(code)); onChanged() },
    onError: (e: Error) => setError(errorText(e)),
  })
  const send = useMutation({
    mutationFn: (ids: string[]) => createInUniware(ids),
    onSuccess: (r) => { setError(r.refused.map((x) => x.reason).join(' · ')); onChanged() },
    onError: (e: Error) => setError(errorText(e)),
  })
  if (!u || !u.items.length) return null
  // 2026-12-31: switched off in Settings: say what to do instead (a CSV on these channels loses the quantity)
  const loses = LOSES_QUANTITY_CHANNELS.includes(d.saleOrder?.uniwareChannel ?? '')
  const createOn = u.createEnabled && off === null
  const open = u.items.filter((i) => !i.uploadedAt && (!i.create || i.create.status === S.FAILED))
  return (
    <section className="rounded-md border border-line p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-ink-400">{T.TITLE}</h3>
        {canAct && createOn && open.length > 1 && (
          <button type="button" disabled={send.isPending} onClick={() => send.mutate(open.map((i) => i.uploadId))}
            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[12px] font-semibold text-white disabled:opacity-50">
            <Upload className="size-3.5" />{T.SEND_ALL(open.length)}
          </button>
        )}
      </div>
      {off !== null && open.length > 0 && <p className="mb-2 rounded-md bg-warn-soft px-3 py-1.5 text-[12px] text-warn">{loses ? UNIWARE_CREATE_TEXT.OFF_WAIT(open.length) : UNIWARE_CREATE_TEXT.OFF(off)}</p>}
      <div className="flex flex-col gap-1.5">
        {u.items.map((i) => {
          const look = lookOf(i)
          const receiver = i.receiverNo !== null ? d.receivers.find((r) => r.receiverNo === i.receiverNo) : null
          const rec = receiver ?? d.receivers.find((r) => r.uploadId === i.uploadId) ?? null
          const so = rec?.soAction ?? null
          const inUniware = look.tone === 'ok'
          const canSend = canAct && createOn && !i.uploadedAt && (!i.create || i.create.status === S.FAILED)
          return (
            <div key={i.uploadId} className="flex flex-wrap items-center gap-2 rounded-md bg-alt/50 px-2.5 py-1.5 text-[12px]">
              <span className="min-w-0 flex-1">
                <span className="font-mono text-ink-900">{i.poNumber ?? i.uploadId}</span>
                {receiver && <span className="text-ink-600"> · {receiver.receiverName}</span>}
                {i.create?.status === S.FAILED && i.create.error && <span className="block text-crit">{i.create.error}</span>}
                {look.label === T.NOT_SENT && !u.createEnabled && off === null && <span className="block text-ink-400">{T.CSV_HINT}</span>}
              </span>
              {so?.action === 'cancel' ? <span title={SO_TEXT.CLOSED_HINT(so.code)} className={`${SO_CHIP} bg-slate-100 text-slate-600`}>{SO_TEXT.CLOSED}</span> : <Badge tone={look.tone}>{look.label}</Badge>}
              {rec?.uniwareCancelled && so?.action !== 'cancel' && <span title={SO_TEXT.UNIWARE_CANCELLED_HINT(rec.saleOrderCode ?? '')} className={`${SO_CHIP} bg-crit-soft text-crit`}>{SO_TEXT.UNIWARE_CANCELLED}</span>}
              {soWaiting(so) && (
                <span className="inline-flex items-center gap-1.5" title={so.error ?? SO_TEXT.WAITING_CANCEL_HINT(so.code, so.newCode)}>
                  <span className={`${SO_CHIP} bg-warn-soft text-warn`}>{SO_TEXT.WAITING_CANCEL}</span>
                  {mayDecide && (
                    <button type="button" disabled={handDone.isPending} onClick={() => window.confirm(SO_TEXT.HAND_DONE_CONFIRM(so.code)) && handDone.mutate({ id: so.id, code: so.code })}
                      title={SO_TEXT.HAND_DONE} aria-label={SO_TEXT.HAND_DONE} className={SO_TICK_BTN}><CheckCheck className="size-3.5" /></button>
                  )}
                </span>
              )}
              {canAct && !!soLabel && so?.action !== 'cancel' && !soWaiting(so) && (inUniware || rec?.uniwareCancelled) && (
                <button type="button" onClick={() => setPanel(i.uploadId)} title={SO_TEXT.BUTTON_HINT} className={`${SO_CHIP_BTN} bg-alt text-ink-600 hover:text-primary`}>
                  <RotateCcw className="size-3" />{soLabel}
                </button>
              )}
              {canSend && (
                <button type="button" disabled={send.isPending} onClick={() => send.mutate([i.uploadId])}
                  className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-1 font-semibold text-primary hover:bg-primary-soft disabled:opacity-50">
                  {i.create ? <RotateCcw className="size-3.5" /> : <Upload className="size-3.5" />}{i.create ? T.TRY_AGAIN : T.SEND}
                </button>
              )}
            </div>
          )
        })}
      </div>
      {error && <p className="mt-2 rounded-md bg-crit-soft px-3 py-1.5 text-[12px] text-crit">{error}</p>}
      {done && <p className="mt-2 rounded-md bg-ok-soft px-3 py-1.5 text-[12px] text-ok">{done}</p>}
      {panel && <RepunchPanel uploadId={panel} canEdit={canAct} onClose={() => setPanel(null)} onDone={(t) => { setDone(t); onChanged() }} />}
    </section>
  )
}
