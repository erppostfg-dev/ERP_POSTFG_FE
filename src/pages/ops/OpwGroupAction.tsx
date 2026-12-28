import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { Link } from 'react-router'
import { opwGroupAction, type OpwGroupAnswer } from '../../api/poWorking'
import { Button, Modal } from '../../components/ui'
import { inputCls } from '../../components/kit'
import { PATHS } from '../../constants/pages'
import { OPW_GROUP_TEXT as T, type OpwGroupAction } from '../../constants/poWorking'
import { errorText } from '../../lib/friendlyError'
import { OpwLoading, OpwNote } from './OpwUi'

/*
 * One action for a whole group of partial POs (2026-12-28, PM POSTFG-64 item 7): first shows what it would do (the same
 * call with preview, nothing written), then does it. POST /po-working/group-actions.
 */

const inr = (v: number) => (v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : `₹${Math.round(v).toLocaleString('en-IN')}`)

function Lines({ a }: { a: OpwGroupAnswer }) {
  const why = new Map<string, number>()
  for (const s of a.skipped) why.set(s.why, (why.get(s.why) ?? 0) + 1)
  return (
    <ul className="list-disc space-y-1 pl-5 text-[13px] text-ink-900">
      <li>{T.WHAT[a.action](a, inr)}</li>
      {a.action === 'planning' && !a.preview && <li>{a.emails ? T.EMAIL_ON : T.EMAIL_OFF}</li>}
      {a.preview && a.lanes.map((l) => <li key={`${l.from}|${l.to}`}><span className="font-mono text-[12px]">{l.from} → {l.to}</span>: {l.units.toLocaleString('en-IN')} units, {l.sameCity ? T.SAME_CITY : T.OTHER_CITY}</li>)}
      {a.results.map((r) => <li key={r.id}><span className="font-mono text-[12px]">{r.from} → {r.to}</span>: {T.RESULT[r.status] ?? r.status}{r.transferCode ? ` (${r.transferCode})` : ''}{r.error ? `: ${r.error}` : ''}</li>)}
      {a.already > 0 && <li>{a.action === 'transfer' ? T.COVERED(a.already) : T.ALREADY(a.already)}</li>}
      {[...why].map(([w, n]) => <li key={w} className="text-ink-600">{T.LEFT_OUT(n, w)}</li>)}
    </ul>
  )
}

export function GroupActionDialog({ action, label, uids, runId, today, onClose }: { action: OpwGroupAction; label: string; uids: number[]; runId: number; today: string; onClose: () => void }) {
  const qc = useQueryClient()
  const plan = useQuery({ queryKey: ['po-working', 'group-action', action, runId, uids], queryFn: () => opwGroupAction({ action, runId, uids, preview: true }), gcTime: 0, staleTime: Infinity, retry: false })
  const [date, setDate] = useState('')
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<OpwGroupAnswer | null>(null)
  const nothing = plan.data?.pos === 0

  const run = async () => {
    setBusy(true); setError('')
    try {
      setDone(await opwGroupAction({ action, runId, uids, date: action === 'copt' ? date : undefined, remark: remark.trim() || undefined }))
      void qc.invalidateQueries({ queryKey: ['po-working'], predicate: (q) => q.queryKey[1] !== 'group-action' })
      void qc.invalidateQueries({ queryKey: ['approvals'] })
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <Modal open onClose={onClose} title={T.LABEL[action]} sub={T.SUB(label, uids.length)}
      footer={(close) => (done
        ? <Button variant="primary" onClick={close}>{T.CLOSE}</Button>
        : <>
          <Button disabled={busy} onClick={close}>{T.CANCEL}</Button>
          <Button variant="primary" disabled={busy || !plan.data || nothing || (action === 'copt' && !date)} onClick={() => void run()}>{busy ? T.BUSY : T.CONFIRM[action]}</Button>
        </>)}>
      <div className="space-y-3">
        {done ? (
          <>
            <OpwNote tone={done.results.some((r) => r.status === 'failed') ? 'warn' : 'ok'} icon={<CheckCircle2 />}>{T.DONE}</OpwNote>
            <Lines a={done} />
            {action === 'transfer' && <Link to={PATHS.D2C_TRANSFERS} className="text-[13px] font-semibold underline underline-offset-2">{T.OPEN_D2C}</Link>}
          </>
        ) : plan.error ? <OpwNote tone="crit" icon={<AlertTriangle />}>{errorText(plan.error)}</OpwNote> : !plan.data ? <OpwLoading rows={3} /> : (
          <>
            <Lines a={plan.data} />
            {nothing ? <OpwNote>{T.NOTHING}</OpwNote> : <>
              <p className="text-[12.5px] text-ink-600">{T.NOTE[action]}</p>
              {action === 'copt' && (
                <label className="block text-[12.5px] text-ink-600">{T.DATE}
                  <input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} mt-1 w-48`} />
                </label>
              )}
              {action !== 'transfer' && (
                <label className="block text-[12.5px] text-ink-600">{T.REMARK}
                  <input maxLength={500} value={remark} onChange={(e) => setRemark(e.target.value)} className={`${inputCls} mt-1 w-full`} />
                </label>
              )}
            </>}
          </>
        )}
        {error && <OpwNote tone="crit" icon={<AlertTriangle />}>{error}</OpwNote>}
      </div>
    </Modal>
  )
}
