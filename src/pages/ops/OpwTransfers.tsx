import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { AlertTriangle, ArrowRight, Download, IndianRupee, Inbox, RefreshCw, Truck } from 'lucide-react'
import { createOpwTransferDrafts, getOpwTransfers, type OpwTransferDraftResult, type OpwTransferRow } from '../../api/poWorking'
import { Button, Drawer } from '../../components/ui'
import { DataGrid, exportRowsExcel, inputCls } from '../../components/kit'
import { OPW_SCOPE_TEXT as ST, OPW_TRANSFER_TEXT as T } from '../../constants/poWorking'
import { PATHS } from '../../constants/pages'
import { errorText } from '../../lib/friendlyError'
import type { ColKind } from '../../lib/ops'
import { inScope, useOpwScope } from '../../lib/opwScope'
import { useCanEditOpw } from '../../lib/opwFinal'
import { OpwAttention, OpwBadge as Badge, OpwChipRow, OpwEmpty, OpwFade, OpwHelp, OpwLoading, OpwNote, OpwSummary } from './OpwUi'

/*
 * Open PO Working > Transfers (rollout item 8, 2026-12-16): every transfer the engine's newest run suggests, one row per
 * route (from -> to) x SKU (GET /po-working/transfers): units, POs covered, value saved (PO price, GMV below), arrives by
 * against the earliest PO's last dispatch day, what the source keeps. Tick rows -> 'Create transfer drafts' (2026-12-28,
 * POSTFG-64): one D2C draft per route; Planning's at once, the warehouse team's through Approvals (PM 2026-12-30). The warehouse picks (?wh=) match a row by its
 * source OR destination. Click = the POs it covers; a PO opens on the PO level.
 */

const KEY = ['po-working', 'transfers']
const num = (v: number) => v.toLocaleString('en-IN')
const inrShort = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : `₹${num(Math.round(v))}`)
const plural = (n: number, word: string) => `${num(n)} ${word}${n === 1 ? '' : 's'}`
const fmtShort = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '—')

type Row = OpwTransferRow & { route: string; channelsText: string; statusText: string }
const keyOf = (r: Row) => `${r.from}|${r.to}|${r.sku}`

