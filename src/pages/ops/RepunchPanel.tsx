import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Check, Loader2, RotateCcw, Send, Trash2, Undo2, X } from 'lucide-react'
import { Badge } from '../../components/ui'
import { FileViewer } from '../../components/FileViewer'
import { SelectBox } from '../../components/pickers'
import { ApiError } from '../../api/client'
import { checkRepunch, getPoFile, getRepunch, requestRepunch, requestSoCancel, type RepunchBody, type RepunchCheck, type RepunchIssue, type RepunchLine, type RepunchView } from '../../api/poReview'
import { REPUNCH_TEXT as T, SO_TEXT as S } from '../../constants/poReview'
import { istDateTime } from '../../lib/time'
import { SkuPicker } from './SkuPicker'

/*
 * Re-punch a processed PO's sale order (user 2026-11-03): Uniware refused it. Full screen like Verify: the original PO
 * on the left, the sale order on the right. The new code (same code + _1 .. _5) is shown, never typed; pick the reason
 * (+ note), change the location or a line (SKU, qty, sale price, MRP) or remove a line (no new lines). Check runs the
 * same checks as review on the changes (nothing saved; issues at the top, acceptable ones with a remark); Send for
 * approval puts it on the Approvals page (kind Re-punch).
 * 2026-12-16: the same panel also cancels the sale order (Cancel tab: a PO Overview cancel status + note); both go to COPT.
 * Bulk orders: re-punch = code only (lines / location locked).
 */

type Edit = { pep?: string; qty?: string; rate?: string; mrp?: string }
const money = (v: number | '' | null | undefined) => (v === '' || v === null || v === undefined ? '—' : `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`)
const issueKey = (i: Pick<RepunchIssue, 'type' | 'lineNo' | 'field'>) => `${i.type}|${i.lineNo ?? ''}|${i.field ?? ''}`
const shown = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '—')
const numOr = (v: string | undefined): number | undefined => (v === undefined || v.trim() === '' || !Number.isFinite(Number(v)) ? undefined : Number(v))

