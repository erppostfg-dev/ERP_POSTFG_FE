import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { RotateCcw, Upload } from 'lucide-react'
import type { BulkOrderFull, BulkUniwareItem } from '../../api/bulkOrders'
import { createInUniware } from '../../api/poReview'
import { Badge } from '../../components/ui'
import { BULK_UNIWARE_TEXT as T } from '../../constants/bulkOrders'
import { UNIWARE_CREATE_STATUS as S } from '../../constants/poReview'
import { errorText } from '../../lib/friendlyError'

/*
 * 2026-12-03 (user: "create the sale order from Bulk Orders, why send it to Processed"): where each sale order of the
 * order stands in Uniware (one, or one per receiver): In Uniware / Creating / Failed (Uniware's words) / Not sent yet,
 * with Try again or Create in Uniware (POST_FG Create in Uniware, when switched on; PO review editors).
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
  const send = useMutation({
    mutationFn: (ids: string[]) => createInUniware(ids),
    onSuccess: (r) => { setError(r.refused.map((x) => x.reason).join(' · ')); onChanged() },
    onError: (e: Error) => setError(errorText(e)),
  })
  if (!u || !u.items.length) return null
  const open = u.items.filter((i) => !i.uploadedAt && (!i.create || i.create.status === S.FAILED))
  return (
    <section className="rounded-md border border-line p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-ink-400">{T.TITLE}</h3>
        {canAct && u.createEnabled && open.length > 1 && (
          <button type="button" disabled={send.isPending} onClick={() => send.mutate(open.map((i) => i.uploadId))}
            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[12px] font-semibold text-white disabled:opacity-50">
            <Upload className="size-3.5" />{T.SEND_ALL(open.length)}
          </button>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        {u.items.map((i) => {
          const look = lookOf(i)
          const receiver = i.receiverNo !== null ? d.receivers.find((r) => r.receiverNo === i.receiverNo) : null
          const canSend = canAct && u.createEnabled && !i.uploadedAt && (!i.create || i.create.status === S.FAILED)
          return (
            <div key={i.uploadId} className="flex flex-wrap items-center gap-2 rounded-md bg-alt/50 px-2.5 py-1.5 text-[12px]">
              <span className="min-w-0 flex-1">
                <span className="font-mono text-ink-900">{i.poNumber ?? i.uploadId}</span>
                {receiver && <span className="text-ink-600"> · {receiver.receiverName}</span>}
                {i.create?.status === S.FAILED && i.create.error && <span className="block text-crit">{i.create.error}</span>}
                {look.label === T.NOT_SENT && !u.createEnabled && <span className="block text-ink-400">{T.CSV_HINT}</span>}
              </span>
              <Badge tone={look.tone}>{look.label}</Badge>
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
    </section>
  )
}
