import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Factory, XCircle } from 'lucide-react'
import {
  cancelOpwMfgRequest, createOpwMfgRequest, getOpwMfgRequests, getOpwSettings, getOpwSkuShortPos, takeOpwFinalAction, type OpwSkuShortPo, type OpwSkuShortRow,
} from '../../api/poWorking'
import { Button, Drawer, Modal } from '../../components/ui'
import { inputCls } from '../../components/kit'
import { OPW_MFG_TEXT as M, OPW_SKU_TEXT as T, OPW_TAG } from '../../constants/poWorking'
import { OPW_KEYS } from '../../lib/opwFinal'
import { errorText } from '../../lib/friendlyError'
import { OpwBadge as Badge, OpwLoading, OpwNote } from './OpwUi'

/*
 * SKU short > one warehouse x SKU (step 5) + rollout item 7 (2026-12-16): the POs that need this SKU here, in the engine's
 * order, each with a tick box (editors). 'Select all short' leaves late POs out (tick them one by one). The footer shows
 * the selection (POs, short units, value at PO price and GMV) and two actions: Send to manufacturer (POST
 * /po-working/mfg-requests: own table, the engine counts it as stock coming on the needed-by day; PreFG is not told yet)
 * and Cancel short qty (the existing final action on each ticked PO). The warehouse x SKU's manufacturer requests are
 * listed with Cancel.
 */

const num = (v: number) => v.toLocaleString('en-IN')
const inrShort = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : `₹${num(Math.round(v))}`)
const fmtShort = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '—')
const addDays = (d: string, n: number) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
const isLate = (p: OpwSkuShortPo, today: string) => p.tag === 'late' || (!!p.lastDispatch && p.lastDispatch < today)

