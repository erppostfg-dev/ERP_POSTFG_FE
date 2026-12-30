import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ClipboardList, Info } from 'lucide-react'
import {
  createOpwPicklist, getOpwPicklists, previewOpwPicklist, saveOpwPicklistSettings,
  type OpwPicklistDestination, type OpwPicklistPreview, type OpwPicklistRow, type OpwPicklistRun,
} from '../../api/poWorking'
import { Button, Modal } from '../../components/ui'
import { inputCls } from '../../components/kit'
import { OPW_PICKLIST_TEXT as T } from '../../constants/poWorking'
import { errorText } from '../../lib/friendlyError'
import { useCanPicklist } from '../../lib/opwFinal'
import { istDateTime } from '../../lib/time'
import { OpwBadge as Badge, OpwNote, type OpwTone } from './OpwUi'

/*
 * Open PO Working item 9 (2026-12-17): picklists in Uniware.
 *   - PicklistDialog (Open POs tab, ticked rows): reads the sale orders from Uniware (preview, nothing written), shows per
 *     PO ready / package made first / left out + why, then 'Create picklist in Uniware' (server switch + permission,
 *     asks first) -> Uniware's picklist code or its error.
 *   - PicklistSettingsCard (Users & Roles > Settings > Open PO Working): switch state (read only), destination, max POs,
 *     the last presses.
 */

const num = (v: number) => v.toLocaleString('en-IN')
const TONE: Record<OpwPicklistRow['state'], OpwTone> = {
  ready: 'ok', needs_package: 'primary', picked: 'neutral', not_allocated: 'warn', not_in_uniware: 'warn', no_code: 'warn', other_warehouse: 'neutral', error: 'crit',
}
const goes = (r: OpwPicklistRow) => r.state === 'ready' || r.state === 'needs_package'

