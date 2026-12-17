import { useMemo, useState } from 'react'
import { FileText } from 'lucide-react'
import { Badge, Button, Card, PillToggle, Td, Th } from '../../../../components/ui'
import { qcFlowUnits } from '../../../../api/intransit'
import { B2C_SUMMARY_COLS, DASH_TEXT, type DashMetric } from '../../../../constants/intransit'
import { PA_COLOR, PA_IT_COLOR, PA_KIND_COLOR, PA_UNALLOCATED, paStageColor } from '../../../../constants/planningAnalytics'
import { SR_CHECK_HEAT, SR_HOW, SR_SKU_METRICS, SR_STATE_COLOR, SR_TEXT, SR_TOP_LOCATIONS, SR_TOP_SKUS, type SrSkuMetric, type SrState } from '../../../../constants/stockReport'
import { aggBy, aggTotal, groupOf, skuBars, stackBy, stateTotals, type CheckCard, type SrAgg, type SrFilter } from '../../../../lib/stockReport'
import type { DashKind, DashRollup, DashSkuRow } from '../../../../lib/sheet35'
import type { Col } from '../../../analytics/format'
import { Panel, Table } from '../../../analytics/shared'
import type { OpenCsv } from '../../intransit/shared'
import { fmtMetric, n, rs, rsShort } from '../intransit/format'
import { accent, Dot, Note } from '../intransit/parts'
import type { Dashboard } from '../intransit/useDashboard'
import StackedBars from './StackedBars'

/*
 * The Stock report's sub-tabs (2026-12-17, plan planning-analytics-plan-v2 P2): Overview, SKUs, Locations (from the
 * filtered Sheet35(2) rows; counted figures only, other states in their own column / striped parts), Data checks
 * (counts from the build's sheetRows, opened in the table viewer), How it works (static).
 */

export interface TabProps {
  dash: Dashboard
  kind: DashKind
  metric: DashMetric
  roll: DashRollup | undefined
  /** The rows passing every filter. */
  rows: DashSkuRow[]
  /** The rows passing every filter but the row states (for the state tiles). */
  anyState: DashSkuRow[]
  filter: SrFilter
  partLabel: (p: string) => string
  stateLabel: (s: SrState) => string
  stockLabel: (s: string) => string
  onSku: (sku: string) => void
  setGroup: (g: string) => void
  setLocation: (l: string) => void
  toggleState: (s: SrState) => void
}

const measureWord = (m: DashMetric) => (m === 'units' ? 'units' : m.toUpperCase())
const hasOut = (f: SrFilter) => f.states.some((s) => s !== 'counted')

/** The figure columns of a table of aggregates: counted parts, total, GMV, COGS; B2B Unallocated; other states apart. */
function aggCols(first: Col<SrAgg>[], kind: DashKind, out: boolean): Col<SrAgg>[] {
  return [
    ...first,
    { label: SR_TEXT.COL_SOH, get: (r) => r.soh, kind: 'num', dot: PA_COLOR.soh },
    { label: SR_TEXT.COL_IT, get: (r) => r.intransit, kind: 'num', dot: PA_IT_COLOR },
    ...(kind === 'b2b' ? [{ label: SR_TEXT.COL_UNALLOC, get: (r: SrAgg) => r.unallocated, kind: 'num' as const, dot: PA_COLOR.unalloc }] : []),
    { label: SR_TEXT.COL_TOTAL, get: (r) => r.units, kind: 'num' },
    { label: SR_TEXT.COL_GMV, get: (r) => r.gmv, kind: 'money' },
    { label: SR_TEXT.COL_COGS, get: (r) => r.cogs, kind: 'money' },
    ...(out ? [{ label: SR_TEXT.COL_OUT, get: (r: SrAgg) => r.out, kind: 'num' as const, dot: PA_COLOR.out }] : []),
  ]
}
function aggTotals(list: SrAgg[], lead: (string | number | null)[], kind: DashKind, out: boolean): (string | number | null)[] {
  const t = aggTotal(list)
  return [...lead, t.soh, t.intransit, ...(kind === 'b2b' ? [t.unallocated] : []), t.units, t.gmv, t.cogs, ...(out ? [t.out] : [])]
}

// ---- Overview ------------------------------------------------------------------------------------------------------

