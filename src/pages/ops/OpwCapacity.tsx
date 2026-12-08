import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Gauge, PackageX, RefreshCw, Settings2 } from 'lucide-react'
import { getOpwCapacity, getOpwCapacityPos, type OpwCapacity as Cap } from '../../api/poWorking'
import { Button, Drawer } from '../../components/ui'
import { OPW_CAP_COL, OPW_CAP_TEXT as T, OPW_CAP_UNIT, OPW_OPTION_LABEL, OPW_TAG, type OpwCapUnit } from '../../constants/poWorking'
import { errorText } from '../../lib/friendlyError'
import { OpwAttention, OpwBadge as Badge, OpwChip, OpwEmpty, OpwHelp, OpwLabel, OpwLoading, OpwNote, OpwSeg, OpwFade } from './OpwUi'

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
  // keeps the last grid while another warehouse loads (no blank flash)
  const q = useQuery({ queryKey: [...KEY, wh], queryFn: ({ signal }) => getOpwCapacity(wh, signal), placeholderData: (prev) => prev })

  if (q.error) return <OpwNote tone="crit">{errorText(q.error)}</OpwNote>
  if (!q.data) return <OpwLoading />
  const d = q.data
  const per = d.capacity.unitsPerTable
  const asTables = unit === OPW_CAP_UNIT.TABLES && !!per
  const fmt = (v: number | undefined) => (!v ? '' : asTables ? (v / per).toFixed(1) : num(v))
  const colName = (c: string) => (d.days.includes(c) ? dayLabel(c) : T.COL[c] ?? c)
  const unsolved = Object.values(d.status.unsolved).reduce((a, v) => a + (v ?? 0), 0)
  const overCap = d.perDay.reduce((a, p) => a + p.capacityShortPos, 0)
  const fullDays = d.perDay.filter((p) => p.capacityShortPos > 0).length

  return (
    <div className="space-y-5">
      <OpwHelp>{T.SUB} {T.HOW}</OpwHelp>
      <div className="flex flex-wrap items-center gap-2">
        <OpwLabel className="mr-1">Warehouse</OpwLabel>
        {[ALL, ...d.warehouses.map((w) => w.code)].map((w) => (
          <OpwChip key={w} on={wh === w} onClick={() => setWh(w)}>{w === ALL ? T.ALL : w}</OpwChip>
        ))}
        <div className="ml-auto flex items-center gap-2">
          {d.run && <span className="text-[11.5px] text-ink-400">{T.RUN(fmtShort(d.run.runDay), fmtShort(d.run.dataDay))}</span>}
          <span title={per ? undefined : T.TABLES_OFF}>
            <OpwSeg value={per ? unit : OPW_CAP_UNIT.UNITS} onChange={(v) => { if (per) setUnit(v) }} options={Object.values(OPW_CAP_UNIT).map((k) => ({ key: k, label: T.UNIT[k], disabled: !per && k !== OPW_CAP_UNIT.UNITS }))} />
          </span>
          <Button icon={<RefreshCw className="size-3.5" />} onClick={() => void q.refetch()}>Refresh</Button>
        </div>
      </div>

      {d.run && <OpwAttention
        aside={d.capacity.units !== null && d.capacity.tables !== null && per !== null ? <b className="text-ink-900">{T.CAPACITY(d.capacity.tables, per, d.capacity.units)}</b> : undefined}
        items={[
          { key: 'unsolved', tone: 'crit', icon: <PackageX />, value: num(unsolved), count: unsolved, label: `${T.ROW.UNSOLVED} units`, hint: T.ROW_HELP.unsolved },
          { key: 'full', tone: 'warn', icon: <AlertTriangle />, value: num(overCap), count: overCap, label: 'POs pushed by full packing tables', hint: `${num(fullDays)} day(s) over capacity` },
          { key: 'notset', tone: 'warn', icon: <Settings2 />, value: num(d.capacity.notSet.length), count: d.capacity.notSet.length, label: 'Warehouses without packing tables', hint: d.capacity.notSet.join(', ') },
        ]} />}

      {!d.run ? (
        <OpwEmpty icon={<Gauge className="size-5" />} title={T.NOT_RUN_TITLE} sub={T.NOT_RUN_SUB} />
      ) : <OpwFade dep={`${wh}|${unit}|${q.isPlaceholderData ? 1 : 0}`}><Grid d={d} fmt={fmt} colName={colName} onPick={setPick} /></OpwFade>}

      {pick && <CellDrawer wh={wh} pick={pick} title={T.POS_TITLE(colName(pick.col), pick.group ?? null)} onClose={() => setPick(null)}
        onOpenPo={(uid) => { setPick(null); onOpenPo(uid) }} />}
    </div>
  )
}

