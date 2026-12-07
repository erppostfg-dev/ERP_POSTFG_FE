import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, Sparkles } from 'lucide-react'
import {
  getOpwAccuracy, getOpwEnginePo, getOpwFinalLog, getOpwSettings, takeOpwFinalAction, type OpwFinal, type OpwOpenPo,
} from '../../api/poWorking'
import { OPW_FINAL_ACTIONS, OPW_FINAL_TEXT as F, OPW_OPTION_LABEL, opwOptionText } from '../../constants/poWorking'
import { Badge, Button, Card, Modal } from '../../components/ui'
import { errorText } from '../../lib/friendlyError'
import { OPW_KEYS } from '../../lib/opwFinal'

/*
 * Open PO Working step 7 (2026-12-07): final actions. Take action dialog (the design's ActionModal: every action with its
 * loss, the recommendation picked, an override needs a reason + remark), the Final action cell, the PO's activity log and
 * the recommendation accuracy card. A decision record only: the backend never touches Uniware or the PO tables.
 */

const ACCURACY_DAYS = 30
const HOLD_DEFAULT = 1
const inrShort = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : `₹${Math.round(v).toLocaleString('en-IN')}`)
const fmtShort = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '—')
const fmtWhen = (d: string) => new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
const inputCls = 'h-9 w-full rounded-[var(--radius)] border border-line bg-surface px-2.5 text-[13px] text-ink-900 outline-none focus:border-primary disabled:opacity-60'

/** The Final action column: what was decided, by whom; override = warning mark with the reason; flags. */
export function FinalCell({ f }: { f: OpwFinal | null }) {
  if (!f) return <span className="text-[12px] text-ink-400">{F.NOT_DECIDED}</span>
  const warn = f.stale ? F.STALE : f.holdPassed ? F.HOLD_PASSED : null
  return (
    <div className="leading-tight" title={`${f.actionText}${f.by ? ` · ${f.by}` : ''} · ${fmtWhen(f.at)}${f.isOverride ? `\n${F.OVERRIDDEN}: ${f.reason ?? ''}${f.remark ? ` (${f.remark})` : ''}` : ''}`}>
      <div className="flex items-center gap-1 text-[12.5px] font-medium text-ink-900">
        {f.isOverride ? <AlertTriangle className="size-3.5 shrink-0 text-warn" /> : <CheckCircle2 className="size-3.5 shrink-0 text-ok" />}
        <span className="truncate">{f.actionText}</span>
      </div>
      <div className="truncate text-[11px] text-ink-400">{f.isOverride ? f.reason : f.by ?? ''}</div>
      {warn && <div className="text-[11px] font-medium text-warn">{warn}</div>}
    </div>
  )
}

