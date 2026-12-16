import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, BarChart3, CalendarClock, Download, Inbox, IndianRupee, RefreshCw } from 'lucide-react'
import { getOpwOptions, getOpwSkuShort, getOpwSkuShortPos, type OpwRow, type OpwSkuShortRow } from '../../api/poWorking'
import { useAuth } from '../../auth/AuthContext'
import { Button, Drawer } from '../../components/ui'
import { DataGrid, exportRowsExcel, inputCls } from '../../components/kit'
import { ACCESS } from '../../constants/auth'
import { PATHS } from '../../constants/pages'
import {
  OPW_EDIT_ROLES, OPW_SKU_MASTER, OPW_SKU_TEXT as T, OPW_SKU_VIEW, OPW_SKU_VIEW_PARAM, OPW_SKU_WINDOW, OPW_SKU_WINDOW_PARAM, OPW_TAG,
  OPW_SCOPE_TEXT as ST, OPW_SKU_PIVOT_TEXT as PV, opwSkuMasterDef, type OpwSkuView, type OpwSkuWindow,
} from '../../constants/poWorking'
import { errorText } from '../../lib/friendlyError'
import type { ColKind } from '../../lib/ops'
import { inScope, useOpwScope } from '../../lib/opwScope'
import { useUrlParam } from '../../lib/urlState'
import { MasterView, RowForm } from './OpwMasters'
import { OpwAttention, OpwBadge as Badge, OpwChipRow, OpwEmpty, OpwHelp, OpwLoading, OpwNote, OpwSeg, OpwSummary, OpwFade } from './OpwUi'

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
    <div className="space-y-5">
      <OpwHelp>{T.SUB}</OpwHelp>
      <OpwSeg value={view} onChange={setView} options={views.map((k) => ({ key: k, label: T.VIEW[k] }))} />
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
  // rollout step D: the same warehouse picks as the PO level (in the address); none or several = the warehouse-wise view
  const scope = useOpwScope()
  const whKey = scope.warehouses.join('~')
  const [search, setSearch] = useState('')
  const [pos, setPos] = useState<Row | null>(null)
  const [form, setForm] = useState<{ kind: 'virtual' | 'remark'; r: Row } | null>(null)
  const [note, setNote] = useState('')
  // the attention tiles narrow the list to what needs work
  const [focus, setFocus] = useState<'' | 'short' | 'late'>('')

  const all: Row[] = useMemo(() => (q.data?.rows ?? []).map((r) => ({
    ...r, remarkText: r.remark?.remark ?? '',
    virtualText: r.virtualEntry ? `${num(r.virtualEntry.qty)} by ${r.virtualEntry.receivedBy}${!r.virtualEntry.isActive ? ` (${T.VIRTUAL_OFF})` : r.virtualEntry.passed ? ` (${T.VIRTUAL_PASSED})` : ''}` : '',
  })), [q.data])
  const base = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return all.filter((r) => inScope(scope.warehouses, r.warehouse) && (!needle || r.sku.toLowerCase().includes(needle) || (r.productName ?? '').toLowerCase().includes(needle)))
  }, [all, whKey, search]) // eslint-disable-line react-hooks/exhaustive-deps
  const pivot = scope.warehouses.length !== 1
  const rows = useMemo(() => (focus === 'short' ? base.filter((r) => r.netShort > 0) : focus === 'late' ? base.filter((r) => !!r.latePurchase) : base), [base, focus])

  if (q.error) return <OpwNote tone="crit">{errorText(q.error)}</OpwNote>
  if (!q.data) return <OpwLoading />
  const d = q.data
  if (!d.run) return <OpwEmpty icon={<BarChart3 className="size-5" />} title={T.NOT_RUN_TITLE} sub={T.NOT_RUN_SUB} />

  const short = base.filter((r) => r.netShort > 0)
  const late = base.filter((r) => !!r.latePurchase)
  const risk = base.reduce((a, r) => a + r.shortValue, 0)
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <OpwSeg value={win} onChange={setWin} options={windows.map((w) => ({ key: w, label: T.WINDOW[w], count: d.counts[w] }))} />
        <span className="text-[11.5px] text-ink-400">{T.WINDOW_HELP(fmtShort(d.weekEnd), fmtShort(d.nextEnd))}</span>
        <span className="ml-auto text-[11.5px] text-ink-400">{T.RUN(fmtShort(d.run.runDay), fmtShort(d.run.dataDay))}</span>
        <Button icon={<RefreshCw className="size-3.5" />} onClick={() => void q.refetch()}>Refresh</Button>
      </div>

      <OpwAttention items={[
        { key: 'short', tone: 'crit', icon: <AlertTriangle />, value: num(short.length), count: short.length, label: 'SKUs still short', hint: `${num(short.reduce((a, r) => a + r.netShort, 0))} units: add stock coming or a virtual entry`, onClick: () => setFocus(focus === 'short' ? '' : 'short'), active: focus === 'short' },
        { key: 'risk', tone: 'crit', icon: <IndianRupee />, value: inrShort(risk), count: risk > 0 ? 1 : 0, label: 'Value at risk', hint: 'not sent if nothing changes' },
        { key: 'late', tone: 'warn', icon: <CalendarClock />, value: num(late.length), count: late.length, label: 'Purchase coming too late', hint: 'chase the supplier or move the date', onClick: () => setFocus(focus === 'late' ? '' : 'late'), active: focus === 'late' },
      ]} />
      <OpwSummary items={[
        { label: 'SKUs not covered by the shelf', value: num(base.length) },
        { label: 'PO lines', value: num(base.reduce((a, r) => a + r.pos, 0)) },
        { label: 'covered by coming / transfer / virtual', value: num(base.length - short.length), title: T.DRR },
      ]} />

      <OpwChipRow label={ST.WAREHOUSE} items={d.warehouses.map((w) => ({ key: w.code, label: w.code, count: w.count }))} value={scope.warehouses} onChange={scope.setWarehouses} allCount={all.length} />
      <div className="flex flex-wrap items-center gap-2">
        {pivot && <span className="text-[12px] text-ink-600">{PV.ONE_PER_ROW}</span>}
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={T.SEARCH} className={`${inputCls} ml-auto max-w-[14rem]`} />
        <Button icon={<Download className="size-3.5" />} onClick={() => void exportRowsExcel(`open_po_working_sku_short_${win}_${d.today}`, exportCols, rows)}>Excel</Button>
      </div>
      {note && <OpwNote>{note}</OpwNote>}

      {all.length === 0 ? <OpwEmpty icon={<Inbox className="size-5" />} title={T.EMPTY_TITLE} sub={T.EMPTY_SUB} /> : pivot ? (
        <OpwFade dep={`${whKey}|${win}|pivot`}><WarehouseView rows={rows} shelf={d.shelf ?? []} order={d.warehouses.map((w) => w.code)} picked={scope.warehouses} onOpen={setPos} /></OpwFade>
      ) : (
        <OpwFade dep={`${whKey}|${win}`}><DataGrid<Row>
          pageSizeKey="opw-sku-short" cols={cols} rows={rows} rowKey={(r) => `${r.warehouse}|${r.sku}`} sticky={2} onRowClick={setPos}
          renderCell={{
            netShort: (r) => <span className={`tnum ${r.netShort > 0 ? 'font-semibold text-crit' : 'text-ok'}`}>{num(r.netShort)}</span>,
            coming: (r) => <span className="tnum" title={r.comingNext ? `Next: ${r.comingNext.day}${r.comingNext.ref ? ` · ${r.comingNext.ref}` : ''}` : undefined}>{r.coming ? num(r.coming) : '—'}</span>,
            transfer: (r) => <span className="tnum" title={r.transferFrom.join(', ') || undefined}>{r.transfer ? num(r.transfer) : '—'}</span>,
            virtual: (r) => <span className="tnum">{r.virtual ? num(r.virtual) : '—'}</span>,
          }}
          rowClass={(r) => (r.netShort > 0 ? '[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-crit)]' : 'opw-row-quiet')}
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
        /></OpwFade>
      )}

      {pos && <PosDrawer r={pos} win={win} onClose={() => setPos(null)} />}
      {form && formDef && (
        <RowForm def={formDef} row={formRow(form)} preset={{ warehouse: form.r.warehouse, pepCode: form.r.sku }} options={options.data}
          onClose={() => setForm(null)}
          onSaved={(m) => { const v = form.kind === 'virtual'; setNote(v ? T.RERUN_NOTE : m); onChanged(v) }}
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
      <div className="opw-stagger space-y-3">
        <div className="text-[12.5px] text-ink-600">{T.POS_SUB}</div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="neutral">Required {num(r.required)}</Badge><Badge tone="ok">On shelf {num(r.onShelf)}</Badge>
          <Badge tone="info">Coming {num(r.coming)}</Badge><Badge tone="primary">Transfer {num(r.transfer)}</Badge>
          <Badge tone="info">Virtual {num(r.virtual)}</Badge><Badge tone={r.netShort > 0 ? 'crit' : 'ok'}>Short {num(r.netShort)} · {inrShort(r.shortValue)}</Badge>
        </div>
        <div className="opw-hl-box rounded-[var(--radius-card)] px-3.5 py-2.5 text-[12.5px] font-medium text-ink-900">{r.action}</div>
        {q.error && <OpwNote tone="crit">{errorText(q.error)}</OpwNote>}
        {q.isPending ? <OpwLoading rows={4} /> : (
          <div className="opw-box">
            <table className="opw-table">
              <thead>
                <tr><th>#</th><th>PO</th><th>Channel</th><th>Last dispatch</th><th>Tag</th>
                  <th className="text-right">Needs</th><th className="text-right">Shelf</th><th className="text-right">Coming</th><th className="text-right">Virtual</th>
                  <th className="text-right">Transfer</th><th className="text-right">Short</th><th className="text-right">Value</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(q.data?.pos ?? []).map((p, i) => (
                  <tr key={p.uid}>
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
      </div>
    </Drawer>
  )
}

// ---- small parts ----------------------------------------------------------------------------------------------------
function Coverage({ pct }: { pct: number }) {
  const tone = pct >= 100 ? 'bg-ok' : pct >= 50 ? 'bg-warn' : 'bg-crit'
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-alt"><div className={`h-full rounded-full transition-[width] duration-500 ${tone}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>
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

// ---- rollout step D: warehouse-wise view ------------------------------------------------------------------------------
interface PivotRow { sku: string; productName: string | null; short: number; gmv: number; value: number; cells: Map<string, Row> }
/**
 * Warehouse = All (or several picked): each SKU once, total short (units, Rs at GMV), then one column per warehouse in the
 * chip order (empty ones hidden): 'short / on shelf'; a warehouse with shelf stock where the SKU is not short shows it
 * in green (a transfer could help). Click a cell = that SKU x warehouse's POs. Totals across the columns = the SKU's short.
 */
function WarehouseView({ rows, shelf, order, picked, onOpen }: { rows: Row[]; shelf: { warehouse: string; sku: string; qty: number }[]; order: string[]; picked: string[]; onOpen: (r: Row) => void }) {
  const [sortBy, setSortBy] = useState<'gmv' | 'short'>('gmv')
  const spare = new Map(shelf.map((x) => [`${x.sku}\u0001${x.warehouse}`, x.qty]))
  const bySku = new Map<string, PivotRow>()
  for (const r of rows) {
    const p = bySku.get(r.sku) ?? { sku: r.sku, productName: r.productName, short: 0, gmv: 0, value: 0, cells: new Map<string, Row>() }
    p.short += r.netShort; p.gmv += r.shortGmv ?? 0; p.value += r.shortValue; p.cells.set(r.warehouse, r)
    bySku.set(r.sku, p)
  }
  const list = [...bySku.values()].sort((a, b) => (sortBy === 'gmv' ? (b.gmv || b.value) - (a.gmv || a.value) : b.short - a.short) || a.sku.localeCompare(b.sku))
  const skus = new Set(list.map((p) => p.sku))
  const used = new Set([...rows.map((r) => r.warehouse), ...shelf.filter((x) => skus.has(x.sku)).map((x) => x.warehouse)])
  const cols = order.filter((w) => used.has(w) && inScope(picked, w))
  return (
    <div className="opw-box overflow-x-auto">
      <table className="opw-table">
        <thead><tr>
          <th className="sticky left-0 z-[1] bg-surface">SKU</th>
          <th className="text-right"><button type="button" onClick={() => setSortBy(sortBy === 'gmv' ? 'short' : 'gmv')} className="hover:text-ink-900" title="Click: sort by units / by GMV">{PV.TOTAL} {sortBy === 'gmv' ? '(₹ GMV ▼)' : '(units ▼)'}</button></th>
          {cols.map((w) => <th key={w} className="text-right font-mono" title={PV.CELL_HELP}>{w}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-line">
          {list.map((p) => (
            <tr key={p.sku}>
              <td className="sticky left-0 z-[1] bg-surface font-mono">{p.sku}<div className="max-w-[16rem] truncate text-[11px] font-sans text-ink-400">{p.productName ?? ''}</div></td>
              <td className="text-right tnum">
                <div className={p.short > 0 ? 'font-semibold text-crit' : 'text-ok'}>{num(p.short)}</div>
                <div className="text-[11px] text-ink-400">{inrShort(p.gmv || p.value)}{p.gmv ? ' GMV' : ''}</div>
              </td>
              {cols.map((w) => {
                const c = p.cells.get(w)
                const free = spare.get(`${p.sku}\u0001${w}`) ?? 0
                if (c) return (
                  <td key={w} className="text-right tnum">
                    <button type="button" onClick={() => onOpen(c)} title={PV.CELL_HELP} className="rounded px-1.5 py-0.5 hover:bg-alt">
                      <span className={c.netShort > 0 ? 'font-semibold text-crit' : 'text-ink-600'}>{num(c.netShort)}</span>
                      <span className="text-ink-400"> / {num(c.onShelf)}</span>
                    </button>
                  </td>
                )
                return <td key={w} className="text-right tnum">{free > 0 ? <span className="text-ok" title={PV.SPARE(free)}>0 / {num(free)}</span> : <span className="text-ink-400">—</span>}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