export default function OpwTransfers({ onOpenPo }: { onOpenPo: (uid: number) => void }) {
  const q = useQuery({ queryKey: KEY, queryFn: ({ signal }) => getOpwTransfers(signal) })
  const scope = useOpwScope()
  const whKey = scope.warehouses.join('~')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<Row | null>(null)
  const editor = useCanEditOpw()
  const qc = useQueryClient()
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [made, setMade] = useState<{ results: OpwTransferDraftResult[]; skipped: number } | null>(null)
  const [focus, setFocus] = useState<'' | 'late' | 'neg'>('')

  const all: Row[] = useMemo(() => (q.data?.rows ?? []).map((r) => ({
    ...r, route: `${r.from} → ${r.to}`, channelsText: r.channels.join(', '), statusText: T.STATUS[r.status] ?? r.status,
  })), [q.data])
  const base = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return all.filter((r) => (!scope.warehouses.length || inScope(scope.warehouses, r.from) || inScope(scope.warehouses, r.to))
      && (!needle || r.sku.toLowerCase().includes(needle) || (r.productName ?? '').toLowerCase().includes(needle) || r.pos.some((p) => p.poNumber.toLowerCase().includes(needle))))
  }, [all, whKey, search]) // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => (focus === 'late' ? base.filter((r) => !r.onTime) : focus === 'neg' ? base.filter((r) => r.leftAtSource < 0) : base), [base, focus])

  if (q.error) return <OpwNote tone="crit">{errorText(q.error)}</OpwNote>
  if (!q.data) return <OpwLoading />
  const d = q.data
  const canAsk = editor || d.mayAsk
  if (!d.run) return <OpwEmpty icon={<Truck className="size-5" />} title={T.NOT_RUN_TITLE} sub={T.NOT_RUN_SUB} />

  // only what is still free and shown can be ticked into a draft
  const chosen = rows.filter((r) => r.status === 'suggested' && ticked.has(keyOf(r)))
  const lanes = new Set(chosen.map((r) => r.route))
  const create = async () => {
    setBusy(true)
    setError('')
    try {
      const out = await createOpwTransferDrafts(d.run!.id, chosen.map(({ from, to, sku }) => ({ from, to, sku })))
      setMade({ results: out.results, skipped: out.skipped.length })
      setTicked(new Set())
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
      setAsking(false)
      void qc.invalidateQueries({ queryKey: KEY })
      void qc.invalidateQueries({ queryKey: ['approvals', 'transfers'] })
    }
  }

  // warehouse chips: every source / destination with its row count
  const whCount = new Map<string, number>()
  for (const r of all) for (const w of new Set([r.from, r.to])) whCount.set(w, (whCount.get(w) ?? 0) + 1)
  const late = base.filter((r) => !r.onTime)
  const neg = base.filter((r) => r.leftAtSource < 0)
  const saved = base.reduce((a, r) => a + r.valueSaved, 0)
  const cols: [string, keyof Row, ColKind][] = [
    ['From → To', 'route', 'mono'], ['SKU', 'sku', 'mono'], ['Product', 'productName', 'text'], ['Transfer qty', 'qty', 'num'], ['POs covered', 'poCount', 'num'],
    ['Value saved', 'valueSaved', 'money'], ['Arrives by', 'arrivesBy', 'date'], ['Earliest dispatch', 'firstDispatch', 'date'], ['Left at source', 'leftAtSource', 'num'],
  ]
  const exportCols: [string, keyof Row, ColKind][] = [
    ['From', 'from', 'mono'], ['To', 'to', 'mono'], ...cols.slice(1), ['GMV saved', 'gmvSaved', 'money'], ['Transfer days', 'transferDays', 'num'],
    ['Shelf at source', 'shelfAtSource', 'num'], ['Channels', 'channelsText', 'text'], ['Status', 'statusText', 'text'],
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <OpwHelp>{T.HELP}</OpwHelp>
        <span className="ml-auto text-[11.5px] text-ink-400">{T.RUN(fmtShort(d.run.runDay), fmtShort(d.run.dataDay))}</span>
        <Button icon={<RefreshCw className="size-3.5" />} onClick={() => void q.refetch()}>Refresh</Button>
      </div>

      <OpwAttention items={[
        { key: 'saved', tone: 'ok', icon: <IndianRupee />, value: inrShort(saved), count: saved > 0 ? 1 : 0, label: 'Loss avoided if moved', hint: plural(base.reduce((a, r) => a + r.qty, 0), 'unit') + ' on ' + plural(new Set(base.map((r) => r.route)).size, 'route') },
        { key: 'late', tone: 'warn', icon: <AlertTriangle />, value: num(late.length), count: late.length, label: 'Arrive too late', hint: T.LATE, onClick: () => setFocus(focus === 'late' ? '' : 'late'), active: focus === 'late' },
        { key: 'neg', tone: 'crit', icon: <AlertTriangle />, value: num(neg.length), count: neg.length, label: 'Source would run short', hint: T.LEFT_NEG, onClick: () => setFocus(focus === 'neg' ? '' : 'neg'), active: focus === 'neg' },
      ]} />
      <OpwSummary items={[
        { label: 'transfer rows', value: num(base.length) },
        { label: 'POs covered', value: num(new Set(base.flatMap((r) => r.pos.map((p) => p.uid))).size) },
        { label: 'GMV saved', value: inrShort(base.reduce((a, r) => a + r.gmvSaved, 0)) },
      ]} />

      <OpwChipRow label={ST.WAREHOUSE} items={[...whCount].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([code, count]) => ({ key: code, label: code, count }))}
        value={scope.warehouses} onChange={scope.setWarehouses} allCount={all.length} />
      <div className="flex flex-wrap items-center gap-2">
        {canAsk && (asking && chosen.length ? (
          <>
            <Button variant="primary" disabled={busy} onClick={() => void create()}>{T.CONFIRM_YES}</Button>
            <Button disabled={busy} onClick={() => setAsking(false)}>{T.CONFIRM_NO}</Button>
            <span className="text-[12px] text-ink-700">{T.CONFIRM(lanes.size, d.direct)}</span>
          </>
        ) : (
          <>
            <Button variant="primary" icon={<Truck className="size-3.5" />} disabled={!chosen.length} onClick={() => { setMade(null); setAsking(true) }}>{T.CREATE(chosen.length, d.direct)}</Button>
            <span className="max-w-[34rem] text-[11.5px] text-ink-400">{T.CREATE_HINT(d.direct)}</span>
          </>
        ))}
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={T.SEARCH} className={`${inputCls} ml-auto max-w-[14rem]`} />
        <Button icon={<Download className="size-3.5" />} onClick={() => void exportRowsExcel(`open_po_working_transfers_${d.today}`, exportCols, rows)}>Excel</Button>
      </div>

      {error && <OpwNote tone="crit">{error}</OpwNote>}
      {made && (
        <OpwNote tone={made.results.some((r) => r.status === 'failed') ? 'warn' : 'ok'}>
          {made.results.map((r) => (
            <div key={r.id}><span className="font-mono">{r.from} → {r.to}</span>: {plural(r.units, 'unit')}, {T.RESULT[r.status] ?? r.status}{r.transferCode ? ` (${r.transferCode})` : ''}{r.error ? `: ${r.error}` : ''}</div>
          ))}
          {made.skipped > 0 && <div>{T.SKIPPED(made.skipped)}</div>}
          <Link to={PATHS.D2C_TRANSFERS} className="font-semibold underline underline-offset-2">{T.OPEN_D2C}</Link>
        </OpwNote>
      )}

      {all.length === 0 ? <OpwEmpty icon={<Inbox className="size-5" />} title={T.EMPTY_TITLE} sub={T.EMPTY_SUB} /> : (
        <OpwFade dep={`${whKey}|${focus}`}><DataGrid<Row>
          pageSizeKey="opw-transfers" cols={cols} rows={rows} rowKey={keyOf} sticky={2}
          selected={canAsk ? ticked : undefined} onSelectedChange={canAsk ? setTicked : undefined} onRowClick={setOpen}
          renderCell={{
            route: (r) => <span className="inline-flex items-center gap-1 font-mono text-[12px]">{r.from}<ArrowRight className="size-3 text-ink-400" />{r.to}</span>,
            valueSaved: (r) => <span className="tnum" title={`GMV ${inrShort(r.gmvSaved)}`}>{inrShort(r.valueSaved)}<span className="block text-[11px] text-ink-400">GMV {inrShort(r.gmvSaved)}</span></span>,
            firstDispatch: (r) => <span className="tnum">{fmtShort(r.firstDispatch)}</span>,
            arrivesBy: (r) => <span className={`tnum ${r.onTime ? '' : 'font-semibold text-warn'}`} title={r.onTime ? `${r.transferDays} days on this route` : T.LATE}>{fmtShort(r.arrivesBy)}</span>,
            leftAtSource: (r) => <span className={`tnum ${r.leftAtSource < 0 ? 'font-semibold text-crit' : ''}`} title={r.leftAtSource < 0 ? T.LEFT_NEG : `Shelf ${num(r.shelfAtSource)}`}>{num(r.leftAtSource)}</span>,
          }}
          rowClass={(r) => (r.leftAtSource < 0 || !r.onTime ? '[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-warn)]' : '')}
          trailing={[
            { label: 'Channels', render: (r) => <span className="text-[12px] text-ink-600">{r.channelsText || '—'}</span>, sortValue: (r) => r.channelsText },
            { label: 'Status', render: (r) => <span className="inline-flex items-center gap-1.5"><Badge tone={r.status === 'suggested' ? 'neutral' : 'info'}>{r.statusText}</Badge>{r.coveredBy && <span className="font-mono text-[11.5px] text-ink-400">{r.coveredBy}</span>}</span>, sortValue: (r) => r.statusText },
          ]}
        /></OpwFade>
      )}
      {open && <PosDrawer r={open} onClose={() => setOpen(null)} onOpenPo={onOpenPo} />}
    </div>
  )
}

