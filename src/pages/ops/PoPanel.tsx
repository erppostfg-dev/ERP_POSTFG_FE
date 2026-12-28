import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RotateCcw, Save } from 'lucide-react'
import { editPoFacility, getPoPanel } from '../../api/poReview'
import { Button, Drawer } from '../../components/ui'
import { PO_PANEL_TEXT as T } from '../../constants/poReview'
import { NO_FACILITY_CHOICE, facilityMissing, type FacilityChoice } from '../../lib/facilityPick'
import { errorText } from '../../lib/friendlyError'
import { istDateTime } from '../../lib/time'
import { FacilityPick } from './FacilityPick'
import { FileCell } from './SourceCells'

/*
 * Processed PO side panel (PRD pieces 4 + 9, 2026-12-24), like the D2C transfer panel: the saved PO, its warehouse with
 * Edit facility (channel switch on, CSV never used) or 'Re-punch for wrong facility' after that, the lines, what POST FG
 * last read from Uniware, and one timeline of everything that happened to the order.
 */

const KIND_TONE: Record<string, string> = {
  request: 'bg-info', approval: 'bg-ok', decision: 'bg-primary', facility: 'bg-warn', putback: 'bg-warn', cancel: 'bg-crit', create: 'bg-primary', handoff: 'bg-ink-400', history: 'bg-ink-400',
}

