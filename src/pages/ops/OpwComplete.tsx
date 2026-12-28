import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AlertTriangle, Download, Inbox } from 'lucide-react'
import { listOpwCompletePos, type OpwCompletePo } from '../../api/poWorking'
import { Button } from '../../components/ui'
import { DataGrid, exportRowsExcel, inputCls } from '../../components/kit'
import { OPW_COMPLETE_TEXT as T, OPW_OUTCOME_TEXT as OT, OPW_PO_STATUS, OPW_PO_STATUS_TEXT as PS, OPW_SCOPE_TEXT as ST } from '../../constants/poWorking'
import { errorText } from '../../lib/friendlyError'
import type { ColKind } from '../../lib/ops'
import { inScope, useOpwScope } from '../../lib/opwScope'
import { PoStatusCell, ShipmentCell } from './OpwPackages'
import { OpwChipRow, OpwEmpty, OpwFade, OpwHelp, OpwLoading, OpwNote, OpwSelect, OpwSummary } from './OpwUi'

/*
 * Open PO Working > Complete Orders (PM 2026-12-28, POSTFG-64): POs with nothing left to do (every shipment RTS or
 * dispatched, or cancelled), GET /po-working/complete-pos. READ ONLY. The warehouse + channel picks are the page's own.
 */
const DEFAULT_DAYS = 15
const num = (v: number) => v.toLocaleString('en-IN')
const inrShort = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : `₹${num(Math.round(v))}`)

type Row = OpwCompletePo & { statusText: string; closedText: string; ship1: string; ship2: string; ship3: string }
const label = (s: string) => OPW_PO_STATUS[s]?.label ?? s
const ship = (r: OpwCompletePo, from: number, to?: number) => r.shipments.slice(from, to).map((x) => `${label(x.status)} (${x.code})`).join(', ')
const tally = (list: Row[], key: (r: Row) => string) => { const m = new Map<string, number>(); for (const r of list) m.set(key(r), (m.get(key(r)) ?? 0) + 1); return m }

