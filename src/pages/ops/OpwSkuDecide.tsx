import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { decideOpwOneSku, decideOpwSkus, getOpwSettings, getOpwSkuDecision, type OpwSkuChoice, type OpwSkuPlan } from '../../api/poWorking'
import { Button, Modal } from '../../components/ui'
import { inputCls } from '../../components/kit'
import { OPW_DECIDE as D, OPW_FINAL_TEXT as F, type OpwSkuPick } from '../../constants/poWorking'
import { errorText } from '../../lib/friendlyError'
import { OPW_KEYS } from '../../lib/opwFinal'
import { OpwBadge as Badge, OpwLoading, OpwNote, OpwSeg, OpwSelect } from './OpwUi'

/*
 * Decide per SKU (PM design P2, 2026-12-30) in the PO panel, and one choice for an SKU on many POs (SKU view). A PO goes to
 * the channel once and is closed: no split, so an SKU that waits holds the whole PO (user rule). A decision record only.
 */

const num = (v: number) => v.toLocaleString('en-IN')
const inr = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : `₹${num(Math.round(v))}`)
const day = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '—')

const choiceText = (o: OpwSkuChoice, now: number) =>
  o.choice === 'ship' ? (o.cancel === 0 ? D.SHIP_ALL(num(o.send)) : now === 0 ? D.CANCEL_SHORT(num(o.cancel)) : D.SHIP_CANCEL(num(o.send), num(o.cancel)))
    : o.choice === 'hold' ? D.HOLD(day(o.until)) : o.choice === 'transfer' ? D.TRANSFER(o.from ?? '') : D.CANCEL_LINE

