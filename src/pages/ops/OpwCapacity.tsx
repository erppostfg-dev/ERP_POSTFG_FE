import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Gauge, Info, RefreshCw } from 'lucide-react'
import { getOpwCapacity, getOpwCapacityPos, type OpwCapacity as Cap } from '../../api/poWorking'
import { Badge, Button, Card, Drawer, PillToggle } from '../../components/ui'
import { OPW_CAP_COL, OPW_CAP_TEXT as T, OPW_CAP_UNIT, OPW_OPTION_LABEL, OPW_TAG, type OpwCapUnit } from '../../constants/poWorking'
import { errorText } from '../../lib/friendlyError'

/*
 * Open PO Working > Table capacity (step 8, 2026-12-07): the design's grid (figma-make-postfg-erp TableCapacity.tsx) on
 * the engine's newest plan (GET /po-working/capacity, read only): units to pack per channel group per pack day for the
 * next 7 days + Later / No clarity / Allocated in Uniware / Putaway pending, status rows, open POs, capacity per day and
 * utilisation (amber from 80 %, red above 100 %). Click a number = its POs; click a PO = its drawer on the PO level.
 * Internal-transfer picklist and per-day capacity changes = later.
 */

const KEY = ['po-working', 'capacity']
const ALL = 'all'
const num = (v: number) => v.toLocaleString('en-IN')
const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC' })
const fmtShort = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '—')

interface CellPick { col: string; group?: string }