export function PoPanel({ uploadId, canEdit, onClose, onRepunch, onDone }: {
  uploadId: string; canEdit: boolean; onClose: () => void; onRepunch: (id: string) => void; onDone: (msg: string) => void
}) {
  const qc = useQueryClient()
  const key = ['po-review', 'panel', uploadId]
  const q = useQuery({ queryKey: key, queryFn: ({ signal }) => getPoPanel(uploadId, signal) })
  const [pick, setPick] = useState<FacilityChoice>(NO_FACILITY_CHOICE)
  const d = q.data
  const master = d?.po?.facility ?? null
  const save = useMutation({
    mutationFn: () => editPoFacility(uploadId, { facilityCode: pick.code, reason: pick.reason, note: pick.note.trim() || undefined, updateMaster: pick.updateMaster || undefined }),
    onSuccess: (r) => {
      setPick(NO_FACILITY_CHOICE)
      void qc.invalidateQueries({ queryKey: key })
      onDone(T.SAVED(d?.po?.poNumber ?? '', r.from ?? '—', r.to))
    },
  })
  const changed = !!pick.code && pick.code !== master
  const gap = changed ? facilityMissing(pick, master) : ''
  const fe = d?.facilityEdit
  const uniware = d?.uniware ? Object.entries(d.uniware).filter(([k, v]) => v !== null && v !== '' && !['po_uid', 'view_hash'].includes(k)) : []

  return (
    <Drawer open onClose={onClose} wide title={d?.po ? T.TITLE(d.po.poNumber ?? '', d.channel ?? '') : T.LOADING} sub={d?.po?.saleOrderCode ? T.SUB(d.po.saleOrderCode) : undefined}>
      {q.error && <div className="rounded-md bg-crit-soft px-3 py-2 text-[12.5px] text-crit">{errorText(q.error)}</div>}
      {d && (
        <div className="space-y-5 text-[12.5px]">
          <section className="grid gap-2 sm:grid-cols-3">
            {([
              [T.LOCATION, d.po?.locationCode ?? d.po?.location], [T.CUSTOMER, d.po?.customerCode], [T.FACILITY, d.po?.facility],
              [T.MASTER_FACILITY, d.po?.masterFacility], [T.PO_DATE, d.po?.poDate], [T.UNITS, d.po?.units],
            ] as [string, string | number | null | undefined][]).map(([k, v]) => (
              <div key={k} className="rounded-[var(--radius)] bg-alt/60 px-3 py-2">
                <div className="text-[11px] text-ink-600">{k}</div>
                <div className={`font-mono ${k === T.FACILITY && d.po?.facility !== d.po?.masterFacility ? 'text-warn' : 'text-ink-900'}`}>{v ?? '—'}</div>
              </div>
            ))}
          </section>
          <div className="flex items-center gap-2 text-ink-600">{T.FILE}<FileCell uploadId={uploadId} name={d.fileName} /></div>

          {fe?.pickOn && (
            <section className="rounded-[var(--radius-card)] border border-line p-3">
              <div className="mb-2 text-[13px] font-semibold text-ink-900">{T.EDIT_TITLE}</div>
              {fe.lock ? (
                <div className="space-y-2">
                  <div className="text-ink-600">{T.LOCKED(fe.lock)}</div>
                  {canEdit && d.po?.saleOrderCode && <Button icon={<RotateCcw className="size-3.5" />} onClick={() => onRepunch(uploadId)}>{T.REPUNCH}</Button>}
                </div>
              ) : (
                <div className="space-y-2">
                  <FacilityPick options={fe.options} masterCode={master} value={pick} onChange={setPick} disabled={!canEdit || save.isPending} canUpdateMaster={fe.canUpdateMaster} />
                  {save.error && <div className="rounded-md bg-crit-soft px-3 py-2 text-crit">{errorText(save.error)}</div>}
                  {gap && <div className="text-crit">{gap}</div>}
                  {canEdit && <Button variant="primary" icon={<Save className="size-3.5" />} disabled={!changed || !!gap || save.isPending} onClick={() => save.mutate()}>{T.SAVE}</Button>}
                </div>
              )}
            </section>
          )}

          <section>
            <div className="mb-1 text-[13px] font-semibold text-ink-900">{T.LINES(d.lines.length)}</div>
            <table className="w-full">
              <thead><tr className="text-left text-[11px] text-ink-600"><th className="py-1 pr-2">{T.SKU}</th><th className="py-1 pr-2">{T.NAME}</th><th className="py-1 pr-2 text-right">{T.QTY}</th><th className="py-1 text-right">{T.VALUE}</th></tr></thead>
              <tbody>
                {d.lines.map((l) => (
                  <tr key={l.id} className="border-t border-line">
                    <td className="py-1 pr-2 font-mono">{l.sku}</td><td className="py-1 pr-2 text-ink-600">{l.name}</td>
                    <td className="py-1 pr-2 text-right">{l.qty ?? '—'}</td><td className="py-1 text-right">{l.value ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section>
            <div className="mb-1 text-[13px] font-semibold text-ink-900">{T.UNIWARE}</div>
            {uniware.length ? (
              <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                {uniware.map(([k, v]) => <div key={k} className="flex gap-2"><dt className="text-ink-600">{k}</dt><dd className="font-mono text-ink-900">{String(v)}</dd></div>)}
              </dl>
            ) : <div className="text-ink-400">{T.NO_UNIWARE}</div>}
          </section>

          <section>
            <div className="mb-1 text-[13px] font-semibold text-ink-900">{T.TIMELINE}</div>
            {d.timeline.length ? (
              <ol className="space-y-2 border-l border-line pl-4">
                {d.timeline.map((e, i) => (
                  <li key={`${e.at}-${i}`} className="relative">
                    <span className={`absolute -left-[21px] top-1.5 size-2.5 rounded-full ${KIND_TONE[e.kind] ?? 'bg-ink-400'}`} />
                    <div className="font-semibold text-ink-900">{e.title}</div>
                    {e.detail && <div className="text-ink-600">{e.detail}</div>}
                    <div className="text-[11px] text-ink-400">{istDateTime(e.at)}{e.by ? ` · ${e.by}` : ''}</div>
                  </li>
                ))}
              </ol>
            ) : <div className="text-ink-400">{T.NO_EVENTS}</div>}
          </section>
        </div>
      )}
    </Drawer>
  )
}