export function SkuDecide({ uid, canEdit }: { uid: number; canEdit: boolean }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['po-working', 'sku-decision', uid], queryFn: ({ signal }) => getOpwSkuDecision(uid, signal) })
  const settings = useQuery({ queryKey: OPW_KEYS.SETTINGS, queryFn: ({ signal }) => getOpwSettings(signal), enabled: canEdit })
  const [changed, setChanged] = useState<Record<string, OpwSkuPick>>({})
  const [show, setShow] = useState<string>(D.SHOW.CALL)
  const [full, setFull] = useState(false)
  const [reason, setReason] = useState('')
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  if (q.error) return <OpwNote tone="crit" icon={<AlertTriangle />}>{errorText(q.error)}</OpwNote>
  if (!q.data) return <OpwLoading rows={3} />
  const { skus, runId, coverDays, recommended } = q.data
  if (!skus.length) return null

  const pickOf = (s: OpwSkuPlan) => s.options.find((o) => o.choice === (changed[s.sku] ?? s.saved)) ?? s.options.find((o) => o.choice === s.recommended)!
  const atRisk = (s: OpwSkuPlan) => !!s.cover && s.cover.days < coverDays
  const call = skus.filter((s) => s.now < s.required), risk = skus.filter(atRisk)
  const list = [...(show === D.SHOW.CALL ? call : show === D.SHOW.RISK ? risk : skus)].sort((a, b) => (b.required - b.now) * b.unitPrice - (a.required - a.now) * a.unitPrice)
  const picks = skus.map((s) => ({ s, o: pickOf(s) }))
  const send = picks.reduce((a, p) => a + p.o.send, 0), cancel = picks.reduce((a, p) => a + p.o.cancel, 0), loss = picks.reduce((a, p) => a + p.o.loss, 0)
  const until = picks.map((p) => p.o.until).filter((d): d is string => !!d).sort().at(-1) ?? null
  const waits = picks.some((p) => p.o.choice === 'hold' || p.o.choice === 'transfer')
  // the server decides again on save; a PO the plan does not decide on (late, appointment) always needs a reason
  const override = picks.some((p) => p.o.choice !== p.s.recommended) || !recommended || recommended === 'appointment_change'
  const reasons = (settings.data?.settings.overrideReasons ?? '').split(';').map((x) => x.trim()).filter(Boolean)

  const save = async () => {
    setBusy(true); setError(''); setSaved('')
    try {
      const { final } = await decideOpwSkus({ uid, runId, skus: picks.map((p) => ({ sku: p.s.sku, choice: p.o.choice })), reason: override ? reason : undefined, remark: remark.trim() || undefined })
      setChanged({}); setReason(''); setRemark(''); setSaved(D.SAVED(final?.actionText ?? ''))
      void qc.invalidateQueries({ queryKey: ['po-working'] })
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12.5px] text-ink-600">{D.HEAD(call.length, risk.length)}</span>
        <OpwSeg value={show} onChange={setShow} options={[{ key: D.SHOW.CALL, label: `${D.NEEDS} ${call.length}` }, { key: D.SHOW.RISK, label: `${D.RISK} ${risk.length}` }, { key: D.SHOW.ALL, label: `${D.ALL} ${skus.length}` }]} />
      </div>
      {!list.length ? <OpwNote icon={<CheckCircle2 />}>{D.NONE}</OpwNote> : (
        // fixed widths = always fits the panel; not a scroll box, so an open dropdown is never cut off
        <div className="opw-box" style={{ overflow: 'visible' }}>
          <table className="opw-table" style={{ tableLayout: 'fixed' }}>
            <thead><tr>{D.COLS.map(([h, w], i) => <th key={h} style={{ width: w }} className={i > 0 && i < 4 ? 'text-right' : 'text-left'}>{h}</th>)}</tr></thead>
            <tbody>
              {(full ? list : list.slice(0, D.FIRST)).map((s) => {
                const o = pickOf(s), hold = s.options.find((x) => x.choice === 'hold')
                return (
                  <tr key={s.sku}>
                    <td><span className="break-all font-mono text-[12px]">{s.sku}</span><span className="block text-[11.5px] text-ink-600">{s.name}</span>
                      {s.cover && atRisk(s) && <span title={D.COVER_HELP(num(s.cover.onHand), num(s.cover.onWay), num(s.cover.drr))}><Badge tone="warn">{D.COVER(s.cover.days)}</Badge></span>}</td>
                    <td className="tnum text-right">{num(s.required)}</td>
                    <td className={`tnum text-right ${s.now < s.required ? 'font-semibold text-crit' : ''}`}>{num(s.now)}<span className="block text-[11.5px] font-normal text-ink-600">{Math.floor((s.now / s.required) * 100)}%</span></td>
                    <td className={`tnum text-right font-semibold ${o.loss ? 'text-crit' : ''}`}>{inr(o.loss)}</td>
                    <td className="tnum">{day(hold?.until ?? null)}</td>
                    <td>
                      {canEdit && s.options.length > 1
                        ? <OpwSelect label={D.ACTION_OF(s.sku)} value={o.choice} onChange={(v) => { setSaved(''); setChanged((c) => ({ ...c, [s.sku]: v as OpwSkuPick })) }}
                          options={s.options.map((x) => ({ value: x.choice, label: `${choiceText(x, s.now)}${x.choice === s.recommended ? ` (${F.RECOMMENDED.toLowerCase()})` : ''} · ${D.LOSS} ${inr(x.loss)}` }))} />
                        : choiceText(o, s.now)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {!full && list.length > D.FIRST && <Button onClick={() => setFull(true)}>{D.SHOW_ALL(list.length)}</Button>}
      <div className="opw-hl-box flex flex-wrap items-center gap-x-5 gap-y-1 rounded-[var(--radius-card)] px-3.5 py-2.5 text-[12.5px]">
        <b>{D.IF}</b><span className="tnum">{D.SEND} <b>{num(send)}</b></span><span className="tnum">{D.CANCEL} <b>{num(cancel)}</b></span><span className="tnum">{D.LOSS_CAP} <b className={loss ? 'text-crit' : ''}>{inr(loss)}</b></span>
        {waits && <span className="tnum">{until ? D.WAITS(day(until)) : D.WAITS_TRANSFER}</span>}
      </div>
      <OpwNote icon={<Info />}>{D.ONCE}</OpwNote>
      {canEdit && <>
        {override && (
          <div className="opw-note flex-col space-y-2 p-3" data-tone="warn">
            <span className="text-[12.5px] font-semibold text-ink-900">{D.WHY}</span>
            <OpwSelect label={F.REASON_PICK} value={reason} placeholder={F.REASON_PICK} onChange={setReason} options={reasons} />
          </div>
        )}
        <input maxLength={1000} value={remark} placeholder={override ? F.REMARK_HINT : F.REMARK_OPTIONAL} onChange={(e) => setRemark(e.target.value)} className={`${inputCls} w-full`} />
        {error && <OpwNote tone="crit" icon={<AlertTriangle />}>{error}</OpwNote>}
        {saved && <OpwNote tone="ok" icon={<CheckCircle2 />}>{saved}</OpwNote>}
        <div className="flex flex-wrap justify-end gap-2">
          {picks.some((p) => p.o.choice !== p.s.recommended) && <Button disabled={busy} onClick={() => setChanged(Object.fromEntries(skus.map((s) => [s.sku, s.recommended])))}>{D.RESET}</Button>}
          <Button variant="primary" disabled={busy || send <= 0 || (override && (!reason || !remark.trim()))} onClick={() => void save()}>{busy ? F.SAVING : D.APPROVE(Math.max(1, call.length))}</Button>
        </div>
      </>}
    </div>
  )
}

/** SKU view: the same choice for one SKU on every PO of its row. First what it would do, then the save. */
export function SkuActionDialog({ sku, choice, uids, runId, onClose }: { sku: string; choice: OpwSkuPick; uids: number[]; runId: number; onClose: () => void }) {
  const qc = useQueryClient()
  const plan = useQuery({ queryKey: ['po-working', 'sku-action', sku, choice, runId, uids], queryFn: () => decideOpwOneSku({ runId, sku, choice, uids, preview: true }), gcTime: 0, staleTime: Infinity, retry: false })
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const a = plan.data
  const why = new Map<string, number>()
  for (const s of a?.skipped ?? []) why.set(s.why, (why.get(s.why) ?? 0) + 1)
  const run = async () => {
    setBusy(true); setError('')
    try {
      await decideOpwOneSku({ runId, sku, choice, uids, remark: remark.trim() || undefined })
      setDone(true)
      void qc.invalidateQueries({ queryKey: ['po-working'], predicate: (x) => x.queryKey[1] !== 'sku-action' })
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <Modal open onClose={onClose} title={D.SKU_LABEL[choice]} sub={D.SKU_SUB(sku, uids.length)}
      footer={(close) => (done ? <Button variant="primary" onClick={close}>{D.CLOSE}</Button> : <>
        <Button disabled={busy} onClick={close}>{D.BACK}</Button>
        <Button variant="primary" disabled={busy || !a?.pos} onClick={() => void run()}>{busy ? F.SAVING : D.CONFIRM(a?.pos ?? 0)}</Button>
      </>)}>
      <div className="space-y-3">
        {done && <OpwNote tone="ok" icon={<CheckCircle2 />}>{D.DONE}</OpwNote>}
        {plan.error ? <OpwNote tone="crit" icon={<AlertTriangle />}>{errorText(plan.error)}</OpwNote> : !a ? <OpwLoading rows={2} /> : <>
          <ul className="list-disc space-y-1 pl-5 text-[13px] text-ink-900">
            <li>{D.EFFECT(num(a.pos), num(a.send), num(a.cancel), inr(a.loss))}</li>
            {a.until && <li>{D.WAITS(day(a.until))}</li>}
            {[...why].map(([w, n]) => <li key={w} className="text-ink-600">{D.LEFT_OUT(n, w)}</li>)}
          </ul>
          {!done && <><p className="text-[12.5px] text-ink-600">{D.SKU_NOTE}</p>
            <input maxLength={1000} value={remark} placeholder={F.REMARK_OPTIONAL} onChange={(e) => setRemark(e.target.value)} className={`${inputCls} w-full`} /></>}
        </>}
        {error && <OpwNote tone="crit" icon={<AlertTriangle />}>{error}</OpwNote>}
      </div>
    </Modal>
  )
}