export function RepunchPanel({ uploadId, canEdit, initialMode = 'repunch', onClose, onDone }: {
  uploadId: string
  canEdit: boolean
  /** Which tab opens first (2026-12-16). */
  initialMode?: 'repunch' | 'cancel'
  onClose: () => void
  /** After sending: the message to show, and the list reloads. */
  onDone: (message: string) => void
}) {
  const [data, setData] = useState<RepunchView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [locationId, setLocationId] = useState('')
  const [edits, setEdits] = useState<Map<string, Edit>>(new Map())
  const [removed, setRemoved] = useState<Set<string>>(new Set())
  const [accept, setAccept] = useState<Map<string, string>>(new Map())
  const [checked, setChecked] = useState<{ key: string; result: RepunchCheck } | null>(null)
  const [busy, setBusy] = useState<'check' | 'send' | null>(null)
  const [mode, setMode] = useState<'repunch' | 'cancel'>(initialMode)
  const [cancelStatus, setCancelStatus] = useState('')
  const load = useCallback((signal: AbortSignal) => getPoFile(uploadId, signal), [uploadId])

  useEffect(() => {
    const ctrl = new AbortController()
    getRepunch(uploadId, ctrl.signal)
      .then((d) => { setData(d); setRemoved(new Set(d.lines.filter((l) => l.removed).map((l) => l.lineNo))) })
      .catch((e: unknown) => { if (!ctrl.signal.aborted) setError(e instanceof ApiError ? e.message : String(e)) })
    return () => ctrl.abort()
  }, [uploadId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, busy])

  const reasonLabel = data?.reasons.find((r) => r.value === reason)?.label ?? ''
  const locLabel = (l: RepunchView['locations'][number]) => [l.locationCode, l.facilityCode, l.pincode].filter(Boolean).join(' · ')
  const currentLoc = data?.location?.detailsChannelId ?? ''

  // The request: only what differs from the sale order now.
  const body = useMemo((): RepunchBody | null => {
    if (!data) return null
    const lines = data.lines.flatMap((l) => {
      const e = edits.get(l.lineNo)
      if (!e || l.removed || removed.has(l.lineNo)) return []
      const out: NonNullable<RepunchBody['lines']>[number] = { lineNo: l.lineNo }
      if (e.pep !== undefined && e.pep !== l.pepCode) out.pepCode = e.pep
      const qty = numOr(e.qty), rate = numOr(e.rate), mrp = numOr(e.mrp)
      if (qty !== undefined && qty !== l.qty) out.qty = qty
      if (rate !== undefined && rate !== l.rate) out.rate = rate
      if (mrp !== undefined && mrp !== l.mrp) out.mrp = mrp
      return Object.keys(out).length > 1 ? [out] : []
    })
    const issues = checked?.result.issues ?? []
    return {
      reason,
      note: note.trim() || undefined,
      location: locationId && locationId !== currentLoc ? { detailsChannelId: locationId } : undefined,
      lines,
      removeLines: [...removed].filter((n) => !data.lines.find((l) => l.lineNo === n)?.removed),
      accept: issues.filter((i) => i.canAccept && accept.get(issueKey(i))?.trim()).map((i) => ({ type: i.type, lineNo: i.lineNo, field: i.field, remark: accept.get(issueKey(i))!.trim() })),
    }
  }, [data, edits, removed, reason, note, locationId, currentLoc, accept, checked])
  const bodyKey = JSON.stringify(body)
  const fresh = checked?.key === bodyKey
  const noteMissing = reason === 'other' && !note.trim()
  const open = fresh ? checked.result.issues.filter((i) => !i.accepted) : []
  const canSend = canEdit && !data?.blocked && fresh && !open.length && !!reason && !noteMissing

  const run = async (what: 'check' | 'send') => {
    if (!body) return
    setBusy(what)
    setError(null)
    try {
      if (what === 'check') setChecked({ key: bodyKey, result: await checkRepunch(uploadId, body) })
      else {
        const r = await requestRepunch(uploadId, body)
        onDone(T.SENT(data?.poNumber ?? uploadId, r.nextCode))
        onClose()
      }
    } catch (e) {
      const open = e instanceof ApiError ? (e.details as { openIssues?: RepunchIssue[] } | undefined)?.openIssues : undefined
      setError(e instanceof ApiError ? `${e.message}${open?.length ? `: ${open.map((i) => i.message).join('; ')}` : ''}` : String(e))
    } finally {
      setBusy(null)
    }
  }

  const sendCancel = async () => {
    setBusy('send')
    setError(null)
    try {
      await requestSoCancel(uploadId, { status: cancelStatus, note: note.trim() || undefined })
      onDone(S.CANCEL_SENT(data?.poNumber ?? uploadId))
      onClose()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const setEdit = (lineNo: string, k: keyof Edit, v: string) => setEdits((m) => new Map(m).set(lineNo, { ...m.get(lineNo), [k]: v }))
  const toggleRemove = (lineNo: string) => setRemoved((s) => { const x = new Set(s); if (x.has(lineNo)) x.delete(lineNo); else x.add(lineNo); return x })
  const shownLines: RepunchLine[] = fresh ? checked.result.lines : (data?.lines ?? [])
  const lockedBy = mode === 'cancel' ? data?.cancelBlocked : data?.blocked
  // bulk: code only (its lines + address stay as ordered)
  const editable = canEdit && !lockedBy && !data?.bulk
  const input = 'h-7 w-20 rounded-md border border-line bg-surface px-1.5 text-right text-[12.5px] focus:border-primary focus:outline-none disabled:bg-alt'
  const th = 'sticky top-0 z-10 border-b border-primary/20 bg-primary-soft px-2 py-1.5 text-left text-[11px] font-semibold text-primary whitespace-nowrap'
  const td = 'border-b border-line/70 px-2 py-1 align-middle'
  const value = (l: RepunchLine, k: 'qty' | 'rate' | 'mrp') => edits.get(l.lineNo)?.[k] ?? (data?.lines.find((x) => x.lineNo === l.lineNo)?.[k] ?? '').toString()

  return createPortal(
    <div className="pf-backdrop-in fixed inset-0 z-[60] flex bg-ink-900/50 p-3 backdrop-blur-[1px] sm:p-5" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="flex min-h-0 w-full flex-col overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-2xl">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <RotateCcw className="size-5 text-primary" />
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold text-ink-900">{mode === 'cancel' ? S.CANCEL_TITLE : T.TITLE}</div>
            <div className="truncate text-[12px] text-ink-600">{data?.poNumber ?? uploadId} · {data?.channel ?? ''}</div>
          </div>
          <button onClick={onClose} disabled={!!busy} className="rounded-md p-1 text-ink-400 hover:bg-alt hover:text-ink-900"><X className="size-5" /></button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-2">
          <div className="flex min-h-[320px] flex-col">
            {data ? <FileViewer load={load} fileName={data.fileName} type={data.fileType} /> : <div className="flex-1 rounded-[var(--radius-card)] bg-[#323639]" />}
          </div>

          <div className="flex min-h-0 flex-col overflow-hidden rounded-[var(--radius-card)] border border-line">
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-[13px]">
              {/* errors first (user 2026-11-03: errors at the top) */}
              {error && <div className="flex items-start gap-2 rounded-[var(--radius)] bg-crit-soft px-3 py-2 text-[12.5px] text-crit"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{error}</div>}
              {lockedBy && <div className="flex items-start gap-2 rounded-[var(--radius)] bg-warn-soft px-3 py-2 text-[12.5px] text-warn"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{lockedBy.message}</div>}
              {data && canEdit && (
                <div className="inline-flex rounded-md border border-line p-0.5 text-[12.5px]">
                  {(['repunch', 'cancel'] as const).map((k) => (
                    <button key={k} type="button" onClick={() => setMode(k)} disabled={!!busy}
                      className={`rounded px-3 py-1 font-semibold ${mode === k ? 'bg-primary text-white' : 'text-ink-600 hover:bg-alt'}`}>{k === 'repunch' ? S.MODE_REPUNCH : S.MODE_CANCEL}</button>
                  ))}
                </div>
              )}
              {data && <div className="text-[12px] text-ink-600">{S.UNIWARE_LINE(data.uniware)}{mode === 'repunch' && !data.uniware.cancelled && data.uniware.seen ? ` · ${S.REPUNCH_RULE}` : ''}</div>}
              {mode === 'repunch' && fresh && (open.length ? (
                <div className="space-y-2 rounded-[var(--radius)] border border-crit/30 bg-crit-soft/50 px-3 py-2">
                  <div className="text-[12.5px] font-semibold text-crit">{T.ISSUES(open.length)}</div>
                  {checked.result.issues.map((i) => (
                    <div key={issueKey(i)} className="text-[12.5px]">
                      <div className={i.accepted ? 'text-ink-400 line-through' : 'text-crit'}>{i.lineNo ? `Line ${i.lineNo}: ` : ''}{i.message}</div>
                      {i.canAccept && (
                        <input value={accept.get(issueKey(i)) ?? ''} onChange={(e) => setAccept((m) => new Map(m).set(issueKey(i), e.target.value))} disabled={!editable}
                          placeholder={`${T.ACCEPT}: ${T.ACCEPT_PLACEHOLDER}`} className="mt-1 h-7 w-full rounded-md border border-line bg-surface px-2 text-[12.5px] focus:border-primary focus:outline-none" />
                      )}
                    </div>
                  ))}
                </div>
              ) : <div className="flex items-center gap-2 rounded-[var(--radius)] bg-ok-soft px-3 py-2 text-[12.5px] font-semibold text-ok"><Check className="size-4" />{T.NO_ISSUES}</div>)}

              {!data ? (!error && <div className="p-6 text-center text-ink-600">{T.LOADING}</div>) : mode === 'cancel' ? (
                <div className="space-y-3">
                  <div>
                    <div className="text-[11px] text-ink-400">{S.CODE}</div>
                    <div className="font-mono text-[13px] font-semibold text-ink-900">{data.currentCode}</div>
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] text-ink-400">{S.CANCEL_STATUS}</div>
                    <SelectBox value={cancelStatus} options={data.cancelStatuses} placeholder={S.CANCEL_STATUS_PICK} allowEmpty={false} onChange={setCancelStatus} />
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] text-ink-400">{S.NOTE}</div>
                    <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} disabled={!canEdit || !!lockedBy} placeholder={S.CANCEL_NOTE_PLACEHOLDER}
                      className="w-full rounded-md border border-line bg-surface px-2 py-1.5 text-[12.5px] focus:border-primary focus:outline-none" />
                  </div>
                  <p className="rounded-[var(--radius)] bg-alt px-3 py-2 text-[12px] text-ink-600">{S.CANCEL_HINT}</p>
                </div>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <div className="text-[11px] text-ink-400">{T.CODE}</div>
                      <div className="font-mono text-[13px]"><span className="text-ink-400 line-through">{data.currentCode}</span> → <span className="font-semibold text-primary">{data.nextCode}</span></div>
                      <div className="text-[11px] text-ink-400">{T.CODE_HINT(data.attempt, data.max)}</div>
                    </div>
                    <div>
                      <div className="mb-1 text-[11px] text-ink-400">{T.REASON}</div>
                      <SelectBox value={reasonLabel} options={data.reasons.map((r) => r.label)} placeholder={T.REASON_PICK} allowEmpty={false}
                        onChange={(l) => setReason(data.reasons.find((r) => r.label === l)?.value ?? '')} />
                    </div>
                    <div className="sm:col-span-2">
                      <div className="mb-1 text-[11px] text-ink-400">{T.NOTE}</div>
                      <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} disabled={!canEdit || !!lockedBy} placeholder={T.NOTE_PLACEHOLDER}
                        className={`w-full rounded-md border bg-surface px-2 py-1.5 text-[12.5px] focus:border-primary focus:outline-none ${noteMissing ? 'border-crit' : 'border-line'}`} />
                      {noteMissing && <div className="text-[11px] text-crit">{T.NOTE_REQUIRED}</div>}
                    </div>
                    {!data.bulk && (<div className="sm:col-span-2">
                      <div className="mb-1 text-[11px] text-ink-400">{T.LOCATION}</div>
                      <SelectBox value={locLabel(data.locations.find((l) => l.detailsChannelId === (locationId || currentLoc)) ?? { detailsChannelId: '', locationCode: null, customerCode: null, facilityCode: null, address: null, pincode: null })}
                        options={data.locations.map(locLabel)} allowEmpty={false}
                        onChange={(l) => setLocationId(data.locations.find((x) => locLabel(x) === l)?.detailsChannelId ?? '')} />
                    </div>)}
                  </div>

                  <div>
                    <div className="mb-1 flex items-baseline gap-2"><span className="text-[12px] font-semibold text-ink-900">{T.LINES}</span><span className="text-[11px] text-ink-400">{data.bulk ? S.BULK_NOTE : T.NO_ADD}</span></div>
                    <div className="overflow-x-auto rounded-[var(--radius)] border border-line">
                      <table className="w-full text-[12.5px]">
                        <thead><tr>{T.COLS.map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
                        <tbody>
                          {shownLines.map((l) => {
                            const gone = removed.has(l.lineNo)
                            const was = data.lines.find((x) => x.lineNo === l.lineNo)
                            return (
                              <tr key={l.lineNo} className={gone ? 'bg-crit-soft/40 text-ink-400' : ''}>
                                <td className={td}>{l.lineNo}</td>
                                <td className={`${td} max-w-[160px]`}><div className="truncate font-mono text-[11.5px]" title={l.description}>{l.channelSkuCode}</div><div className="truncate text-[11px] text-ink-400" title={l.description}>{l.description}</div></td>
                                <td className={`${td} min-w-[160px]`}>
                                  {gone ? <span className="font-mono line-through">{was?.punchCode}</span> : (
                                    <SkuPicker value={edits.get(l.lineNo)?.pep ?? was?.pepCode ?? ''} options={data.skuOptions} disabled={!editable} invalid={!(edits.get(l.lineNo)?.pep ?? was?.pepCode)}
                                      onChange={(pep) => setEdit(l.lineNo, 'pep', pep)} />
                                  )}
                                </td>
                                {(['qty', 'rate', 'mrp'] as const).map((k) => (
                                  <td key={k} className={td}>
                                    <input value={value(l, k)} onChange={(e) => setEdit(l.lineNo, k, e.target.value)} disabled={!editable || gone} inputMode="decimal"
                                      className={`${input} ${String(was?.[k] ?? '') !== value(l, k) ? 'border-primary bg-primary-soft font-semibold text-primary' : ''}`} />
                                  </td>
                                ))}
                                <td className={`${td} whitespace-nowrap text-right`}>{gone ? T.REMOVED : money(l.lineValue)}</td>
                                <td className={td}>
                                  {editable && (
                                    <button type="button" onClick={() => toggleRemove(l.lineNo)} title={gone ? T.RESTORE : T.REMOVE} disabled={!!was?.removed}
                                      className="rounded p-1 text-ink-400 hover:bg-alt hover:text-crit disabled:opacity-40">{gone ? <Undo2 className="size-4" /> : <Trash2 className="size-4" />}</button>
                                  )}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                    {fresh && <div className="mt-1 text-right text-[12px] text-ink-600">{T.TOTAL}: <span className="font-semibold text-ink-900">{money(checked.result.totals.ourValue)}</span></div>}
                  </div>

                  {fresh && (
                    <div className="rounded-[var(--radius)] bg-alt px-3 py-2 text-[12px] text-ink-600">
                      <div className="font-semibold text-ink-900">{T.CHANGES}</div>
                      {checked.result.changes.location && <div>Location: {checked.result.changes.location.from} → {checked.result.changes.location.to}</div>}
                      {checked.result.changes.lines.map((l) => <div key={l.lineNo}>Line {l.lineNo}: {l.changes.map((c) => `${c.field} ${shown(c.from)} → ${shown(c.to)}`).join(', ')}</div>)}
                      {checked.result.changes.removed.map((l) => <div key={l.lineNo} className="text-crit">Line {l.lineNo} removed ({l.channelSkuCode})</div>)}
                      <div className="mt-1">{!checked.result.changes.location && !checked.result.changes.lines.length && !checked.result.changes.removed.length ? T.CODE_ONLY : T.NEEDS_VERIFY}</div>
                    </div>
                  )}

                  {data.history.length > 0 && (
                    <div>
                      <div className="mb-1 text-[12px] font-semibold text-ink-900">{T.HISTORY}</div>
                      <ul className="space-y-1 text-[12px] text-ink-600">
                        {data.history.map((h) => (
                          <li key={h.submissionId} className="flex flex-wrap items-center gap-2">
                            <Badge tone={h.status === 'approved' ? 'ok' : h.status === 'pending' ? 'warn' : 'neutral'}>{T.STATUS[h.status] ?? h.status}</Badge>
                            <span className="font-mono">{h.fromCode}{h.action !== 'cancel' && h.toCode ? ` → ${h.toCode}` : ''}</span><span>{h.action === 'cancel' ? `${S.MODE_CANCEL}: ${h.reason}` : h.reason}</span>
                            <span className="text-ink-400">{h.by} · {istDateTime(h.at)}{h.remark ? ` · ${h.remark}` : ''}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
            {canEdit && data && !lockedBy && mode === 'cancel' && (
              <div className="flex items-center justify-end gap-2 border-t border-line px-3 py-2">
                <button type="button" onClick={() => void sendCancel()} disabled={!!busy || !cancelStatus}
                  className="pf-press inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] bg-crit px-3 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-50">
                  {busy === 'send' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}{busy === 'send' ? S.SENDING : S.SEND_CANCEL}
                </button>
              </div>
            )}
            {canEdit && data && !lockedBy && mode === 'repunch' && (
              <div className="flex items-center justify-end gap-2 border-t border-line px-3 py-2">
                {!fresh && checked && <span className="mr-auto text-[11.5px] text-warn">{T.NEEDS_CHECK}</span>}
                <button type="button" onClick={() => void run('check')} disabled={!!busy || !reason || noteMissing} title={T.CHECK_HINT}
                  className="pf-press inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] border border-primary/50 px-3 text-[13px] font-semibold text-primary hover:bg-primary-soft disabled:opacity-50">
                  {busy === 'check' ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}{busy === 'check' ? T.CHECKING : T.CHECK}
                </button>
                <button type="button" onClick={() => void run('send')} disabled={!!busy || !canSend} title={!fresh ? T.NEEDS_CHECK : undefined}
                  className="pf-press inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] bg-primary px-3 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-50">
                  {busy === 'send' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}{busy === 'send' ? T.SENDING : T.SEND}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