function StateTiles({ kind, anyState, filter, stateLabel, toggleState }: Pick<TabProps, 'kind' | 'anyState' | 'filter' | 'stateLabel' | 'toggleState'>) {
  const t = stateTotals(anyState)
  const list: SrState[] = kind === 'b2c' ? ['counted', 'not-in-wh', 'not-considered', 'unsynced'] : ['counted', 'not-in-wh', 'not-considered']
  return (
    <Panel title={SR_TEXT.STATE_TILES} note={SR_TEXT.STATE_TILES_SUB}>
      <div className={`grid grid-cols-2 gap-2 ${list.length > 3 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        {list.map((s) => {
          const on = filter.states.includes(s)
          const counted = s === 'counted'
          const color = counted ? PA_KIND_COLOR[kind] : SR_STATE_COLOR[s]
          return (
            <button key={s} type="button" onClick={() => toggleState(s)} aria-pressed={on} style={accent(color)}
              className={`rounded-[var(--radius)] border px-3 py-2 text-left transition-colors ${counted ? 'border-solid pa-kpi' : 'border-dashed'} ${on ? 'pa-tint' : 'border-line hover:bg-alt'}`}>
              <div className={`flex items-center gap-1.5 text-[11px] ${on ? 'pa-ink font-medium' : 'text-ink-400'}`}><Dot color={color} out={color === PA_COLOR.out} />{stateLabel(s)}{!counted && ` · ${SR_TEXT.NOT_COUNTED}`}</div>
              <div className="tnum text-[16px] font-semibold text-ink-900">{n(t[s].units)}</div>
              <div className="tnum text-[10.5px] text-ink-400">{rsShort(t[s].gmv)} · {n(t[s].lines)} lines</div>
            </button>
          )
        })}
      </div>
    </Panel>
  )
}

const DotLabel = ({ color, children }: { color: string; children: string }) => <span className="inline-flex items-center gap-1.5"><Dot color={color} />{children}</span>
/** A Final Status with its stage dot when it is one of the page's stages (PO Created, GRN Done... have none). */
const StageName = ({ name }: { name: string }) => (paStageColor(name) === PA_COLOR.out ? <>{name}</> : <DotLabel color={paStageColor(name)}>{name}</DotLabel>)

function OwnSummary({ dash, kind, roll }: Pick<TabProps, 'dash' | 'kind' | 'roll'>) {
  const day = dash.day.data!
  const here = new Map((roll?.groups ?? []).map((g) => [g.group, g.units]))
  const Here = ({ group, units }: { group: string; units: number }) => {
    if (!roll) return <><Td right mono className="text-ink-400">—</Td><Td right mono className="text-ink-400">—</Td></>
    const v = here.get(group) ?? 0
    const d = v - units
    return <><Td right mono>{n(v)}</Td><Td right mono className={Math.abs(d) >= 1 ? 'text-warn' : 'text-ink-400'}>{Math.abs(d) >= 1 ? n(d) : '0'}</Td></>
  }
  if (kind === 'b2c') {
    const b = day.b2c
    const summary = b.summary ?? []
    return (
      <Panel title={SR_TEXT.OWN_SUMMARY} note={SR_TEXT.OWN_SUMMARY_B2C}>
        <div className="space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr><Th>{DASH_TEXT.WH_TABLE}</Th><Th right>Units</Th><Th right>GMV</Th><Th right>COGS</Th><Th right>{SR_TEXT.FROM_SHEET}</Th><Th right>{SR_TEXT.DIFF}</Th></tr></thead>
              <tbody>
                {(b.whSummary ?? []).map((r) => (
                  <tr key={r.wh} className="border-t border-line"><Td>{r.wh}</Td><Td right mono>{n(r.units)}</Td><Td right mono>{rs(r.gmv)}</Td><Td right mono>{rs(r.cogs)}</Td><Here group={r.wh} units={r.units} /></tr>
                ))}
              </tbody>
            </table>
          </div>
          {b.whSummaryUnsynced && b.whSummaryUnsynced.length > 0 && (
            <div className="overflow-x-auto">
              <div className="mb-1 flex items-center gap-1.5 text-[11.5px] text-ink-400"><Dot color={PA_COLOR.unsynced} />{SR_TEXT.OWN_UNSYNCED}</div>
              <table className="w-full">
                <thead><tr><Th>{DASH_TEXT.WH_TABLE}</Th><Th right>Units</Th><Th right>GMV</Th><Th right>COGS</Th></tr></thead>
                <tbody>{b.whSummaryUnsynced.map((r) => <tr key={r.wh} className="border-t border-line text-ink-600"><Td>{r.wh}</Td><Td right mono>{n(r.units)}</Td><Td right mono>{rs(r.gmv)}</Td><Td right mono>{rs(r.cogs)}</Td></tr>)}</tbody>
              </table>
            </div>
          )}
          {summary.length > 0 && (
            <div className="overflow-x-auto">
              <div className="mb-1 text-[11.5px] text-ink-400">{SR_TEXT.OWN_STAGES}</div>
              <table className="w-full">
                <thead><tr><Th>{B2C_SUMMARY_COLS.STATUS}</Th><Th right>{B2C_SUMMARY_COLS.SHIPMENTS}</Th><Th right>{B2C_SUMMARY_COLS.UNITS}</Th></tr></thead>
                <tbody>
                  {summary.map((r, i) => (
                    <tr key={`${String(r[B2C_SUMMARY_COLS.STATUS])}${i}`} className="border-t border-line">
                      <Td><StageName name={String(r[B2C_SUMMARY_COLS.STATUS] ?? '')} /></Td><Td right mono>{n(Number(r[B2C_SUMMARY_COLS.SHIPMENTS]) || 0)}</Td><Td right mono>{n(Number(r[B2C_SUMMARY_COLS.UNITS]) || 0)}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Panel>
    )
  }
  const ch = day.b2b.channels ?? []
  return (
    <Panel title={SR_TEXT.OWN_SUMMARY} note={SR_TEXT.OWN_SUMMARY_B2B}>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr><Th>Channel</Th><Th right><DotLabel color={PA_COLOR.soh}>{SR_TEXT.COL_SOH}</DotLabel></Th><Th right><DotLabel color={PA_IT_COLOR}>{SR_TEXT.COL_IT}</DotLabel></Th><Th right><DotLabel color={PA_COLOR.unalloc}>{SR_TEXT.COL_UNALLOC}</DotLabel></Th><Th right>Units</Th><Th right>GMV</Th><Th right>COGS</Th><Th right>No price</Th><Th right>{SR_TEXT.FROM_SHEET}</Th><Th right>{SR_TEXT.DIFF}</Th></tr>
          </thead>
          <tbody>
            {ch.map((r) => (
              <tr key={r.channel} className="border-t border-line">
                <Td>{r.channel}</Td><Td right mono>{n(r.sohUnits)}</Td><Td right mono>{n(r.intransitUnits)}</Td><Td right mono>{n(qcFlowUnits(r)[PA_UNALLOCATED])}</Td>
                <Td right mono>{n(r.units)}</Td><Td right mono>{rs(r.gmv)}</Td><Td right mono>{rs(r.cogs)}</Td><Td right mono>{n(r.unpricedUnits)}</Td>
                <Here group={r.channel} units={r.units} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

export function OverviewTab(p: TabProps) {
  const { kind, metric, rows, filter, partLabel, setGroup } = p
  const out = hasOut(filter)
  const groupWord = kind === 'b2c' ? SR_TEXT.GROUP_B2C : SR_TEXT.GROUP_B2B
  const stacks = useMemo(() => stackBy(rows, (r) => groupOf(r, kind), (r) => r[metric]), [rows, kind, metric])
  const groups = useMemo(() => aggBy(rows, kind, (r) => groupOf(r, kind)), [rows, kind])
  const cols = useMemo(() => aggCols([{ label: groupWord, get: (r) => r.key }, { label: SR_TEXT.COL_SKUS, get: (r) => r.skus, kind: 'num' }], kind, out), [groupWord, kind, out])
  return (
    <div className="space-y-4">
      <StateTiles {...p} />
      <Panel title={SR_TEXT.BARS_GROUP(groupWord)} note={`${measureWord(metric)} · ${SR_TEXT.BARS_NOTE}`}>
        <StackedBars rows={stacks} partLabel={partLabel} format={(v) => fmtMetric(metric, v, true)} onPick={setGroup} empty={SR_TEXT.NOTHING} />
      </Panel>
      <Panel title={SR_TEXT.GROUP_TABLE(groupWord)} note={SR_TEXT.GROUP_TABLE_NOTE}>
        <Table key={`${kind}${out}`} cols={cols} rows={groups} rowKey={(r) => r.key} onRowClick={(r) => setGroup(r.key)} searchOf={(r) => r.key}
          totals={aggTotals(groups, [SR_TEXT.TOTAL, null], kind, out)} fileName={`Stock report ${kind.toUpperCase()} by ${groupWord}`} empty={SR_TEXT.NOTHING} />
      </Panel>
      <OwnSummary {...p} />
    </div>
  )
}

// ---- SKUs / Locations ----------------------------------------------------------------------------------------------

export function SkusTab({ kind, rows, filter, partLabel, onSku }: TabProps) {
  const [m, setM] = useState<SrSkuMetric>('total')
  const out = hasOut(filter)
  const metrics = kind === 'b2c' ? SR_SKU_METRICS.filter((x) => x.key !== 'unallocated') : SR_SKU_METRICS
  const bars = useMemo(() => skuBars(rows, m, SR_TOP_SKUS), [rows, m])
  const skus = useMemo(() => aggBy(rows, kind, (r) => r.sku), [rows, kind])
  const names = useMemo(() => new Map(skus.map((s) => [s.key, s.name])), [skus])
  const cols = useMemo(() => aggCols([
    { label: SR_TEXT.COL_SKU, get: (r) => r.key, kind: 'mono' },
    { label: SR_TEXT.COL_NAME, get: (r) => r.name },
    { label: SR_TEXT.COL_BRAND, get: (r) => r.brand },
    { label: SR_TEXT.COL_LOCATIONS, get: (r) => r.places, kind: 'num' },
  ], kind, out).concat([{ label: SR_TEXT.COL_MASTER, get: (r) => (r.notInMaster ? SR_TEXT.NO_MASTER : ''), render: (r) => (r.notInMaster ? <Badge tone="warn">{SR_TEXT.NO_MASTER}</Badge> : null) }]), [kind, out])
  return (
    <div className="space-y-4">
      <Panel title={SR_TEXT.TOP_SKUS(SR_TOP_SKUS)} note={SR_TEXT.TOP_SKUS_NOTE} right={<PillToggle value={m} onChange={setM} options={metrics} />}>
        <StackedBars rows={bars} labelOf={(k) => ({ label: k, sub: names.get(k) })} partLabel={partLabel}
          format={(v) => (m === 'gmv' ? rsShort(v) : n(v))} onPick={onSku} empty={SR_TEXT.NOTHING} />
      </Panel>
      <Card className="p-4">
        <div className="mb-3 text-[13px] font-semibold text-ink-900">{SR_TEXT.ALL_SKUS}</div>
        <Table key={`${kind}${out}`} cols={cols} rows={skus} rowKey={(r) => r.key} onRowClick={(r) => onSku(r.key)} searchOf={(r) => `${r.key} ${r.name} ${r.brand}`}
          totals={aggTotals(skus, [SR_TEXT.TOTAL, null, null, null], kind, out).concat([null])} fileName={`Stock report ${kind.toUpperCase()} SKUs`} empty={SR_TEXT.NOTHING} />
      </Card>
    </div>
  )
}

export function LocationsTab({ kind, metric, rows, filter, partLabel, setLocation }: TabProps) {
  const out = hasOut(filter)
  const bars = useMemo(() => stackBy(rows, (r) => r.location, (r) => r[metric], SR_TOP_LOCATIONS), [rows, metric])
  const locs = useMemo(() => aggBy(rows, kind, (r) => r.location), [rows, kind])
  const cols = useMemo(() => aggCols([
    { label: SR_TEXT.COL_LOCATION, get: (r) => r.key },
    { label: SR_TEXT.COL_GROUPS, get: (r) => r.groups.join(', ') },
    { label: SR_TEXT.COL_SKUS, get: (r) => r.skus, kind: 'num' },
  ], kind, out), [kind, out])
  return (
    <div className="space-y-4">
      <Panel title={SR_TEXT.TOP_LOCATIONS(SR_TOP_LOCATIONS)} note={`${measureWord(metric)} · ${SR_TEXT.TOP_LOCATIONS_NOTE}`}>
        <StackedBars rows={bars} partLabel={partLabel} format={(v) => fmtMetric(metric, v, true)} onPick={setLocation} empty={SR_TEXT.NOTHING} />
      </Panel>
      <Card className="p-4">
        <div className="mb-3 text-[13px] font-semibold text-ink-900">{SR_TEXT.ALL_LOCATIONS}</div>
        <Table key={`${kind}${out}`} cols={cols} rows={locs} rowKey={(r) => r.key} onRowClick={(r) => setLocation(r.key)} searchOf={(r) => `${r.key} ${r.groups.join(' ')}`}
          totals={aggTotals(locs, [SR_TEXT.TOTAL, null, null], kind, out)} fileName={`Stock report ${kind.toUpperCase()} locations`} empty={SR_TEXT.NOTHING} />
      </Card>
    </div>
  )
}

// ---- Data checks / How it works ------------------------------------------------------------------------------------

/** More rows = a warmer card (SR_CHECK_HEAT). */
const heatOf = (rows: number) => (SR_CHECK_HEAT.find((h) => rows >= h.min) ?? SR_CHECK_HEAT[SR_CHECK_HEAT.length - 1]).color

export function ChecksTab({ kind, runId, cards, openCsv }: { kind: DashKind; runId: string; cards: CheckCard[]; openCsv: OpenCsv }) {
  return (
    <div className="space-y-3">
      <div className="text-[12px] text-ink-600">{SR_TEXT.CHECKS_SUB}</div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((c) => (
          <div key={c.sheet} style={accent(c.rows === null ? PA_COLOR.out : heatOf(c.rows))}
            className="pa-card-accent pa-head-tint flex flex-col gap-2 rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="text-[13px] font-semibold text-ink-900">{c.sheet}</div>
              {c.rows === null ? <Badge tone="neutral">{SR_TEXT.CHECK_UNKNOWN}</Badge>
                : <Badge tone={c.rows > 0 ? 'warn' : 'ok'}>{c.rows > 0 ? SR_TEXT.CHECK_ROWS(n(c.rows)) : SR_TEXT.CHECK_NONE}</Badge>}
            </div>
            <div className="flex-1 text-[12px] text-ink-600">{c.what}</div>
            {c.canOpen && (
              <div><Button variant="ghost" icon={<FileText className="size-3.5" />}
                onClick={() => openCsv({ kind: 'sheet', runId, name: c.sheet }, `${kind.toUpperCase()} report #${runId}`)}>{SR_TEXT.OPEN}</Button></div>
            )}
            {!c.canOpen && kind === 'b2b' && (c.rows ?? 0) > 0 && <div className="text-[11.5px] text-ink-400">{SR_TEXT.CHECK_NOT_SAVED}</div>}
          </div>
        ))}
      </div>
    </div>
  )
}