export default function OpwCapacity({ onOpenPo }: { onOpenPo: (uid: number) => void }) {
  const [wh, setWh] = useState(ALL)
  const [unit, setUnit] = useState<OpwCapUnit>(OPW_CAP_UNIT.UNITS)
  const [pick, setPick] = useState<CellPick | null>(null)
  const q = useQuery({ queryKey: [...KEY, wh], queryFn: ({ signal }) => getOpwCapacity(wh, signal) })

  if (q.error) return <div className="text-[12.5px] text-crit">{errorText(q.error)}</div>
  if (!q.data) return <div className="text-[13px] text-ink-600">Loading…</div>
  const d = q.data
  const per = d.capacity.unitsPerTable
  const asTables = unit === OPW_CAP_UNIT.TABLES && !!per
  const fmt = (v: number | undefined) => (!v ? '' : asTables ? (v / per).toFixed(1) : num(v))
  const colName = (c: string) => (d.days.includes(c) ? dayLabel(c) : T.COL[c] ?? c)

  return (
    <div className="space-y-4">
      <p className="text-[12.5px] text-ink-600">{T.SUB}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-ink-400">Warehouse</span>
        {[ALL, ...d.warehouses.map((w) => w.code)].map((w) => (
          <button key={w} type="button" onClick={() => setWh(w)}
            className={`h-7 rounded-full border px-3 text-[12px] font-semibold transition-colors ${wh === w ? 'border-primary bg-primary text-white' : 'border-line bg-surface text-ink-600 hover:text-ink-900'}`}>
            {w === ALL ? T.ALL : w}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          {d.run && <span className="text-[11.5px] text-ink-400">{T.RUN(fmtShort(d.run.runDay), fmtShort(d.run.dataDay))}</span>}
          <span title={per ? undefined : T.TABLES_OFF}>
            <PillToggle value={per ? unit : OPW_CAP_UNIT.UNITS} onChange={(v) => { if (per) setUnit(v) }} options={Object.values(OPW_CAP_UNIT).map((k) => ({ key: k, label: T.UNIT[k] }))} />
          </span>
          <Button icon={<RefreshCw className="size-3.5" />} onClick={() => void q.refetch()}>Refresh</Button>
        </div>
      </div>

      <Card className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2.5 text-[12.5px] text-ink-600">
        {d.capacity.units !== null && d.capacity.tables !== null && per !== null
          ? <span className="font-semibold text-ink-900">{T.CAPACITY(d.capacity.tables, per, d.capacity.units)}</span> : null}
        {d.capacity.notSet.length > 0 && <span className="text-warn">{T.NOT_SET(d.capacity.notSet.join(', '))}</span>}
        <span className="flex items-center gap-1.5 text-[11.5px] text-ink-400"><Info className="size-3.5" />{T.HOW}</span>
      </Card>

      {!d.run ? (
        <Card className="flex flex-col items-center gap-2 px-6 py-12 text-center">
          <div className="grid size-10 place-items-center rounded-full bg-primary-soft text-primary"><Gauge className="size-5" /></div>
          <div className="text-[14px] font-semibold text-ink-900">{T.NOT_RUN_TITLE}</div>
          <div className="max-w-md text-[12.5px] text-ink-600">{T.NOT_RUN_SUB}</div>
        </Card>
      ) : <Grid d={d} fmt={fmt} colName={colName} onPick={setPick} />}

      {pick && <CellDrawer wh={wh} pick={pick} title={T.POS_TITLE(colName(pick.col), pick.group ?? null)} onClose={() => setPick(null)}
        onOpenPo={(uid) => { setPick(null); onOpenPo(uid) }} />}
    </div>
  )
}

// ---- the grid -------------------------------------------------------------------------------------------------------
function Grid({ d, fmt, colName, onPick }: { d: Cap; fmt: (v: number | undefined) => string; colName: (c: string) => string; onPick: (p: CellPick) => void }) {
  const th = 'border border-line px-2 py-2 text-center text-[11px] font-semibold leading-tight text-ink-900'
  const td = 'tnum border border-line px-2 py-1.5 text-center text-[12.5px]'
  const clickable = (c: string) => c !== OPW_CAP_COL.PUTAWAY
  const cell = (c: string, v: number | undefined, group?: string, cls = '') => (
    <td key={c} className={`${td} ${cls}`}>
      {v && clickable(c)
        ? <button type="button" onClick={() => onPick({ col: c, group })} className="tnum underline-offset-2 hover:text-primary hover:underline">{fmt(v)}</button>
        : fmt(v)}
    </td>
  )
  const rowTotal = (cells: Record<string, number>) => d.columns.reduce((a, c) => a + (cells[c] ?? 0), 0)
  const status: [keyof Cap['status'], string, string][] = [
    ['planned', T.ROW.PLANNED, 'bg-ok-soft'], ['partial', T.ROW.PARTIAL, 'bg-warn-soft'], ['unsolved', T.ROW.UNSOLVED, 'bg-crit-soft'],
  ]
  const short = d.perDay.reduce((a, p) => a + p.capacityShortPos, 0)
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface">
        <table className="w-full border-collapse">
          <tbody>
            <tr className="bg-canvas">
              <td className={`${th} w-40 text-left`}>{T.ROW.GROUP}</td>
              {d.columns.map((c) => <td key={c} className={`${th} min-w-[84px]`} title={T.COL_HELP[c]}>{colName(c)}</td>)}
              <td className={th}>{T.ROW.GRAND}</td>
            </tr>
            <tr className="bg-primary-soft font-semibold">
              <td className={`${th} text-left`}>{T.ROW.TOTAL}</td>
              {d.columns.map((c) => cell(c, d.totals[c], undefined, 'font-semibold'))}
              <td className={`${td} font-semibold`}>{fmt(rowTotal(d.totals))}</td>
            </tr>
            {status.map(([k, label, cls]) => (
              <tr key={k} className={cls}>
                <td className={`${th} text-left`} title={T.ROW_HELP[k]}>{label}</td>
                {d.columns.map((c) => <td key={c} className={td}>{fmt(d.status[k][c])}</td>)}
                <td className={`${td} font-semibold`}>{fmt(rowTotal(d.status[k]))}</td>
              </tr>
            ))}
            <tr className="bg-alt">
              <td className={`${th} text-left italic`}>{T.ROW.OPEN}</td>
              {d.columns.map((c) => <td key={c} className={td}>{d.openPos[c] ? num(d.openPos[c]) : ''}</td>)}
              <td className={td}>{num(Object.values(d.openPos).reduce((a, v) => a + v, 0))}</td>
            </tr>
            {d.groups.map((g) => (
              <tr key={g.name} className="hover:bg-canvas">
                <td className="border border-line px-3 py-1.5 text-[12.5px]">{g.name}</td>
                {d.columns.map((c) => cell(c, g.cells[c], g.name))}
                <td className={`${td} font-medium`}>{fmt(g.total)}</td>
              </tr>
            ))}
            <tr>
              <td className={`${th} text-left`}>{T.ROW.CAPACITY}</td>
              {d.columns.map((c) => {
                const p = d.perDay.find((x) => x.day === c)
                return <td key={c} className={`${td} text-ink-600`}>{p?.capacity ? fmt(p.capacity) : ''}</td>
              })}
              <td className={td} />
            </tr>
            <tr>
              <td className={`${th} text-left`}>{T.ROW.UTIL}</td>
              {d.columns.map((c) => {
                const p = d.perDay.find((x) => x.day === c)
                if (!p || p.utilisationPct === null) return <td key={c} className={td} />
                const pct = p.utilisationPct
                const tone = pct > d.fullPct ? 'bg-crit-soft text-crit' : pct >= d.warnPct ? 'bg-warn-soft text-warn' : 'text-ok'
                return <td key={c} className={`${td} font-semibold ${tone}`} title={p.capacityShortPos ? T.CAP_SHORT(p.capacityShortPos) : undefined}>{Math.round(pct)}%</td>
              })}
              <td className={td} />
            </tr>
          </tbody>
        </table>
      </div>
      {short > 0 && <div className="text-[12px] text-warn">{T.CAP_SHORT(short)}</div>}
    </div>
  )
}

// ---- the POs behind a cell ------------------------------------------------------------------------------------------
function CellDrawer({ wh, pick, title, onClose, onOpenPo }: { wh: string; pick: CellPick; title: string; onClose: () => void; onOpenPo: (uid: number) => void }) {
  const q = useQuery({
    queryKey: [...KEY, 'pos', wh, pick.col, pick.group ?? ''],
    queryFn: ({ signal }) => getOpwCapacityPos({ warehouse: wh, col: pick.col, group: pick.group }, signal),
  })
  return (
    <Drawer open wide onClose={onClose} title={title} sub={T.POS_SUB} footer={(close) => <Button onClick={close}>Close</Button>}>
      <div className="space-y-3">
        {q.error && <div className="text-[12.5px] text-crit">{errorText(q.error)}</div>}
        {q.isPending ? <div className="text-[13px] text-ink-600">Loading…</div> : (
          <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
            <table className="w-full text-[12.5px]">
              <thead className="bg-canvas text-left text-[11px] uppercase tracking-wide text-ink-400">
                <tr><th className="px-3 py-2">#</th><th className="px-3 py-2">PO</th><th className="px-3 py-2">Channel</th><th className="px-3 py-2">Warehouse</th><th className="px-3 py-2">Tag</th>
                  <th className="px-3 py-2">Recommended</th><th className="px-3 py-2">Pack day</th><th className="px-3 py-2">Last dispatch</th>
                  <th className="px-3 py-2 text-right">Units</th><th className="px-3 py-2 text-right">Unsolved</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(q.data?.pos ?? []).map((p, i) => (
                  <tr key={`${p.uid}-${i}`} className="cursor-pointer hover:bg-canvas" onClick={() => onOpenPo(p.uid)}>
                    <td className="px-3 py-2 tnum text-ink-400">{i + 1}</td>
                    <td className="px-3 py-2 font-mono text-primary">{p.poNumber}</td>
                    <td className="px-3 py-2">{p.channel ?? '—'}</td>
                    <td className="px-3 py-2 font-mono">{p.warehouse}</td>
                    <td className="px-3 py-2"><Badge tone={OPW_TAG[p.tag]?.tone ?? 'neutral'}>{OPW_TAG[p.tag]?.label ?? p.tag}</Badge></td>
                    <td className="px-3 py-2">{p.recommended ? OPW_OPTION_LABEL[p.recommended] ?? p.recommended : '—'}{p.status ? <span className="ml-1.5 text-[11px] text-ink-400">{T.STATUS[p.status]}</span> : null}</td>
                    <td className="px-3 py-2 tnum">{fmtShort(p.packDay)}{p.capacityShort ? <span className="ml-1.5 text-[11px] text-warn">{T.CAPACITY_FULL}</span> : null}</td>
                    <td className="px-3 py-2 tnum">{fmtShort(p.lastDispatch)}</td>
                    <td className="px-3 py-2 text-right tnum">{num(p.units)}</td>
                    <td className={`px-3 py-2 text-right tnum ${p.short > 0 ? 'font-semibold text-crit' : 'text-ink-400'}`}>{p.short ? num(p.short) : '—'}</td>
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
