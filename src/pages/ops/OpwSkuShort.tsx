import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BarChart3, Download, Inbox, RefreshCw } from 'lucide-react'
import { getOpwOptions, getOpwSkuShort, getOpwSkuShortPos, type OpwRow, type OpwSkuShortRow } from '../../api/poWorking'
import { useAuth } from '../../auth/AuthContext'
import { Badge, Button, Card, Drawer, PillToggle } from '../../components/ui'
import { DataGrid, exportRowsExcel, inputCls } from '../../components/kit'
import { ACCESS } from '../../constants/auth'
import { PATHS } from '../../constants/pages'
import {
  OPW_EDIT_ROLES, OPW_SKU_MASTER, OPW_SKU_TEXT as T, OPW_SKU_VIEW, OPW_SKU_VIEW_PARAM, OPW_SKU_WINDOW, OPW_SKU_WINDOW_PARAM, OPW_TAG,
  opwSkuMasterDef, type OpwSkuView, type OpwSkuWindow,
} from '../../constants/poWorking'
import { errorText } from '../../lib/friendlyError'
import type { ColKind } from '../../lib/ops'
import { useUrlParam } from '../../lib/urlState'
import { MasterView, RowForm } from './OpwMasters'

/*
 * Open PO Working > SKU short (step 5, 2026-12-07): per mother warehouse x SKU, from the engine's newest run (GET
 * /po-working/sku-short), so the numbers agree with the PO level. Windows by the PO's last dispatch day (all / this week /
 * next week), warehouse pills, a row = an SKU the shelf does not cover: coming, transfer, virtual, net short, value at
 * risk and the recommended action. Click = the POs that need it (engine order). Planners keep virtual stock (counted by
 * the engine from its received-by date; saving runs the engine again) and a remark per row; both are also lists with
 * bulk upload + History. DRR / days of cover = later (backlog C15).
 */

const OPTIONS_KEY = ['po-working', 'options']
const SHORT_KEY = ['po-working', 'sku-short']
/** The engine runs again after a virtual stock save (backend, ~seconds): read the list again then. */
const RERUN_WAIT_MS = 20_000
const num = (v: number) => v.toLocaleString('en-IN')
const inrShort = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : `₹${num(Math.round(v))}`)
const fmtShort = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '—')

type Row = OpwSkuShortRow & { remarkText: string; virtualText: string }
type FormRow = OpwRow & Record<string, unknown>

export default function OpwSkuShort() {
  const auth = useAuth()
  const canEdit = (auth.status === 'signedIn' && auth.user.roles.some((r) => OPW_EDIT_ROLES.includes(r))) || auth.accessFor(PATHS.PO_WORKING) === ACCESS.EDITOR
  const views = Object.values(OPW_SKU_VIEW)
  const [view, setView] = useUrlParam<OpwSkuView>(PATHS.PO_WORKING, OPW_SKU_VIEW_PARAM, (v) => (views as string[]).includes(v), OPW_SKU_VIEW.SHORT)
  const options = useQuery({ queryKey: OPTIONS_KEY, queryFn: ({ signal }) => getOpwOptions(signal) })
  const qc = useQueryClient()
  const refresh = (virtual: boolean) => {
    void qc.invalidateQueries({ queryKey: SHORT_KEY })
    if (virtual) {
      // the engine runs again in the background; its new plan shows on both tabs once done
      setTimeout(() => {
        void qc.invalidateQueries({ queryKey: SHORT_KEY })
        void qc.invalidateQueries({ queryKey: ['po-working', 'open-pos'] })
        void qc.invalidateQueries({ queryKey: ['po-working', 'engine-status'] })
      }, RERUN_WAIT_MS)
    }
  }
  const def = view === OPW_SKU_VIEW.SHORT ? undefined : opwSkuMasterDef(view)
  return (
    <div className="space-y-4">
      <p className="text-[12.5px] text-ink-600">{T.SUB}</p>
      <PillToggle value={view} onChange={setView} options={views.map((k) => ({ key: k, label: T.VIEW[k] }))} />
      {def
        ? <MasterView key={def.type} def={def} canEdit={canEdit} options={options.data} onChanged={() => refresh(def.type === OPW_SKU_MASTER.VIRTUAL_STOCK)}
          savedNote={def.type === OPW_SKU_MASTER.VIRTUAL_STOCK ? T.RERUN_NOTE : undefined} />
        : <ShortList canEdit={canEdit} onChanged={refresh} />}
    </div>
  )
}