// ---- the grid -------------------------------------------------------------------------------------------------------
function Grid({ d, fmt, colName, onPick }: { d: Cap; fmt: (v: number | undefined) => string; colName: (c: string) => string; onPick: (p: CellPick) => void }) {
  const th = 'border-b border-r border-line px-2.5 py-2.5 text-center text-[11.5px] font-semibold leading-tight text-ink-900'
  const td = 'tnum border-b border-r border-line px-2.5 py-2 text-center text-[12.5px]'
  const clickable = (c: string) => c !== OPW_CAP_COL.PUTAWAY
  const cell = (c: string, v: number | undefined, group?: string, cls = '') => (
    <td key={c} className={`${td} ${cls}`}>
      {v && clickable(c)
        ? <button type="button" onClick={() => onPick({ col: c, group })} className="tnum rounded px-1 font-medium text-primary underline-offset-2 hover:underline">{fmt(v)}</button>
        : fmt(v)}
    </td>
  )
  const rowTotal = (cells: Record<string, number>) => d.columns.reduce((a, c) => a + (cells[c] ?? 0), 0)
  const status: [keyof Cap['status'], string, string][] = [
    ['planned', T.ROW.PLANNED, 'opw-row-ok'], ['partial', T.ROW.PARTIAL, 'opw-row-warn'], ['unsolved', T.ROW.UNSOLVED, 'opw-row-crit'],
  ]
  const short = d.perDay.reduce((a, p) => a + p.capacityShortPos, 0)
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface">
        <table className="w-full border-separate border-spacing-0">
          <tbody>
            <tr className="bg-canvas">
              <td className={`${th} w-40 text-left`}>{T.ROW.GROUP}</td>
              {d.columns.map((c) => <td key={c} className={`${th} min-w-[84px]`} title={T.COL_HELP[c]}>{colName(c)}</td>)}
              <td className={th}>{T.ROW.GRAND}</td>
            </tr>
            <tr className="opw-hl font-semibold">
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
              <tr key={g.name} className="transition-colors hover:bg-canvas">
                <td className="border-b border-r border-line px-3 py-2 text-[12.5px]">{g.name}</td>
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
                const tone = pct > d.fullPct ? 'opw-row-crit text-crit' : pct >= d.warnPct ? 'opw-row-warn text-warn' : 'text-ok'
                return <td key={c} className={`${td} font-semibold ${tone}`} title={p.capacityShortPos ? T.CAP_SHORT(p.capacityShortPos) : undefined}>{Math.round(pct)}%</td>
              })}
              <td className={td} />
            </tr>
          </tbody>
        </table>
      </div>
      {short > 0 && <OpwNote tone="warn">{T.CAP_SHORT(short)}</OpwNote>}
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
      <div className="opw-stagger space-y-3">
        {q.error && <OpwNote tone="crit">{errorText(q.error)}</OpwNote>}
        {q.isPending ? <OpwLoading rows={4} /> : (
          <div className="opw-box">
            <table className="opw-table">
              <thead>
                <tr><th>#</th><th>PO</th><th>Channel</th><th>Warehouse</th><th>Tag</th>
                  <th>Recommended</th><th>Pack day</th><th>Last dispatch</th>
                  <th className="text-right">Units</th><th className="text-right">Unsolved</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(q.data?.pos ?? []).map((p, i) => (
                  <tr key={`${p.uid}-${i}`} className="cursor-pointer" onClick={() => onOpenPo(p.uid)}>
                    <td className="tnum text-ink-400">{i + 1}</td>
                    <td className="font-mono text-primary">{p.poNumber}</td>
                    <td>{p.channel ?? '—'}</td>
                    <td className="font-mono">{p.warehouse}</td>
                    <td><Badge tone={OPW_TAG[p.tag]?.tone ?? 'neutral'}>{OPW_TAG[p.tag]?.label ?? p.tag}</Badge></td>
                    <td>{p.recommended ? OPW_OPTION_LABEL[p.recommended] ?? p.recommended : '—'}{p.status ? <span className="ml-1.5 text-[11px] text-ink-400">{T.STATUS[p.status]}</span> : null}</td>
                    <td className="tnum">{fmtShort(p.packDay)}{p.capacityShort ? <span className="ml-1.5 text-[11px] text-warn">{T.CAPACITY_FULL}</span> : null}</td>
                    <td className="tnum">{fmtShort(p.lastDispatch)}</td>
                    <td className="text-right tnum">{num(p.units)}</td>
                    <td className={`text-right tnum ${p.short > 0 ? 'font-semibold text-crit' : 'text-ink-400'}`}>{p.short ? num(p.short) : '—'}</td>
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