const LEVEL_TONE = { High: 'crit', Medium: 'warn', Low: 'info' } as const

export function HowTab() {
  return (
    <div className="space-y-4">
      <Note tone="info">{SR_HOW.ONE_LINE}</Note>
      <Panel title={SR_TEXT.HOW_THIS_TAB}>
        <ul className="list-disc space-y-1.5 pl-5 text-[12.5px] text-ink-600">{SR_HOW.THIS_TAB.map((t) => <li key={t}>{t}</li>)}</ul>
      </Panel>
      <ol className="space-y-3">
        {SR_HOW.STEPS.map((s, i) => (
          <li key={s.title}>
            <Card className="p-4">
              <div className="mb-2 flex items-baseline gap-2.5">
                <span className="inline-grid size-6 shrink-0 place-items-center rounded-full border border-primary font-mono text-[11px] text-primary">{i + 1}</span>
                <span className="text-[13.5px] font-semibold text-ink-900">{s.title}</span>
              </div>
              <ul className="list-disc space-y-1 pl-5 text-[12.5px] text-ink-600">{s.items.map((t) => <li key={t}>{t}</li>)}</ul>
            </Card>
          </li>
        ))}
      </ol>
      <Panel title={SR_HOW.IMPROVE_TITLE} note={SR_HOW.IMPROVE_SUB}>
        <div className="space-y-2">
          {SR_HOW.IMPROVE.map((x) => (
            <div key={x.title} className="grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1 rounded-[var(--radius)] border border-line p-3">
              <Badge tone={LEVEL_TONE[x.level]}>{x.level}</Badge>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-ink-900">{x.title}</div>
                <div className="text-[12.5px] text-ink-600">{x.text}</div>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  )
}