/** The design's ActionModal on real options: radio per action with its loss; the recommendation picked; override = reason + remark. */
export function TakeActionModal({ r, runId, mothers, onClose }: { r: OpwOpenPo; runId: number; mothers: string[]; onClose: () => void }) {
  const qc = useQueryClient()
  const plan = useQuery({ queryKey: ['po-working', 'engine-po', r.uid, runId], queryFn: ({ signal }) => getOpwEnginePo(r.uid, signal) })
  const settings = useQuery({ queryKey: OPW_KEYS.SETTINGS, queryFn: ({ signal }) => getOpwSettings(signal) })
  const rec = r.engine?.recommended ?? null
  const [action, setAction] = useState<string>(r.final?.action ?? (rec && (OPW_FINAL_ACTIONS as readonly string[]).includes(rec) ? rec : 'allocate'))
  const options = plan.data?.options ?? []
  const optionOf = (a: string) => options.find((o) => o.option === a)
  const [days, setDays] = useState<string>(() => String(r.engine?.recommended === 'hold' ? (optionOf('hold')?.days ?? HOLD_DEFAULT) : HOLD_DEFAULT))
  const recallChoices = [...new Set([...(optionOf('transfer')?.from ?? []), ...mothers])].filter((m) => m && m !== r.warehouse)
  const [from, setFrom] = useState<string>('')
  const [date, setDate] = useState<string>('')
  const [reason, setReason] = useState('')
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const reasons = (settings.data?.settings.overrideReasons ?? '').split(';').map((x) => x.trim()).filter(Boolean)
  const override = action !== rec
  const recallFrom = from || recallChoices[0] || ''
  const missing = (override && (!reason || !remark.trim())) || (action === 'transfer' && !recallFrom) || (action === 'appointment_change' && !date)

  const save = async () => {
    setBusy(true); setErr('')
    try {
      await takeOpwFinalAction({
        uid: r.uid, runId, action, remark: remark.trim() || undefined, reason: override ? reason : undefined,
        days: action === 'hold' ? Number(days) : undefined, from: action === 'transfer' ? recallFrom : undefined, date: action === 'appointment_change' ? date : undefined,
      })
      void qc.invalidateQueries({ queryKey: OPW_KEYS.OPEN }); void qc.invalidateQueries({ queryKey: OPW_KEYS.LOG(r.uid) })
      void qc.invalidateQueries({ queryKey: OPW_KEYS.ACCURACY }); void qc.invalidateQueries({ queryKey: OPW_KEYS.ENGINE })
      onClose()
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <Modal open onClose={onClose} title={F.TITLE(r.poNumber)} sub={F.SUB}
      footer={<>
        <span className="mr-auto text-[11.5px] text-ink-400">{F.LOGGED}</span>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={busy || missing || !plan.data} onClick={() => void save()}>{busy ? F.SAVING : F.SAVE}</Button>
      </>}>
      {plan.error ? <div className="text-[12.5px] text-crit">{errorText(plan.error)}</div> : !plan.data ? <div className="text-[12.5px] text-ink-400">Loading the options…</div> : (
        <div className="space-y-3">
          {plan.data.decision && <div className="rounded-[var(--radius-card)] border border-primary/30 bg-primary-soft/40 px-3 py-2 text-[12.5px] text-ink-900"><Sparkles className="mr-1 inline size-3.5 text-primary" />{plan.data.decision}</div>}
          <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line">
            {OPW_FINAL_ACTIONS.map((a) => {
              const o = optionOf(a)
              const on = action === a
              return (
                <label key={a} className={`flex cursor-pointer items-start gap-3 px-3 py-2.5 ${on ? 'bg-primary-soft/40' : 'hover:bg-canvas'}`}>
                  <input type="radio" name="opw-action" className="mt-1" checked={on} onChange={() => setAction(a)} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[13px] font-medium text-ink-900">
                      {o ? opwOptionText(o) : OPW_OPTION_LABEL[a]}
                      {a === rec && <Badge tone="primary">{F.RECOMMENDED}</Badge>}
                      {o && !o.feasible && <Badge tone="neutral">not in time</Badge>}
                    </div>
                    <div className="text-[11.5px] text-ink-400">{o?.note ?? ''}{o?.whyNot && a !== rec ? ` · ${o.whyNot}` : ''}</div>
                    {on && a === 'hold' && (
                      <div className="mt-2 flex items-center gap-2 text-[12px]"><span className="text-ink-600">{F.HOLD_DAYS}</span>
                        <input type="number" min={0} max={60} value={days} onChange={(e) => setDays(e.target.value)} className={`${inputCls} tnum w-24`} /></div>
                    )}
                    {on && a === 'transfer' && (
                      <div className="mt-2 flex items-center gap-2 text-[12px]"><span className="text-ink-600">{F.RECALL_FROM}</span>
                        <select value={recallFrom} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} w-56`}>
                          {recallChoices.map((m) => <option key={m} value={m}>{m}</option>)}
                        </select></div>
                    )}
                    {on && a === 'appointment_change' && (
                      <div className="mt-2 flex items-center gap-2 text-[12px]"><span className="text-ink-600">{F.APPOINTMENT}</span>
                        <input type="date" min={plan.data?.runDay ?? undefined} value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} w-44`} /></div>
                    )}
                  </div>
                  <div className={`tnum text-right text-[12.5px] font-semibold ${o?.loss ? 'text-crit' : 'text-ink-400'}`}>{o ? (o.loss === null ? 'depends' : inrShort(o.loss)) : '—'}<div className="text-[10.5px] font-normal text-ink-400">loss</div></div>
                </label>
              )
            })}
          </div>
          {override ? (
            <div className="space-y-2 rounded-[var(--radius-card)] border border-warn/40 bg-warn/5 p-3">
              <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-900"><AlertTriangle className="size-3.5 text-warn" />{F.OVERRIDE_TITLE}</div>
              <select value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls}>
                <option value="">{F.REASON_PICK}</option>
                {reasons.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
              <textarea rows={3} maxLength={1000} placeholder={F.REMARK_HINT} value={remark} onChange={(e) => setRemark(e.target.value)} className={`${inputCls} h-auto py-2`} />
            </div>
          ) : (
            <textarea rows={2} maxLength={1000} placeholder={F.REMARK_OPTIONAL} value={remark} onChange={(e) => setRemark(e.target.value)} className={`${inputCls} h-auto py-2`} />
          )}
          {err && <div className="text-[12.5px] text-crit">{err}</div>}
        </div>
      )}
    </Modal>
  )
}