function Rows({ rows, allocate = false }: { rows: OpwPicklistRow[]; allocate?: boolean }) {
  const first = (r: OpwPicklistRow) => allocate && !!r.toAllocate
  const th = 'px-2 py-1.5 text-left text-[11.5px] font-semibold text-ink-600'
  const td = 'px-2 py-1.5 align-top text-[12.5px]'
  return (
    <div className="max-h-[50vh] overflow-auto rounded-[var(--radius)] border border-line">
      <table className="w-full">
        <thead className="sticky top-0 bg-surface-2"><tr>
          <th className={th}>{T.COLS.po}</th><th className={th}>{T.COLS.channel}</th><th className={th}>{T.COLS.so}</th>
          <th className={th}>{T.COLS.state}</th><th className={th}>{T.COLS.why}</th><th className={`${th} text-right`}>{T.COLS.units}</th>
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.uid} className={`border-t border-line ${goes(r) || first(r) ? '' : 'opacity-70'}`}>
              <td className={`${td} font-mono`}>{r.poNumber}</td>
              <td className={td}>{r.channel}</td>
              <td className={`${td} font-mono text-[12px]`}>{r.saleOrderCode ?? '—'}</td>
              <td className={td}><Badge tone={r.error ? 'crit' : first(r) ? 'primary' : TONE[r.state]}>{r.error ? T.ROW_FAILED : first(r) ? T.WILL_ALLOCATE : (T.STATE[r.state] ?? r.state)}</Badge></td>
              <td className={`${td} text-ink-600`}>{r.error ?? r.reason ?? ([...r.packages, ...(r.made && !r.packages.includes(r.made) ? [r.made] : [])].join(', ') || '—')}</td>
              <td className={`${td} tnum text-right`}>{goes(r) ? num(r.units) : first(r) ? num(r.toAllocate!.units) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function PicklistDialog({ uids, onClose, onDone }: { uids: number[]; onClose: () => void; onDone: () => void }) {
  const canCreate = useCanPicklist()
  const [preview, setPreview] = useState<OpwPicklistPreview | null>(null)
  const [err, setErr] = useState('')
  const [run, setRun] = useState<OpwPicklistRun | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  // 2026-12-24: destination per press, pre-filled with the warehouse's default (else the general one)
  const [dest, setDest] = useState<OpwPicklistDestination | null>(null)
  // 2026-12-29: allocate the stock first (own server switch; never ticked by itself)
  const [allocate, setAllocate] = useState(false)
  useEffect(() => {
    let live = true
    previewOpwPicklist(uids).then((p) => { if (live) { setPreview(p); setDest(p.destination) } }).catch((e: unknown) => { if (live) setErr(errorText(e)) })
    return () => { live = false }
  }, [uids])
  const create = () => {
    setBusy(true); setErr('')
    createOpwPicklist(uids, dest ?? undefined, allocate).then((r) => { setRun(r.run); setConfirm(false); onDone() }).catch((e: unknown) => setErr(errorText(e))).finally(() => setBusy(false))
  }
  const canAllocate = !!preview && preview.enabled && preview.allocateEnabled && canCreate && preview.canAllocate > 0
  const go = (preview?.canGo ?? 0) + (allocate ? preview?.canAllocate ?? 0 : 0)
  const goUnits = (preview?.units ?? 0) + (allocate ? preview?.allocateUnits ?? 0 : 0)
  const ready = !!preview && preview.enabled && canCreate && go > 0 && !run
  const createText = allocate ? T.ALLOCATE_CREATE : T.CREATE
  return (
    <Modal open wide onClose={onClose} title={<span className="inline-flex items-center gap-2"><ClipboardList className="size-4" />{T.TITLE}{preview?.warehouse && <span className="font-mono text-[13px] text-ink-600">· {preview.warehouse}</span>}</span>} sub={T.SUB}
      footer={(close) => (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {confirm && !run && <span className="mr-auto max-w-xl text-[12px] text-warn">{allocate ? T.ALLOCATE_CONFIRM : T.CONFIRM}</span>}
          <Button onClick={close}>Close</Button>
          {ready && (confirm
            ? <Button variant="primary" disabled={busy} onClick={create}>{busy ? T.CREATING : createText}</Button>
            : <Button variant="primary" onClick={() => setConfirm(true)}>{createText}</Button>)}
        </div>
      )}>
      <div className="space-y-3">
        {err && <OpwNote tone="crit" icon={<AlertTriangle />}>{err}</OpwNote>}
        {!preview && !err && <div className="h-24 animate-pulse rounded-[var(--radius)] bg-alt" aria-label={T.READING} />}
        {run && run.status === 'created' && <OpwNote tone="ok">{T.DONE(run.picklistCode)}</OpwNote>}
        {run && run.status === 'created' && run.error && <OpwNote tone="warn" icon={<AlertTriangle />}><b>{T.DONE_WITH_NOTES}</b> {run.error}</OpwNote>}
        {run && run.status !== 'created' && <OpwNote tone="crit" icon={<AlertTriangle />}><b>{T.FAILED_TITLE}</b> {run.error ?? ''}</OpwNote>}
        {preview && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-600">
              {preview.warehouse && <span>{T.WAREHOUSE(preview.warehouse)}</span>}
              <label className="inline-flex items-center gap-1.5">· {T.DEST_LABEL}
                <select className={`${inputCls} h-8 w-48 py-0`} value={dest ?? preview.destination} disabled={!!run || busy}
                  onChange={(e) => { setDest(e.target.value as OpwPicklistDestination); setConfirm(false) }}>
                  {preview.destinations.map((x) => <option key={x} value={x}>{T.DEST[x] ?? x}</option>)}
                </select>
              </label>
              <span className="text-[11.5px] text-ink-400">{dest && dest !== preview.destination ? T.DEST_CHANGED : T.DEST_FROM(preview.destinationSource, preview.warehouse)}</span>
              <span className="ml-auto font-medium text-ink-900">{go ? T.CAN_GO(go, num(goUnits)) : T.NONE}</span>
            </div>
            {canAllocate && !run && (
              <label className="flex items-start gap-2 text-[12.5px] text-ink-900">
                <input type="checkbox" className="mt-0.5" checked={allocate} disabled={busy} onChange={(e) => { setAllocate(e.target.checked); setConfirm(false) }} />
                <span>{T.ALLOCATE(preview.canAllocate, num(preview.allocateUnits))}<span className="block text-[11.5px] text-ink-600">{T.ALLOCATE_HELP}</span></span>
              </label>
            )}
            {!preview.enabled && <OpwNote icon={<Info />}>{T.OFF}</OpwNote>}
            {preview.enabled && !canCreate && <OpwNote tone="warn" icon={<Info />}>{T.NO_RIGHT}</OpwNote>}
            {!run && preview.rows.some((r) => r.state === 'error') && <OpwNote tone="crit" icon={<AlertTriangle />}>{T.READ_ERRORS(preview.rows.filter((r) => r.state === 'error').length)}</OpwNote>}
            <Rows rows={run?.lines ?? preview.rows} allocate={allocate && !run} />
          </>
        )}
      </div>
    </Modal>
  )
}

export function PicklistSettingsCard() {
  const qc = useQueryClient()
  const key = ['po-working', 'picklists']
  const q = useQuery({ queryKey: key, queryFn: ({ signal }) => getOpwPicklists(signal) })
  const [dest, setDest] = useState<OpwPicklistDestination | null>(null)
  const [max, setMax] = useState('')
  // per warehouse: '' = same as the general setting
  const [wh, setWh] = useState<Record<string, OpwPicklistDestination | ''>>({})
  const save = useMutation({
    mutationFn: () => {
      const saved = q.data?.settings.warehouses ?? {}
      const changes: Record<string, OpwPicklistDestination | null> = {}
      for (const [code, v] of Object.entries(wh)) if ((saved[code] ?? '') !== v) changes[code] = v || null
      return saveOpwPicklistSettings({ destination: dest ?? undefined, maxPos: Number(max), ...(Object.keys(changes).length ? { warehouses: changes } : {}) })
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: key }),
  })
  useEffect(() => {
    if (q.data && dest === null) { setDest(q.data.settings.destination); setMax(String(q.data.settings.maxPos)); setWh({ ...q.data.settings.warehouses }) }
  }, [q.data, dest])
  if (q.error) return <OpwNote tone="crit" icon={<AlertTriangle />}>{errorText(q.error)}</OpwNote>
  if (!q.data || dest === null) return <div className="h-32 animate-pulse rounded-[var(--radius-card)] bg-alt" />
  const d = q.data
  const n = Number(max)
  const whChanged = Object.entries(wh).some(([code, v]) => (d.settings.warehouses[code] ?? '') !== v)
  const changed = dest !== d.settings.destination || n !== d.settings.maxPos || whChanged
  const listed = [...new Set([...d.warehouses, ...Object.keys(wh)])]
  return (
    <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <ClipboardList className="mt-0.5 size-5 shrink-0 text-primary" />
      <div className="flex-1 space-y-3">
        <div><div className="text-[14px] font-semibold text-ink-900">{T.S_TITLE}</div><p className="text-[12px] text-ink-600">{T.S_SUB}</p></div>
        <Badge tone={d.enabled ? 'ok' : 'neutral'}>{T.S_SWITCH(d.enabled)}</Badge>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block space-y-1 text-[12.5px] text-ink-600"><span>{T.S_DEST}</span>
            <select className={`${inputCls} w-56`} value={dest} onChange={(e) => setDest(e.target.value as OpwPicklistDestination)}>
              {d.destinations.map((x) => <option key={x} value={x}>{T.DEST[x] ?? x}</option>)}
            </select></label>
          <label className="block space-y-1 text-[12.5px] text-ink-600"><span>{T.S_MAX}</span>
            <input className={`${inputCls} w-28`} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} /></label>
          <Button variant="primary" disabled={!changed || !Number.isInteger(n) || n < 1 || n > 100 || save.isPending} onClick={() => save.mutate()}>{T.S_SAVE}</Button>
          {save.isSuccess && !changed && <span className="text-[12px] text-ok">{T.S_SAVED}</span>}
        </div>
        <div className="space-y-1.5">
          <div><div className="text-[13px] font-semibold text-ink-900">{T.S_WH_TITLE}</div><p className="text-[12px] text-ink-600">{T.S_WH_SUB}</p></div>
          <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {listed.map((code) => (
              <label key={code} className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="truncate font-mono text-ink-900">{code}</span>
                <select className={`${inputCls} h-8 w-48 py-0`} value={wh[code] ?? ''} onChange={(e) => setWh((m) => ({ ...m, [code]: e.target.value as OpwPicklistDestination | '' }))}>
                  <option value="">{T.S_WH_SAME}</option>
                  {d.destinations.map((x) => <option key={x} value={x}>{T.DEST[x] ?? x}</option>)}
                </select>
              </label>
            ))}
          </div>
        </div>
        {save.error && <OpwNote tone="crit">{errorText(save.error)}</OpwNote>}
        <div className="space-y-1">
          <div className="text-[13px] font-semibold text-ink-900">{T.S_RECENT}</div>
          {d.runs.length === 0 ? <p className="text-[12px] text-ink-400">{T.S_NONE}</p> : (
            <ul className="space-y-1 text-[12px] text-ink-600">
              {d.runs.slice(0, 10).map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2">
                  <Badge tone={r.status === 'created' ? 'ok' : r.status === 'failed' ? 'crit' : 'neutral'}>{r.picklistCode ?? r.status}</Badge>
                  <span className="font-mono">{r.warehouse}</span>
                  <span>{r.poUids.length} PO(s) · {(r.packageCodes ?? []).length} package(s)</span>
                  <span className="text-ink-400">{r.byEmail ?? '—'} · {istDateTime(r.createdAt)}</span>
                  {r.error && <span className="text-crit">{r.error}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