// ---- the list -------------------------------------------------------------------------------------------------------
function ShortList({ canEdit, onChanged }: { canEdit: boolean; onChanged: (virtual: boolean) => void }) {
  const windows = Object.values(OPW_SKU_WINDOW)
  const [win, setWin] = useUrlParam<OpwSkuWindow>(PATHS.PO_WORKING, OPW_SKU_WINDOW_PARAM, (v) => (windows as string[]).includes(v), OPW_SKU_WINDOW.ALL)
  const q = useQuery({ queryKey: [...SHORT_KEY, win], queryFn: ({ signal }) => getOpwSkuShort(win, signal) })
  const options = useQuery({ queryKey: OPTIONS_KEY, queryFn: ({ signal }) => getOpwOptions(signal) })
  const [whF, setWhF] = useState('All')
  const [search, setSearch] = useState('')
  const [pos, setPos] = useState<Row | null>(null)
  const [form, setForm] = useState<{ kind: 'virtual' | 'remark'; r: Row } | null>(null)
  const [note, setNote] = useState('')

  const all: Row[] = useMemo(() => (q.data?.rows ?? []).map((r) => ({
    ...r, remarkText: r.remark?.remark ?? '',
    virtualText: r.virtualEntry ? `${num(r.virtualEntry.qty)} by ${r.virtualEntry.receivedBy}${!r.virtualEntry.isActive ? ` (${T.VIRTUAL_OFF})` : r.virtualEntry.passed ? ` (${T.VIRTUAL_PASSED})` : ''}` : '',
  })), [q.data])
  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return all.filter((r) => (whF === 'All' || r.warehouse === whF) && (!needle || r.sku.toLowerCase().includes(needle) || (r.productName ?? '').toLowerCase().includes(needle)))
  }, [all, whF, search])

  if (q.error) return <div className="text-[12.5px] text-crit">{errorText(q.error)}</div>
  if (!q.data) return <div className="text-[13px] text-ink-600">Loading…</div>
  const d = q.data
  if (!d.run) return <Empty icon={<BarChart3 className="size-5" />} title={T.NOT_RUN_TITLE} sub={T.NOT_RUN_SUB} />

  const short = rows.filter((r) => r.netShort > 0)
  const cols: [string, keyof Row, ColKind][] = [
    ['Warehouse', 'warehouse', 'mono'], ['SKU', 'sku', 'mono'], ['Product', 'productName', 'text'], ['POs', 'pos', 'num'], ['First dispatch', 'firstDispatch', 'date'],
    ['Required', 'required', 'num'], ['On shelf', 'onShelf', 'num'], ['Gross short', 'grossShort', 'num'], ['Coming', 'coming', 'num'], ['Transfer', 'transfer', 'num'],
    ['Virtual', 'virtual', 'num'], ['Net short', 'netShort', 'num'], ['Value at risk', 'shortValue', 'money'],
  ]
  const exportCols: [string, keyof Row, ColKind][] = [...cols, ['Coverage %', 'coverage', 'num'], ['Virtual stock entry', 'virtualText', 'text'], ['Recommended action', 'action', 'text'], ['Remark', 'remarkText', 'text']]

  const formRow = (f: { kind: 'virtual' | 'remark'; r: Row }): FormRow | null => {
    const base = { warehouse: f.r.warehouse, pepCode: f.r.sku, productName: f.r.productName }
    if (f.kind === 'virtual') {
      const v = f.r.virtualEntry
      return v ? { ...base, id: v.id, isActive: v.isActive, qty: v.qty, receivedBy: v.receivedBy, note: v.note } : null
    }
    const m = f.r.remark
    return m ? { ...base, id: m.id, isActive: true, remark: m.remark } : null
  }
  const formDef = form ? opwSkuMasterDef(form.kind === 'virtual' ? OPW_SKU_MASTER.VIRTUAL_STOCK : OPW_SKU_MASTER.SKU_REMARK) : undefined

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border border-line bg-surface p-0.5">
          {windows.map((w) => (
            <button key={w} type="button" onClick={() => setWin(w)}
              className={`inline-flex h-7 items-center gap-1.5 rounded px-3 text-[12px] font-semibold transition-colors ${win === w ? 'bg-primary text-white' : 'text-ink-600 hover:text-ink-900'}`}>
              {T.WINDOW[w]} <span className={`tnum text-[11px] ${win === w ? 'text-white/80' : 'text-ink-400'}`}>{num(d.counts[w])}</span>
            </button>
          ))}
        </div>
        <span className="text-[11.5px] text-ink-400">{T.WINDOW_HELP(fmtShort(d.weekEnd), fmtShort(d.nextEnd))}</span>
        <span className="ml-auto text-[11.5px] text-ink-400">{T.RUN(fmtShort(d.run.runDay), fmtShort(d.run.dataDay))}</span>
        <Button icon={<RefreshCw className="size-3.5" />} onClick={() => void q.refetch()}>Refresh</Button>
      </div>

      <Card className="grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
        <Stat label="SKUs not covered by the shelf" value={num(rows.length)} dot="bg-primary" hint={`${num(rows.reduce((a, r) => a + r.pos, 0))} PO lines`} />
        <Stat label="Still short" value={num(short.length)} dot="bg-crit" hint={`${num(short.reduce((a, r) => a + r.netShort, 0))} units`} />
        <Stat label="Value at risk" value={inrShort(rows.reduce((a, r) => a + r.shortValue, 0))} dot="bg-crit" hint="not sent if nothing changes" />
        <Stat label="Covered by coming / transfer / virtual" value={num(rows.length - short.length)} dot="bg-ok" hint={T.DRR} />
      </Card>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-ink-400">Warehouse</span>
        {[{ code: 'All', count: all.length }, ...d.warehouses].map((w) => (
          <button key={w.code} type="button" onClick={() => setWhF(w.code)}
            className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold transition-colors ${whF === w.code ? 'border-primary bg-primary text-white' : 'border-line bg-surface text-ink-600 hover:text-ink-900'}`}>
            {w.code} <span className={`tnum text-[11px] ${whF === w.code ? 'text-white/80' : 'text-ink-400'}`}>{num(w.count)}</span>
          </button>
        ))}
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={T.SEARCH} className={`${inputCls} ml-auto w-56`} />
        <Button icon={<Download className="size-3.5" />} onClick={() => void exportRowsExcel(`open_po_working_sku_short_${win}_${d.today}`, exportCols, rows)}>Excel</Button>
      </div>
      {note && <div className="text-[12.5px] text-ink-600">{note}</div>}

      {all.length === 0 ? <Empty icon={<Inbox className="size-5" />} title={T.EMPTY_TITLE} sub={T.EMPTY_SUB} /> : (
        <DataGrid<Row>
          pageSizeKey="opw-sku-short" cols={cols} rows={rows} rowKey={(r) => `${r.warehouse}|${r.sku}`} sticky={2} onRowClick={setPos}
          renderCell={{
            netShort: (r) => <span className={`tnum ${r.netShort > 0 ? 'font-semibold text-crit' : 'text-ok'}`}>{num(r.netShort)}</span>,
            coming: (r) => <span className="tnum" title={r.comingNext ? `Next: ${r.comingNext.day}${r.comingNext.ref ? ` · ${r.comingNext.ref}` : ''}` : undefined}>{r.coming ? num(r.coming) : '—'}</span>,
            transfer: (r) => <span className="tnum" title={r.transferFrom.join(', ') || undefined}>{r.transfer ? num(r.transfer) : '—'}</span>,
            virtual: (r) => <span className="tnum">{r.virtual ? num(r.virtual) : '—'}</span>,
          }}
          rowClass={(r) => (r.netShort > 0 ? '[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-crit)]' : '')}
          trailing={[
            { label: 'Coverage', render: (r) => <Coverage pct={r.coverage} />, sortValue: (r) => r.coverage },
            { label: 'Late purchase', render: (r) => (r.latePurchase ? <span className="text-[12px] text-warn" title={r.latePurchase.codes.join(', ')}>{num(r.latePurchase.units)} late</span> : <span className="text-ink-400">—</span>) },
            { label: 'Virtual stock', render: (r) => <VirtualCell r={r} />, sortValue: (r) => r.virtualText },
            { label: 'DRR / cover', render: () => <span className="text-ink-400" title={T.DRR}>—</span> },
            { label: 'Recommended action', render: (r) => <span className={`text-[12px] ${r.netShort > 0 ? 'text-ink-900' : 'text-ok'}`}>{r.action}</span>, sortValue: (r) => r.action },
            { label: 'Remark', render: (r) => <span className="inline-block max-w-[260px] truncate text-[12px] text-ink-600" title={r.remarkText || undefined}>{r.remarkText || '—'}</span> },
          ]}
          rowMenu={(r) => [
            { label: 'Impacted POs', onClick: () => setPos(r) },
            ...(canEdit ? [
              { label: r.virtualEntry ? T.EDIT_VIRTUAL : T.ADD_VIRTUAL, onClick: () => setForm({ kind: 'virtual', r }) },
              { label: r.remark ? T.EDIT_REMARK : T.ADD_REMARK, onClick: () => setForm({ kind: 'remark', r }) },
            ] : []),
          ]}
        />
      )}

      {pos && <PosDrawer r={pos} win={win} onClose={() => setPos(null)} />}
      {form && formDef && (
        <RowForm def={formDef} row={formRow(form)} preset={{ warehouse: form.r.warehouse, pepCode: form.r.sku }} options={options.data}
          onClose={() => setForm(null)}
          onSaved={(m) => { const v = form.kind === 'virtual'; setForm(null); setNote(v ? T.RERUN_NOTE : m); onChanged(v) }}
          onConflict={() => onChanged(false)} />
      )}
    </div>
  )
}

// ---- impacted POs ---------------------------------------------------------------------------------------------------
function PosDrawer({ r, win, onClose }: { r: Row; win: string; onClose: () => void }) {
  const q = useQuery({
    queryKey: [...SHORT_KEY, 'pos', r.warehouse, r.sku, win],
    queryFn: ({ signal }) => getOpwSkuShortPos({ warehouse: r.warehouse, sku: r.sku, window: win }, signal),
  })
  return (
    <Drawer open wide onClose={onClose} title={<span className="font-mono">{r.sku} · {r.warehouse}</span>} sub={r.productName ?? T.POS_SUB}
      footer={(close) => <Button onClick={close}>Close</Button>}>
      <div className="space-y-3">
        <div className="text-[12.5px] text-ink-600">{T.POS_SUB}</div>
        <div className="flex flex-wrap gap-2 text-[12px]">
          <Badge tone="neutral">Required {num(r.required)}</Badge><Badge tone="ok">On shelf {num(r.onShelf)}</Badge>
          <Badge tone="info">Coming {num(r.coming)}</Badge><Badge tone="primary">Transfer {num(r.transfer)}</Badge>
          <Badge tone="info">Virtual {num(r.virtual)}</Badge><Badge tone={r.netShort > 0 ? 'crit' : 'ok'}>Short {num(r.netShort)} · {inrShort(r.shortValue)}</Badge>
        </div>
        <div className="text-[12.5px] font-medium text-ink-900">{r.action}</div>
        {q.error && <div className="text-[12.5px] text-crit">{errorText(q.error)}</div>}
        {q.isPending ? <div className="text-[13px] text-ink-600">Loading…</div> : (
          <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
            <table className="w-full text-[12.5px]">
              <thead className="bg-canvas text-left text-[11px] uppercase tracking-wide text-ink-400">
                <tr><th className="px-3 py-2">#</th><th className="px-3 py-2">PO</th><th className="px-3 py-2">Channel</th><th className="px-3 py-2">Last dispatch</th><th className="px-3 py-2">Tag</th>
                  <th className="px-3 py-2 text-right">Needs</th><th className="px-3 py-2 text-right">Shelf</th><th className="px-3 py-2 text-right">Coming</th><th className="px-3 py-2 text-right">Virtual</th>
                  <th className="px-3 py-2 text-right">Transfer</th><th className="px-3 py-2 text-right">Short</th><th className="px-3 py-2 text-right">Value</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(q.data?.pos ?? []).map((p, i) => (
                  <tr key={p.uid}>
                    <td className="px-3 py-2 tnum text-ink-400">{i + 1}</td>
                    <td className="px-3 py-2 font-mono">{p.poNumber}</td>
                    <td className="px-3 py-2">{p.channel ?? '—'}</td>
                    <td className="px-3 py-2 tnum">{fmtShort(p.lastDispatch)}</td>
                    <td className="px-3 py-2"><Badge tone={OPW_TAG[p.tag]?.tone ?? 'neutral'}>{OPW_TAG[p.tag]?.label ?? p.tag}</Badge></td>
                    <td className="px-3 py-2 text-right tnum">{num(p.remaining)}</td>
                    <td className="px-3 py-2 text-right tnum">{num(p.fromShelf)}</td>
                    <td className="px-3 py-2 text-right tnum">{p.coming ? num(p.coming) : '—'}</td>
                    <td className="px-3 py-2 text-right tnum">{p.virtual ? num(p.virtual) : '—'}</td>
                    <td className="px-3 py-2 text-right tnum">{p.transfer ? num(p.transfer) : '—'}</td>
                    <td className={`px-3 py-2 text-right tnum ${p.short > 0 ? 'font-semibold text-crit' : 'text-ink-400'}`}>{num(p.short)}</td>
                    <td className="px-3 py-2 text-right tnum">{p.shortValue ? inrShort(p.shortValue) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {q.data?.truncated && <div className="text-[12px] text-warn">{T.POS_TRUNCATED(q.data.pos.length)}</div>}
      </div>
    </Drawer>
  )
}

// ---- small parts ----------------------------------------------------------------------------------------------------
function Coverage({ pct }: { pct: number }) {
  const tone = pct >= 100 ? 'bg-ok' : pct >= 50 ? 'bg-warn' : 'bg-crit'
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-line"><div className={`h-full ${tone}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>
      <span className="tnum text-[11.5px] text-ink-600">{pct}%</span>
    </div>
  )
}
function VirtualCell({ r }: { r: Row }) {
  const v = r.virtualEntry
  if (!v) return <span className="text-ink-400">—</span>
  if (!v.isActive) return <span className="text-[12px] text-ink-400">{num(v.qty)} · {T.VIRTUAL_OFF}</span>
  return <span className={`text-[12px] ${v.passed ? 'text-crit' : 'text-ink-900'}`} title={v.note ?? undefined}>{num(v.qty)} by {fmtShort(v.receivedBy)}{v.passed ? ` · ${T.VIRTUAL_PASSED}` : ''}</span>
}
function Empty({ icon, title, sub }: { icon: ReactNode; title: string; sub: string }) {
  return (
    <Card className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <div className="grid size-10 place-items-center rounded-full bg-primary-soft text-primary">{icon}</div>
      <div className="text-[14px] font-semibold text-ink-900">{title}</div>
      <div className="max-w-md text-[12.5px] text-ink-600">{sub}</div>
    </Card>
  )
}
const Stat = ({ label, value, dot, hint }: { label: string; value: string; dot: string; hint?: string }) => (
  <div className="px-4 py-3">
    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-400"><span className={`size-1.5 rounded-full ${dot}`} />{label}</div>
    <div className="mt-1 text-[20px] font-semibold tnum text-ink-900">{value}</div>
    {hint && <div className="text-[11.5px] text-ink-400">{hint}</div>}
  </div>
)