/** The PO's activity log: every final action + each change of the engine's recommendation, newest first. */
export function ActivityLog({ uid }: { uid: number }) {
  const q = useQuery({ queryKey: OPW_KEYS.LOG(uid), queryFn: ({ signal }) => getOpwFinalLog(uid, signal) })
  if (q.error) return <div className="text-[12.5px] text-crit">{errorText(q.error)}</div>
  if (!q.data) return <div className="text-[12.5px] text-ink-400">Loading…</div>
  if (!q.data.items.length) return <div className="text-[12.5px] text-ink-400">{F.LOG_EMPTY}</div>
  return (
    <ol className="space-y-2 border-l border-line pl-4 text-[12.5px]">
      {q.data.items.map((i) => (
        <li key={`${i.kind}-${i.kind === 'final' ? i.id : i.runId}`} className="relative">
          <span className={`absolute -left-[21px] top-1 size-2.5 rounded-full ${i.kind === 'final' ? (i.isOverride ? 'bg-warn' : 'bg-ok') : 'bg-primary/60'}`} />
          <div className="text-[11px] text-ink-400">{fmtWhen(i.at)}{i.kind === 'final' && i.by ? ` · ${i.by}` : ''}{i.kind === 'final' && i.source === 'bulk' ? ' · bulk accept' : ''}</div>
          {i.kind === 'final' ? (
            <div className="text-ink-900">
              <span className="font-medium">{F.LOG_FINAL}: {i.actionText}</span>
              {!i.isCurrent && <span className="ml-1.5 text-[11px] text-ink-400">(replaced)</span>}
              <div className="text-[11.5px] text-ink-600">{F.RECOMMENDED}: {i.recommendedText ?? 'none'}{i.isOverride ? ` · ${F.OVERRIDDEN}: ${i.reason ?? ''}` : ''}</div>
              {i.remark && <div className="text-[11.5px] italic text-ink-600">“{i.remark}”</div>}
            </div>
          ) : (
            <div className="text-ink-600">{F.LOG_RECO}: <span className="font-medium text-ink-900">{i.text ?? 'none'}</span>{i.loss > 0 ? ` · loss ${inrShort(i.loss)}` : ''}</div>
          )}
        </li>
      ))}
    </ol>
  )
}

/** The header card (was locked "step 7"): accepted % in 30 days + a breakdown by reason / action. */
export function AccuracyCard() {
  const q = useQuery({ queryKey: [...OPW_KEYS.ACCURACY, ACCURACY_DAYS], queryFn: ({ signal }) => getOpwAccuracy(ACCURACY_DAYS, signal) })
  const [open, setOpen] = useState(false)
  const a = q.data
  const pct = a?.acceptedPct ?? null
  return (
    <Card className="flex items-center gap-4 px-4 py-3">
      <div>
        <div className="text-[11px] font-medium uppercase tracking-wide text-ink-400">{F.TRACK_TITLE(ACCURACY_DAYS)}</div>
        <div className="mt-0.5 max-w-[260px] text-[12.5px] text-ink-600">{a && a.total ? F.TRACK_LINE(pct, a.total) : q.error ? errorText(q.error) : F.TRACK_EMPTY}</div>
        <div className="mt-1.5 h-1.5 w-56 overflow-hidden rounded-full bg-alt"><div className="h-full rounded-full bg-ok" style={{ width: `${pct ?? 0}%` }} /></div>
      </div>
      <button type="button" disabled={!a?.total} onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-primary disabled:text-ink-400">
        {F.BREAKDOWN} <ArrowRight className="size-3.5" />
      </button>
      {open && a && (
        <Modal open onClose={() => setOpen(false)} title={F.TRACK_TITLE(a.days)} sub={F.TRACK_LINE(a.acceptedPct, a.total)}>
          <div className="space-y-5 text-[12.5px]">
            <section>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-600">{F.BY_ACTION}</h3>
              <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line">
                {a.byAction.map((x) => (
                  <div key={x.recommended} className="flex items-center gap-3 px-3 py-2">
                    <span className="flex-1">{x.label}</span>
                    <span className="tnum text-ink-600">{x.accepted} / {x.total}</span>
                    <span className="w-12 text-right tnum font-semibold">{x.acceptedPct ?? '—'}%</span>
                  </div>
                ))}
              </div>
            </section>
            <section>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-600">{F.BY_REASON} ({a.overridden})</h3>
              {a.byReason.length ? (
                <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line">
                  {a.byReason.map((x) => (
                    <div key={x.reason} className="flex items-center gap-3 px-3 py-2"><span className="flex-1">{x.reason}</span><span className="tnum font-semibold">{x.count}</span></div>
                  ))}
                </div>
              ) : <div className="text-ink-400">No overrides.</div>}
            </section>
          </div>
        </Modal>
      )}
    </Card>
  )
}

/** The current final action in the drawer's facts. */
export function FinalFact({ f }: { f: OpwFinal | null }) {
  if (!f) return <span className="text-ink-400">{F.NOT_DECIDED}</span>
  return (
    <span className="inline-flex items-center gap-1">
      {f.isOverride ? <AlertTriangle className="size-3.5 text-warn" /> : <CheckCircle2 className="size-3.5 text-ok" />}{f.actionText}
      {f.holdUntil && <span className="inline-flex items-center gap-0.5 text-[11px] text-ink-400"><Clock className="size-3" />{fmtShort(f.holdUntil)}</span>}
    </span>
  )
}