function PosDrawer({ r, onClose, onOpenPo }: { r: Row; onClose: () => void; onOpenPo: (uid: number) => void }) {
  return (
    <Drawer open wide onClose={onClose} title={<span className="font-mono">{r.sku} · {r.route}</span>} sub={r.productName ?? T.POS_SUB}
      footer={(close) => <Button onClick={close}>Close</Button>}>
      <div className="opw-stagger space-y-3">
        <div className="flex flex-wrap gap-2">
          <Badge tone="primary">Move {num(r.qty)}</Badge><Badge tone="ok">Saves {inrShort(r.valueSaved)} · GMV {inrShort(r.gmvSaved)}</Badge>
          <Badge tone={r.onTime ? 'info' : 'warn'}>Arrives {fmtShort(r.arrivesBy)} ({r.transferDays} d)</Badge>
          <Badge tone={r.leftAtSource < 0 ? 'crit' : 'neutral'}>Left at {r.from}: {num(r.leftAtSource)} of {num(r.shelfAtSource)}</Badge>
        </div>
        <div className="text-[12.5px] text-ink-600">{T.POS_SUB}</div>
        <div className="opw-box">
          <table className="opw-table">
            <thead><tr><th>#</th><th>PO</th><th>Channel</th><th>Last dispatch</th><th className="text-right">Units moved</th></tr></thead>
            <tbody className="divide-y divide-line">
              {r.pos.map((p, i) => (
                <tr key={p.uid} className="cursor-pointer hover:bg-surface-2" onClick={() => { onClose(); onOpenPo(p.uid) }}>
                  <td className="tnum text-ink-400">{i + 1}</td>
                  <td className="font-mono text-primary">{p.poNumber}</td>
                  <td>{p.channel ?? '—'}</td>
                  <td className="tnum">{fmtShort(p.lastDispatch)}</td>
                  <td className="tnum text-right">{num(p.qty)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {r.poCount > r.pos.length && <div className="text-[11.5px] text-ink-400">{`Showing ${num(r.pos.length)} of ${num(r.poCount)} POs`}</div>}
      </div>
    </Drawer>
  )
}
