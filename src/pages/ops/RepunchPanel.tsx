import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Ban, Check, Info, Loader2, RotateCcw, Send, Trash2, Undo2, X } from 'lucide-react'
import { Badge } from '../../components/ui'
import { FileViewer } from '../../components/FileViewer'
import { SelectBox } from '../../components/pickers'
import { textareaCls } from '../../components/kit'
import { ApiError } from '../../api/client'
import { checkRepunch, getPoFile, getRepunch, requestRepunch, requestSoCancel, type RepunchBody, type RepunchCheck, type RepunchIssue, type RepunchLine, type RepunchView } from '../../api/poReview'
import { REPUNCH_TEXT as T, SO_STAGE_TEXT as SS, SO_TEXT as S } from '../../constants/poReview'
import { SoStageLine } from '../../components/SoStageLine'
import { istDateTime } from '../../lib/time'
import { SkuPicker } from './SkuPicker'
import { ChannelSelect } from './ChannelSelect'
import { useAuth } from '../../auth/AuthContext'
import { canDecideSo } from '../../lib/soActions'

/*
 * Re-punch a processed PO's sale order (user 2026-11-03): Uniware refused it. Full screen like Verify: the original PO
 * on the left, the sale order on the right. The new code (same code + _1 .. _5) is shown, never typed; pick the reason
 * (+ note), change the location or a line (SKU, qty, sale price, MRP) or remove a line (no new lines). Check runs the
 * same checks as review on the changes (nothing saved; issues at the top, acceptable ones with a remark); Send for
 * approval puts it on the Approvals page (kind Re-punch).
 * 2026-12-16: the same panel also cancels the sale order (Cancel tab: a PO Overview cancel status + note); both go to COPT.
 * Bulk orders: re-punch = the code, and the Uniware channel (2026-12-31); lines / location locked.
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
  // 2026-12-28: ship from another warehouse, apart from the location ('' = not picked)
  const [facility, setFacility] = useState('')
  const [edits, setEdits] = useState<Map<string, Edit>>(new Map())
  const [removed, setRemoved] = useState<Set<string>>(new Set())
  const [accept, setAccept] = useState<Map<string, string>>(new Map())
  const [checked, setChecked] = useState<{ key: string; result: RepunchCheck } | null>(null)
  const [busy, setBusy] = useState<'check' | 'send' | null>(null)
  const [mode, setMode] = useState<'repunch' | 'cancel'>(initialMode)
  // 2026-12-31: a bulk order's Uniware channel (null = as it is)
  const [channel, setChannel] = useState<string | null>(null)
  const [cancelStatus, setCancelStatus] = useState('')
  const [cancelReason, setCancelReason] = useState('')
  // smooth close (2026-12-16 polish): fade / shrink out, then close
  const [leaving, setLeaving] = useState(false)
  const close = useCallback(() => { setLeaving(true); window.setTimeout(onClose, 180) }, [onClose])
  const load = useCallback((signal: AbortSignal) => getPoFile(uploadId, signal), [uploadId])
  // Settings > Sale orders (2026-12-16): only the switched-on sides; approval off + a decider = applies at once
  const auth = useAuth()
  const decider = canDecideSo('user' in auth ? auth.user : undefined)
  const so = data?.settings
  const allowed = (['repunch', 'cancel'] as const).filter((k) => !so || (k === 'repunch' ? so.repunchEnabled : so.cancelEnabled))
  const direct = !!so && decider && (mode === 'repunch' ? !so.repunchApproval : !so.cancelApproval)
  useEffect(() => { if (allowed.length && !allowed.includes(mode)) setMode(allowed[0]) }, [allowed, mode])

  useEffect(() => {
    const ctrl = new AbortController()
    getRepunch(uploadId, ctrl.signal)
      .then((d) => { setData(d); setRemoved(new Set(d.lines.filter((l) => l.removed).map((l) => l.lineNo))) })
      .catch((e: unknown) => { if (!ctrl.signal.aborted) setError(e instanceof ApiError ? e.message : String(e)) })
    return () => ctrl.abort()
  }, [uploadId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && close()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [close, busy])

  const reasonLabel = data?.reasons.find((r) => r.value === reason)?.label ?? ''
  const locLabel = (l: RepunchView['locations'][number]) => [l.locationCode, l.facilityCode, l.pincode].filter(Boolean).join(' · ')
  const currentLoc = data?.location?.detailsChannelId ?? ''
  const moved = !!locationId && locationId !== currentLoc
  const locMaster = data?.locations.find((l) => l.detailsChannelId === (locationId || currentLoc))?.facilityCode ?? ''
  // nothing picked: the warehouse it ships from now; another location brings its own
  const stays = moved ? locMaster : (data?.shipFrom ?? data?.facility ?? '')
  const shipTo = facility || stays
  const facLabel = (code: string) => (code && code === data?.facility ? T.FACILITY_NOW(code) : code)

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
      note: note.trim(),
      location: locationId && locationId !== currentLoc ? { detailsChannelId: locationId } : undefined,
      facility: facility && facility !== stays ? { code: facility } : undefined,
      uniwareChannel: channel?.trim() && channel.trim() !== data.uniwareChannel ? channel.trim() : undefined,
      lines,
      removeLines: [...removed].filter((n) => !data.lines.find((l) => l.lineNo === n)?.removed),
      accept: issues.filter((i) => i.canAccept && accept.get(issueKey(i))?.trim()).map((i) => ({ type: i.type, lineNo: i.lineNo, field: i.field, remark: accept.get(issueKey(i))!.trim() })),
    }
  }, [data, edits, removed, reason, note, locationId, currentLoc, facility, stays, accept, checked, channel])
  const bodyKey = JSON.stringify(body)
  const fresh = checked?.key === bodyKey
  // re-punch v2 (2026-12-23): a remark on every request
  const noteMissing = !note.trim()
  const open = fresh ? checked.result.issues.filter((i) => !i.accepted) : []
  const canSend = canEdit && !data?.blocked && fresh && !open.length && !!reason && !noteMissing && !data?.stage?.blocked

  const run = async (what: 'check' | 'send') => {
    if (!body) return
    setBusy(what)
    setError(null)
    try {
      if (what === 'check') setChecked({ key: bodyKey, result: await checkRepunch(uploadId, body) })
      else {
        const r = await requestRepunch(uploadId, body)
        onDone(r.direct ? S.REPUNCH_DONE(data?.poNumber ?? uploadId, r.saleOrderCode ?? r.nextCode) : T.SENT(data?.poNumber ?? uploadId, r.nextCode))
        close()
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
      const r = await requestSoCancel(uploadId, { status: cancelStatus, reason: cancelReason, note: note.trim() })
      onDone(r.direct ? S.CANCEL_DONE(data?.poNumber ?? uploadId) : S.CANCEL_SENT(data?.poNumber ?? uploadId))
      close()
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
  const label = 'mb-1 text-[12px] font-medium text-ink-600'
  const uniTone = !data ? 'neutral' : data.uniware.cancelled ? 'crit' : data.uniware.dispatched ? 'neutral' : data.uniware.seen ? 'info' : 'neutral'
  const value = (l: RepunchLine, k: 'qty' | 'rate' | 'mrp') => edits.get(l.lineNo)?.[k] ?? (data?.lines.find((x) => x.lineNo === l.lineNo)?.[k] ?? '').toString()

  return createPortal(
    <div className={`${leaving ? 'pf-backdrop-out' : 'pf-backdrop-in'} fixed inset-0 z-[60] flex bg-ink-900/50 p-3 backdrop-blur-[1px] sm:p-5`} onMouseDown={(e) => e.target === e.currentTarget && !busy && close()}>
      <div className={`${leaving ? 'pf-dialog-out' : 'pf-dialog-in'} flex min-h-0 w-full flex-col overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-2xl`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <div className={`grid size-9 shrink-0 place-items-center rounded-full transition-colors duration-300 ${mode === 'cancel' ? 'bg-crit-soft text-crit' : 'bg-primary-soft text-primary'}`}>
            {mode === 'cancel' ? <Ban className="size-4" /> : <RotateCcw className="size-4" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold text-ink-900">{mode === 'cancel' ? S.CANCEL_TITLE : T.TITLE}</div>
            <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-2 text-[12px] text-ink-600">
              <span className="truncate">{data?.poNumber ?? uploadId}{data?.channel ? ` · ${data.channel}` : ''}</span>
              {data && <Badge tone={uniTone}>{S.UNIWARE_LINE(data.uniware)}</Badge>}
            </div>
          </div>
          {data && canEdit && allowed.length === 2 && (
            /* the app's sliding switch (as PO Overview): the white pill glides to the picked side */
            <div className="relative grid w-[290px] grid-cols-2 gap-1 rounded-[var(--radius)] bg-alt p-1">
              <span aria-hidden className="pf-seg-pill absolute inset-y-1 left-1 w-[calc(50%-6px)] rounded-[calc(var(--radius)-2px)] bg-surface shadow-sm ring-1 ring-line"
                style={{ transform: mode === 'repunch' ? 'translateX(0)' : 'translateX(calc(100% + 4px))' }} />
              {(['repunch', 'cancel'] as const).map((k) => (
                <button key={k} type="button" onClick={() => setMode(k)} disabled={!!busy}
                  className={`relative z-[1] flex items-center justify-center gap-1.5 rounded py-1.5 text-[12.5px] font-semibold transition-colors duration-300 ${mode === k ? 'text-ink-900' : 'text-ink-600 hover:text-ink-900'}`}>
                  {k === 'repunch' ? <RotateCcw className="size-3.5" /> : <Ban className="size-3.5" />}{k === 'repunch' ? S.MODE_REPUNCH : S.MODE_CANCEL}
                </button>
              ))}
            </div>
          )}
          <button onClick={close} disabled={!!busy} className="rounded-md p-1 text-ink-400 hover:bg-alt hover:text-ink-900"><X className="size-5" /></button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-2">
          <div className="flex min-h-[320px] flex-col">
            {data ? <FileViewer load={load} fileName={data.fileName} type={data.fileType} /> : <div className="flex-1 rounded-[var(--radius-card)] bg-[#323639]" />}
          </div>

          <div className="flex min-h-0 flex-col overflow-hidden rounded-[var(--radius-card)] border border-line">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-[13px]">
              {/* errors first (user 2026-11-03: errors at the top) */}
              {error && <div className="flex items-start gap-2 rounded-[var(--radius)] bg-crit-soft px-3 py-2 text-[12.5px] text-crit"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{error}</div>}
              {data && !allowed.length && <div className="flex items-start gap-2 rounded-[var(--radius)] bg-alt px-3 py-2 text-[12.5px] text-ink-600"><Info className="mt-0.5 size-4 shrink-0" />{S.ALL_OFF}</div>}
              {lockedBy && <div className="flex items-start gap-2 rounded-[var(--radius)] bg-warn-soft px-3 py-2 text-[12.5px] text-warn"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{lockedBy.message}</div>}
              {data?.stage && !lockedBy && <div className="rounded-[var(--radius)] border border-line bg-alt/50 px-3 py-2 text-[12.5px]"><SoStageLine s={data.stage.info} /></div>}
              {!!data?.linked?.length && (
                <div className="rounded-[var(--radius)] border border-line px-3 py-2 text-[12.5px]">
                  <div className="font-semibold text-ink-900">{SS.LINKED_TITLE}</div>
                  <div className="mb-1 text-[11.5px] text-ink-600">{SS.LINKED_SUB}</div>
                  <ul className="space-y-0.5">
                    {data.linked.map((x) => (
                      <li key={x.uploadId} className="flex flex-wrap gap-x-2">
                        <span className="font-mono">{x.saleOrderCode ?? '—'}</span>
                        <span className="text-ink-600">{x.receiverNo ? SS.LINKED_RECEIVER(x.receiverNo, x.receiverName ?? '') : x.poNumber}</span>
                        {x.facility && <span className="text-ink-400">{x.facility}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {data?.stage?.blocked && !lockedBy && <div className="flex items-start gap-2 rounded-[var(--radius)] bg-warn-soft px-3 py-2 text-[12.5px] text-warn"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{data.stage.blocked}</div>}
              {data && mode === 'repunch' && !data.uniware.cancelled && data.uniware.seen && <div className="flex items-start gap-2 rounded-[var(--radius)] bg-info-soft px-3 py-2 text-[12.5px] text-info"><Info className="mt-0.5 size-4 shrink-0" />{S.REPUNCH_RULE}</div>}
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
                <div key="cancel" className="pf-slide-from-right space-y-4">
                  <div className="rounded-[var(--radius)] border border-line bg-alt/60 px-3 py-2.5">
                    <div className="text-[11.5px] text-ink-600">{S.CODE}</div>
                    <div className="mt-0.5 font-mono text-[14px] font-semibold text-ink-900">{data.currentCode}</div>
                  </div>
                  <div>
                    <div className={label}>{S.CANCEL_STATUS}</div>
                    <SelectBox value={cancelStatus} options={data.cancelStatuses} placeholder={S.CANCEL_STATUS_PICK} allowEmpty={false} onChange={setCancelStatus} />
                  </div>
                  <div>
                    <div className={label}>{T.REASON}</div>
                    <SelectBox value={data.cancelReasons.find((r) => r.value === cancelReason)?.label ?? ''} options={data.cancelReasons.map((r) => r.label)} placeholder={SS.REASON_PICK} allowEmpty={false}
                      onChange={(l) => setCancelReason(data.cancelReasons.find((r) => r.label === l)?.value ?? '')} />
                  </div>
                  <div>
                    <div className={label}>{SS.NOTE}</div>
                    <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} disabled={!canEdit || !!lockedBy} placeholder={S.CANCEL_NOTE_PLACEHOLDER}
                      className={textareaCls} />
                  </div>
                  <p className="flex items-start gap-2 rounded-[var(--radius)] bg-alt px-3 py-2 text-[12px] text-ink-600"><Info className="mt-0.5 size-4 shrink-0 text-ink-400" />{S.CANCEL_HINT}</p>
                </div>
              ) : (
                <div key="repunch" className="pf-slide-from-left space-y-4">
                  <div className="grid items-start gap-3 sm:grid-cols-2">
                    <div className="rounded-[var(--radius)] border border-line bg-alt/60 px-3 py-2.5">
                      <div className="text-[11.5px] text-ink-600">{T.CODE}</div>
                      <div className="mt-0.5 font-mono text-[13.5px]"><span className="text-ink-400 line-through">{data.currentCode}</span> <span className="text-ink-400">→</span> <span className="font-semibold text-primary">{data.nextCode}</span></div>
                      <div className="mt-0.5 text-[11px] text-ink-400">{T.CODE_HINT(data.attempt, data.max)}</div>
                    </div>
                    <div>
                      <div className={label}>{T.REASON}</div>
                      <SelectBox value={reasonLabel} options={data.reasons.map((r) => r.label)} placeholder={T.REASON_PICK} allowEmpty={false}
                        onChange={(l) => setReason(data.reasons.find((r) => r.label === l)?.value ?? '')} />
                    </div>
                    <div className="sm:col-span-2">
                      <div className={label}>{T.NOTE}</div>
                      <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} disabled={!canEdit || !!lockedBy} placeholder={T.NOTE_PLACEHOLDER}
                        className={`${textareaCls} ${noteMissing && reason ? '!border-crit' : ''}`} />
                      {noteMissing && !!reason && <div className="text-[11px] text-crit">{T.NOTE_REQUIRED}</div>}
                    </div>
                    {!!data.uniwareChannel && (<div className="flex flex-col gap-1 sm:col-span-2">
                      <div className={label}>{T.UNIWARE_CHANNEL}</div>
                      {canEdit && !lockedBy ? <ChannelSelect value={channel ?? data.uniwareChannel} options={data.channelOptions ?? []} onChange={setChannel} /> : <span className="font-mono text-[13px]">{data.uniwareChannel}</span>}
                    </div>)}
                    {!data.bulk && (<div className="sm:col-span-2">
                      <div className={label}>{T.LOCATION}</div>
                      <SelectBox value={locLabel(data.locations.find((l) => l.detailsChannelId === (locationId || currentLoc)) ?? { detailsChannelId: '', locationCode: null, customerCode: null, facilityCode: null, address: null, pincode: null })}
                        options={data.locations.map(locLabel)} allowEmpty={false}
                        onChange={(l) => { setLocationId(data.locations.find((x) => locLabel(x) === l)?.detailsChannelId ?? ''); setFacility('') }} />
                    </div>)}
                    {!data.bulk && !!data.facilityOptions?.length && (<div className="sm:col-span-2">
                      <div className={label}>{T.FACILITY}</div>
                      <SelectBox value={facLabel(shipTo)} options={data.facilityOptions.map((f) => facLabel(f.code))} allowEmpty={false}
                        onChange={(l) => setFacility(data.facilityOptions?.find((f) => facLabel(f.code) === l)?.code ?? '')} />
                      {data.facility && shipTo && shipTo !== data.facility && <div className="mt-1 text-[11.5px] text-info">{SS.SWITCH_HINT(data.facility, shipTo)}</div>}
                      {locMaster && locMaster !== shipTo && <div className="mt-1 text-[11.5px] text-ink-400">{T.FACILITY_MASTER(locMaster)}</div>}
                    </div>)}
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-baseline gap-2"><span className="text-[13px] font-semibold text-ink-900">{T.LINES}</span><span className="text-[11px] text-ink-400">{data.bulk ? S.BULK_NOTE : T.NO_ADD}</span></div>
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
                      {checked.result.changes.facility && <div>{T.FACILITY}: {checked.result.changes.facility.from ?? '—'} → {checked.result.changes.facility.to}</div>}
                      {checked.result.changes.lines.map((l) => <div key={l.lineNo}>Line {l.lineNo}: {l.changes.map((c) => `${c.field} ${shown(c.from)} → ${shown(c.to)}`).join(', ')}</div>)}
                      {checked.result.changes.removed.map((l) => <div key={l.lineNo} className="text-crit">Line {l.lineNo} removed ({l.channelSkuCode})</div>)}
                      <div className="mt-1">{!checked.result.changes.location && !checked.result.changes.facility && !checked.result.changes.lines.length && !checked.result.changes.removed.length ? T.CODE_ONLY : T.NEEDS_VERIFY}</div>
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
                </div>
              )}
            </div>
            {canEdit && data && !lockedBy && mode === 'cancel' && allowed.includes('cancel') && (
              <div className="flex items-center justify-end gap-2 border-t border-line bg-alt/40 px-4 py-2.5">
                {direct && <span className="mr-auto text-[11.5px] text-ink-600">{S.DIRECT_HINT}</span>}
                <button type="button" onClick={() => void sendCancel()} disabled={!!busy || !cancelStatus || !cancelReason || noteMissing || !!data.stage?.blocked}
                  className="pf-press inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] bg-crit px-3 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-50">
                  {busy === 'send' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}{busy === 'send' ? S.SENDING : direct ? S.CANCEL_NOW : S.SEND_CANCEL}
                </button>
              </div>
            )}
            {canEdit && data && !lockedBy && mode === 'repunch' && allowed.includes('repunch') && (
              <div className="flex items-center justify-end gap-2 border-t border-line bg-alt/40 px-4 py-2.5">
                {!fresh && checked ? <span className="mr-auto text-[11.5px] text-warn">{T.NEEDS_CHECK}</span> : direct && <span className="mr-auto text-[11.5px] text-ink-600">{S.DIRECT_HINT}</span>}
                <button type="button" onClick={() => void run('check')} disabled={!!busy || !reason || noteMissing} title={T.CHECK_HINT}
                  className="pf-press inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] border border-primary/50 px-3 text-[13px] font-semibold text-primary hover:bg-primary-soft disabled:opacity-50">
                  {busy === 'check' ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}{busy === 'check' ? T.CHECKING : T.CHECK}
                </button>
                <button type="button" onClick={() => void run('send')} disabled={!!busy || !canSend} title={!fresh ? T.NEEDS_CHECK : undefined}
                  className="pf-press inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] bg-primary px-3 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-50">
                  {busy === 'send' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}{busy === 'send' ? T.SENDING : direct ? S.REPUNCH_NOW : T.SEND}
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