export function SkuShortPosDrawer({ r, win, today, runId, canEdit, onClose, onChanged }: {
  r: OpwSkuShortRow; win: string; today: string; runId: number; canEdit: boolean; onClose: () => void; onChanged: () => void
}) {
  const qc = useQueryClient()
  const posKey = ['po-working', 'sku-short', 'pos', r.warehouse, r.sku, win]
  const mfgKey = ['po-working', 'mfg-requests', r.warehouse, r.sku]
  const q = useQuery({ queryKey: posKey, queryFn: ({ signal }) => getOpwSkuShortPos({ warehouse: r.warehouse, sku: r.sku, window: win }, signal) })
  const mfg = useQuery({ queryKey: mfgKey, queryFn: ({ signal }) => getOpwMfgRequests({ warehouse: r.warehouse, sku: r.sku }, signal) })
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [dialog, setDialog] = useState<'' | 'send' | 'cancel'>('')
  const [note, setNote] = useState('')
  const pos = useMemo(() => q.data?.pos ?? [], [q.data])
  const shortPos = pos.filter((p) => p.short > 0)
  const allShort = shortPos.filter((p) => !isLate(p, today))
  const sel = pos.filter((p) => picked.has(p.uid))
  const units = sel.reduce((a, p) => a + p.short, 0)
  const value = sel.reduce((a, p) => a + p.shortValue, 0)
  const gmv = sel.reduce((a, p) => a + (p.shortGmv ?? 0), 0)
  const toggle = (uid: number) => setPicked((s) => { const n = new Set(s); if (n.has(uid)) n.delete(uid); else n.add(uid); return n })
  const allOn = allShort.length > 0 && allShort.every((p) => picked.has(p.uid))
  const done = (msg: string) => {
    setNote(msg); setDialog(''); setPicked(new Set())
    void qc.invalidateQueries({ queryKey: mfgKey })
    onChanged()
  }

  return (
    <Drawer open wide onClose={onClose} title={<span className="font-mono">{r.sku} · {r.warehouse}</span>} sub={r.productName ?? T.POS_SUB}
      footer={(close) => (
        <div className="flex w-full flex-wrap items-center gap-2">
          {canEdit && <span className="text-[12px] text-ink-600">{sel.length ? M.SELECTED(sel.length, num(units), inrShort(value), inrShort(gmv)) : M.NONE}</span>}
          <span className="ml-auto" />
          {canEdit && <Button icon={<XCircle className="size-3.5" />} disabled={!sel.length} onClick={() => setDialog('cancel')}>{M.CANCEL_SHORT}</Button>}
          {canEdit && <Button variant="primary" icon={<Factory className="size-3.5" />} disabled={!sel.length || units <= 0} onClick={() => setDialog('send')}>{M.SEND}</Button>}
          <Button onClick={close}>Close</Button>
        </div>
      )}>
      <div className="opw-stagger space-y-3">
        <div className="text-[12.5px] text-ink-600">{T.POS_SUB}</div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="neutral">Required {num(r.required)}</Badge><Badge tone="ok">On shelf {num(r.onShelf)}</Badge>
          <Badge tone="info">Coming {num(r.coming)}</Badge><Badge tone="primary">Transfer {num(r.transfer)}</Badge>
          <Badge tone="info">Virtual {num(r.virtual)}</Badge><Badge tone={r.netShort > 0 ? 'crit' : 'ok'}>Short {num(r.netShort)} · {inrShort(r.shortValue)}</Badge>
        </div>
        <div className="opw-hl-box rounded-[var(--radius-card)] px-3.5 py-2.5 text-[12.5px] font-medium text-ink-900">{r.action}</div>
        {note && <OpwNote tone="ok">{note}</OpwNote>}
        {q.error && <OpwNote tone="crit">{errorText(q.error)}</OpwNote>}
        {q.isPending ? <OpwLoading rows={4} /> : (
          <div className="opw-box">
            <table className="opw-table">
              <thead>
                <tr>
                  {canEdit && <th title={M.SELECT_ALL_HELP}><input type="checkbox" aria-label={M.SELECT_ALL} checked={allOn} disabled={!allShort.length}
                    onChange={() => setPicked(allOn ? new Set() : new Set(allShort.map((p) => p.uid)))} /></th>}
                  <th>#</th><th>PO</th><th>Channel</th><th>Last dispatch</th><th>Tag</th>
                  <th className="text-right">Needs</th><th className="text-right">Shelf</th><th className="text-right">Coming</th><th className="text-right">Virtual</th>
                  <th className="text-right">Transfer</th><th className="text-right">Short</th><th className="text-right">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pos.map((p, i) => (
                  <tr key={p.uid} className={picked.has(p.uid) ? 'bg-primary-50/60' : undefined}>
                    {canEdit && <td><input type="checkbox" aria-label={`Select ${p.poNumber}`} checked={picked.has(p.uid)} disabled={p.short <= 0} onChange={() => toggle(p.uid)} /></td>}
                    <td className="tnum text-ink-400">{i + 1}</td>
                    <td className="font-mono">{p.poNumber}</td>
                    <td>{p.channel ?? '—'}</td>
                    <td className="tnum">{fmtShort(p.lastDispatch)}</td>
                    <td><Badge tone={OPW_TAG[p.tag]?.tone ?? 'neutral'}>{OPW_TAG[p.tag]?.label ?? p.tag}</Badge></td>
                    <td className="text-right tnum">{num(p.remaining)}</td>
                    <td className="text-right tnum">{num(p.fromShelf)}</td>
                    <td className="text-right tnum">{p.coming ? num(p.coming) : '—'}</td>
                    <td className="text-right tnum">{p.virtual ? num(p.virtual) : '—'}</td>
                    <td className="text-right tnum">{p.transfer ? num(p.transfer) : '—'}</td>
                    <td className={`text-right tnum ${p.short > 0 ? 'font-semibold text-crit' : 'text-ink-400'}`}>{num(p.short)}</td>
                    <td className="text-right tnum">{p.shortValue ? inrShort(p.shortValue) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {q.data?.truncated && <div className="text-[12px] font-medium text-warn">{T.POS_TRUNCATED(q.data.pos.length)}</div>}
        <MfgList rows={mfg.data?.requests ?? []} canEdit={canEdit} onCancelled={() => done(M.REQ_CANCELLED)} />
      </div>
      {dialog === 'send' && <SendDialog r={r} sel={sel} units={units} today={today} putaway={mfg.data?.putawayDays ?? 0} manufacturers={mfg.data?.manufacturers ?? []}
        onClose={() => setDialog('')} onDone={() => done(M.SAVED_SEND)} />}
      {dialog === 'cancel' && <CancelDialog sel={sel} runId={runId} onClose={() => setDialog('')} onDone={(ok, failed) => done(M.SAVED_CANCEL(ok, failed))} />}
    </Drawer>
  )
}

function MfgList({ rows, canEdit, onCancelled }: { rows: { id: number; qty: number; neededBy: string; manufacturer: string; status: string; byEmail: string | null; poUids: number[] }[]; canEdit: boolean; onCancelled: () => void }) {
  const [busy, setBusy] = useState(0)
  const [err, setErr] = useState('')
  if (!rows.length) return null
  return (
    <div className="space-y-1.5">
      <div className="text-[12.5px] font-semibold text-ink-900">{M.REQUESTS}</div>
      {err && <OpwNote tone="crit">{err}</OpwNote>}
      {rows.map((x) => (
        <div key={x.id} className="flex flex-wrap items-center gap-2 rounded-[var(--radius-card)] border border-line px-3 py-2 text-[12.5px]">
          <span className="font-medium text-ink-900">{x.manufacturer}</span>
          <span className="text-ink-600">{M.REQ_LINE(num(x.qty), fmtShort(x.neededBy), x.byEmail ?? '—')} · {x.poUids.length} PO{x.poUids.length === 1 ? '' : 's'}</span>
          {x.status === 'cancelled' ? <Badge tone="neutral">{M.REQ_CANCELLED}</Badge> : <Badge tone="info">Requested</Badge>}
          {canEdit && x.status !== 'cancelled' && (
            <span className="ml-auto"><Button disabled={busy === x.id} onClick={() => {
              setBusy(x.id); setErr('')
              cancelOpwMfgRequest(x.id).then(onCancelled).catch((e: unknown) => setErr(errorText(e))).finally(() => setBusy(0))
            }}>{M.REQ_CANCEL}</Button></span>
          )}
        </div>
      ))}
    </div>
  )
}

function SendDialog({ r, sel, units, today, putaway, manufacturers, onClose, onDone }: {
  r: OpwSkuShortRow; sel: OpwSkuShortPo[]; units: number; today: string; putaway: number; manufacturers: string[]; onClose: () => void; onDone: () => void
}) {
  const open = sel.filter((p) => p.lastDispatch && p.lastDispatch >= today).map((p) => p.lastDispatch as string).sort()
  const first = open[0] ? addDays(open[0], -putaway) : today
  const [manufacturer, setManufacturer] = useState(manufacturers[0] ?? '')
  const [qty, setQty] = useState(String(units))
  const [neededBy, setNeededBy] = useState(first < today ? today : first)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const q = Number(qty)
  const ok = manufacturer.trim() && Number.isInteger(q) && q > 0 && neededBy >= today
  const save = () => {
    setBusy(true); setErr('')
    createOpwMfgRequest({ warehouse: r.warehouse, sku: r.sku, qty: q, neededBy, manufacturer: manufacturer.trim(), poUids: sel.map((p) => p.uid), note: text.trim() || undefined })
      .then(onDone).catch((e: unknown) => setErr(errorText(e))).finally(() => setBusy(false))
  }
  const field = 'block space-y-1 text-[12.5px] text-ink-600'
  return (
    <Modal open onClose={onClose} title={M.SEND_TITLE} sub={M.SEND_SUB}
      footer={(close) => <div className="flex justify-end gap-2"><Button onClick={close}>Close</Button><Button variant="primary" disabled={!ok || busy} onClick={save}>{busy ? 'Saving…' : M.SEND}</Button></div>}>
      <div className="space-y-3">
        {err && <OpwNote tone="crit">{err}</OpwNote>}
        <label className={field}><span>{M.MANUFACTURER}</span>
          <input className={inputCls} list="opw-mfg-names" value={manufacturer} maxLength={255} onChange={(e) => setManufacturer(e.target.value)} />
          <datalist id="opw-mfg-names">{manufacturers.map((m) => <option key={m} value={m} />)}</datalist>
          <span className="text-[11px] text-ink-400">{M.MANUFACTURER_HINT}</span>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={field}><span>{M.QTY}</span><input className={inputCls} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} /></label>
          <label className={field}><span>{M.NEEDED_BY}</span><input className={inputCls} type="date" min={today} value={neededBy} onChange={(e) => setNeededBy(e.target.value)} />
            <span className="text-[11px] text-ink-400">{M.NEEDED_HELP(putaway)}</span></label>
        </div>
        <div className="text-[12.5px] text-ink-600">{M.DELIVER_TO}: <span className="font-mono text-ink-900">{r.warehouse}</span> · {r.sku} · {sel.length} PO{sel.length === 1 ? '' : 's'}</div>
        <label className={field}><span>{M.NOTE}</span><input className={inputCls} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} /></label>
      </div>
    </Modal>
  )
}

function CancelDialog({ sel, runId, onClose, onDone }: { sel: OpwSkuShortPo[]; runId: number; onClose: () => void; onDone: (ok: number, failed: number) => void }) {
  const settings = useQuery({ queryKey: OPW_KEYS.SETTINGS, queryFn: ({ signal }) => getOpwSettings(signal) })
  const reasons = (settings.data?.settings.overrideReasons ?? '').split(';').map((x) => x.trim()).filter(Boolean)
  const [reason, setReason] = useState('')
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState(false)
  const [errs, setErrs] = useState<string[]>([])
  const save = async () => {
    setBusy(true); setErrs([])
    let ok = 0
    const failed: string[] = []
    for (const p of sel) {
      try {
        await takeOpwFinalAction({ uid: p.uid, runId, action: 'cancel_short', reason: reason || undefined, remark: remark.trim() || undefined })
        ok += 1
      } catch (e) { failed.push(`${p.poNumber}: ${errorText(e)}`) }
    }
    setBusy(false)
    if (failed.length) setErrs(failed)
    if (ok) onDone(ok, failed.length)
  }
  const field = 'block space-y-1 text-[12.5px] text-ink-600'
  return (
    <Modal open onClose={onClose} title={M.CANCEL_TITLE} sub={M.CANCEL_SUB}
      footer={(close) => <div className="flex justify-end gap-2"><Button onClick={close}>Close</Button><Button variant="primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : M.CANCEL_SHORT}</Button></div>}>
      <div className="space-y-3">
        {errs.map((x) => <OpwNote key={x} tone="crit">{x}</OpwNote>)}
        <div className="text-[12.5px] text-ink-600">{sel.map((p) => p.poNumber).join(', ')}</div>
        <label className={field}><span>{M.REASON}</span>
          <select className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">—</option>{reasons.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <label className={field}><span>{M.REMARK}</span><input className={inputCls} value={remark} maxLength={500} onChange={(e) => setRemark(e.target.value)} /></label>
      </div>
    </Modal>
  )
}