export default function OpwComplete() {
  const [days, setDays] = useState(DEFAULT_DAYS)
  const q = useQuery({ queryKey: ['po-working', 'complete-pos', days], queryFn: ({ signal }) => listOpwCompletePos(days, signal), placeholderData: keepPreviousData })
  const scope = useOpwScope()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<string[]>([])

  const all: Row[] = useMemo(() => (q.data?.rows ?? []).map((r) => ({
    ...r, statusText: label(r.status), closedText: T.CLOSED_BY[r.closedBy] ?? r.closedBy, ship1: ship(r, 0, 1), ship2: ship(r, 1, 2), ship3: ship(r, 2),
  })), [q.data])
  if (q.error) return <OpwNote tone="crit">{errorText(q.error)}</OpwNote>
  if (!q.data) return <OpwLoading />

  const needle = search.trim().toLowerCase()
  const found = needle ? all.filter((r) => [r.poNumber, r.channel, r.location, r.saleOrderCode].some((v) => (v ?? '').toLowerCase().includes(needle))) : all
  const okWh = (r: Row) => inScope(scope.warehouses, r.warehouse)
  const okCh = (r: Row) => inScope(scope.channels, r.channel)
  const okSt = (r: Row) => !status.length || status.includes(r.status)
  // the counts on each chip row = what the other rows and the search leave
  const forWh = found.filter((r) => okCh(r) && okSt(r)), forCh = found.filter((r) => okWh(r) && okSt(r)), forSt = found.filter((r) => okWh(r) && okCh(r))
  const chips = (list: Row[], key: (r: Row) => string, picked: string[], none: string) => {
    const counts = tally(list, key)
    return [...tally(all, key)].sort((a, b) => b[1] - a[1]).map(([k]) => ({ key: k, label: k || none, count: counts.get(k) ?? 0 })).filter((c) => c.count > 0 || picked.includes(c.key))
  }
  const stCount = tally(forSt, (r) => r.status)
  const rows = forSt.filter(okSt)
  const cols: [string, keyof Row, ColKind][] = [
    ['PO number', 'poNumber', 'mono'], ['Channel', 'channel', 'text'], [PS.COLUMN, 'statusText', 'text'], ['PO date', 'poDate', 'date'],
    [OT.PO_QTY, 'qty', 'num'], [OT.PO_VALUE, 'value', 'money'], [OT.GMV, 'gmv', 'money'], ['Location', 'location', 'text'], ['Warehouse', 'warehouse', 'mono'],
    ['Sale order', 'saleOrderCode', 'mono'], [T.DISPATCHED_ON, 'dispatchDate', 'date'], [T.DELIVERED_ON, 'deliveredDate', 'date'], [T.INVOICE, 'invoices', 'mono'],
    [T.TEAM_STATUS, 'teamStatus', 'text'], [T.FROM, 'closedText', 'text'],
  ]
  const exportCols: [string, keyof Row, ColKind][] = [...cols, [PS.SHIPMENT(1), 'ship1', 'text'], [PS.SHIPMENT(2), 'ship2', 'text'], [PS.SHIPMENT(3), 'ship3', 'text']]

  return (
    <div className="space-y-5">
      <OpwHelp>{T.HELP} {T.RTS_ALWAYS}</OpwHelp>
      <OpwSummary items={[
        { label: T.TOTAL, value: num(rows.length) }, { label: T.VALUE, value: inrShort(rows.reduce((a, r) => a + r.value, 0)) },
        ...T.STATUSES.map((s) => ({ label: label(s), value: num(rows.filter((r) => r.status === s).length) })),
      ]} />
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${inputCls} w-72`} placeholder={T.SEARCH} value={search} onChange={(e) => setSearch(e.target.value)} />
        <span className="text-[12px] text-ink-600">{T.WINDOW}</span>
        <OpwSelect className="w-40" value={String(days)} onChange={(v) => setDays(Number(v))} options={q.data.dayOptions.map((d) => ({ value: String(d), label: T.DAYS(d) }))} />
        <div className="ml-auto"><Button icon={<Download className="size-3.5" />} disabled={!rows.length} onClick={() => exportRowsExcel(`complete_orders_${q.data.today}`, exportCols, rows)}>Excel</Button></div>
      </div>
      <div className="space-y-2">
        <OpwChipRow label={ST.WAREHOUSE} items={chips(forWh, (r) => r.warehouse ?? '', scope.warehouses, ST.NO_WAREHOUSE)} value={scope.warehouses} onChange={scope.setWarehouses} allCount={forWh.length} />
        <OpwChipRow label={ST.CHANNEL} items={chips(forCh, (r) => r.channel, scope.channels, ST.NO_CHANNEL)} value={scope.channels} onChange={scope.setChannels} allCount={forCh.length} />
        <OpwChipRow label={T.STATUS} items={T.STATUSES.map((s) => ({ key: s, label: label(s), count: stCount.get(s) ?? 0 }))} value={status} onChange={setStatus} allCount={forSt.length} />
      </div>
      {q.data.truncated && <OpwNote tone="warn" icon={<AlertTriangle />}>{T.TRUNCATED(all.length)}</OpwNote>}
      {!rows.length ? <OpwEmpty icon={<Inbox className="size-5" />} title={T.EMPTY_TITLE} sub={T.EMPTY_SUB} /> : (
        <OpwFade dep={`${scope.warehouses.join('~')}|${scope.channels.join('~')}|${status.join('~')}|${days}`}>
          <DataGrid<Row> pageSizeKey="opw-complete-pos" cols={cols} rows={rows} rowKey={(r) => String(r.uid)} sticky={3} stickyWidths={[184, 132, 148]}
            renderCell={{ statusText: (r) => <PoStatusCell s={{ status: r.status, shipments: r.shipments, leftUnits: 0 }} /> }}
            trailing={[1, 2, 3].map((n) => ({
              label: PS.SHIPMENT(n), render: (r: Row) => <ShipmentCell s={{ status: r.status, shipments: r.shipments, leftUnits: 0 }} n={n} />,
              sortValue: (r: Row) => OPW_PO_STATUS[r.shipments[n - 1]?.status ?? '']?.rank ?? -1,
            }))} />
        </OpwFade>
      )}
    </div>
  )
}
