import type { ReactNode } from 'react'
import { Card } from '../../../../components/ui'
import { qcFlowUnits, type QcChannelRow } from '../../../../api/intransit'
import { DASH_TEXT, type DashMetric, type DashScope } from '../../../../constants/intransit'
import {
  PA_COLOR, PA_COMPARES, PA_IT_COLOR, PA_KIND_COLOR, PA_STAGES, PA_TEXT, PA_TILE_COLOR, PA_UNALLOCATED, paStageColor, type PaCompare, type PaTableView,
} from '../../../../constants/planningAnalytics'
import { channelIntransit, notCountedTiles, pointInTransit, rollSplit, type Tile, type Totals } from '../../../../lib/planningAnalytics'
import type { DashKind, DashRollup } from '../../../../lib/sheet35'
import { change, pctText } from '../../../analytics/format'
import { Loading, Panel } from '../../../analytics/shared'
import { shortDay, type OpenCsv } from '../../intransit/shared'
import BreakdownTable from './BreakdownTable'
import Checks from './Checks'
import { n, pct, rs, rsShort, total } from './format'
import { accent, ColorToggle, Dot, Note } from './parts'
import { BrandRing, ShareRing, StageRing, StockRing } from './Rings'
import TrendPanel from './TrendPanel'
import type { Dashboard, PaModel } from './useDashboard'

/*
 * Planning Analytics > Overview (2026-12-16, Operations Analytics' look; first the In-transit Dashboard's Overview):
 *   KPI rows   B2C and B2B apart (never summed): Total / GMV / COGS (B2B also stock on hand and total in-transit) = the
 *              mail, vs the compared build
 *   Left out   unsynced, no WH row / not a QC channel, Consider? = No, no price: own tiles, never added
 *   below, for one report (B2C or B2B when both are shown): by day, share of the mail rows, where the stock is, PO stage
 *   (B2C) or flow by channel (B2B), brands, the main table, checks.
 */

export type Open =
  | { what: 'group'; kind: DashKind; dim: Exclude<PaTableView, 'sku'>; key: string }
  | { what: 'stock'; kind: DashKind; stock: string }
  | { what: 'sku'; sku: string }

/** A KPI in its metric's colour (edge, wash, dot, change): a total going up is neither good nor bad, so no red / green. */
function Kpi({ label, value, delta, hint, color }: { label: string; value: string; delta?: string; hint: string; color: string }) {
  return (
    <div className="pa-kpi min-w-0 rounded-[var(--radius-card)] border border-line p-4" style={accent(color)}>
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-600"><Dot color={color} />{label}</div>
      <div className="tnum mt-2 text-2xl font-semibold text-ink-900">{value}</div>
      <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
        {delta ? <span className="pa-ink tnum font-semibold">{delta}</span> : <span />}
        <span className="text-right text-ink-400">{hint}</span>
      </div>
    </div>
  )
}

function Kpis({ kind, items }: { kind: DashKind; items: { label: string; now: number; before: number | null; fmt: (v: number) => string; hint: string; color?: string }[] }) {
  return (
    <div>
      <div className="mb-1.5"><span className="pa-chip" style={accent(PA_KIND_COLOR[kind])}>{kind === 'b2c' ? PA_TEXT.B2C : PA_TEXT.B2B}</span></div>
      <div className={`grid grid-cols-2 gap-3 [&>*]:min-w-0 ${items.length > 4 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
        {items.map((k) => {
          const c = k.before === null ? null : change(k.now, k.before)
          return <Kpi key={k.label} label={k.label} value={k.fmt(k.now)} delta={k.before === null ? undefined : pctText(c)} hint={k.hint} color={k.color ?? PA_KIND_COLOR[kind]} />
        })}
      </div>
    </div>
  )
}

function Tiles({ title, tiles }: { title: string; tiles: Tile[] }) {
  return (
    <div>
      <div className="mb-1.5 text-[11px] font-medium text-ink-400">{title}</div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {tiles.map((t) => {
          const words = PA_TEXT.TILES[t.key]
          const color = PA_TILE_COLOR[t.key] ?? PA_COLOR.out
          return (
            <div key={t.key} className="pa-tint rounded-[var(--radius)] border border-dashed px-3 py-2" style={accent(color)}>
              <div className="pa-ink flex items-center gap-1.5 text-[11px] font-medium"><Dot color={color} out={color === PA_COLOR.out} />{words.label}</div>
              <div className="tnum text-[15px] font-semibold text-ink-900">{t.units === null ? '—' : n(t.units)}</div>
              <div className="text-[10.5px] text-ink-400">{t.units === null ? PA_TEXT.NEEDS_SHEET : t.gmv ? `${rsShort(t.gmv)} · ${words.hint}` : words.hint}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const hasFlow = (r: QcChannelRow) => !!r.statusUnits && Object.keys(r.statusUnits).length > 0

/** A channel's (or the total's) units by stage; In transit = this page's (PA_STAGES), the mail's Total in-transit below it. */
function FlowCard({ title, rows, strong = false }: { title: string; rows: QcChannelRow[]; strong?: boolean }) {
  const flow = rows.length > 0 && rows.every(hasFlow)
  const f = PA_STAGES.map((s) => [s, total(rows, (r) => qcFlowUnits(r)[s])] as const)
  return (
    <div className={`rounded-[var(--radius)] border px-3 py-2.5 ${strong ? 'pa-tint' : 'border-line'}`} style={strong ? accent(PA_COLOR.b2b) : undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={`text-[13px] font-semibold ${strong ? 'pa-ink' : 'text-ink-900'}`}>{title}</span>
        <span className="tnum text-[13px] font-semibold">{n(total(rows, (r) => r.units))}</span>
      </div>
      <div className="mt-1.5 space-y-0.5 text-[12px]">
        {flow && f.map(([s, v]) => <div key={s} className="flex justify-between text-ink-600"><span className="inline-flex items-center gap-1.5"><Dot color={paStageColor(s)} />{s}</span><span className="tnum">{n(v)}</span></div>)}
        <div className="flex justify-between font-semibold"><span className="pa-ink inline-flex items-center gap-1.5" style={accent(PA_IT_COLOR)}><Dot color={PA_IT_COLOR} />{PA_TEXT.IN_TRANSIT}</span><span className="tnum">{n(total(rows, (r) => r.intransitUnits))}</span></div>
        <div className="flex justify-between text-ink-400"><span>{PA_TEXT.MAIL_TOTAL_IT}</span><span className="tnum">{n(total(rows, channelIntransit))}</span></div>
        {flow && <div className="flex justify-between text-ink-600"><span className="inline-flex items-center gap-1.5"><Dot color={PA_COLOR.unalloc} />{PA_UNALLOCATED}</span><span className="tnum">{n(total(rows, (r) => qcFlowUnits(r)[PA_UNALLOCATED]))}</span></div>}
        <div className="flex justify-between text-ink-600"><span className="inline-flex items-center gap-1.5"><Dot color={PA_COLOR.soh} />{DASH_TEXT.SOH}</span><span className="tnum">{n(total(rows, (r) => r.sohUnits))}</span></div>
        <div className="flex justify-between text-ink-400"><span>{DASH_TEXT.GMV}</span><span className="tnum">{rsShort(total(rows, (r) => r.gmv))}</span></div>
      </div>
    </div>
  )
}

/** What a panel shows while its Sheet35(2) is read / when there is none. */
export function waitFor(dash: Dashboard, kind: DashKind): ReactNode {
  const q = kind === 'b2c' ? dash.b2cRoll : dash.b2bRoll
  const available = kind === 'b2c' ? !!dash.b2cSheet || dash.snap.isPending : !!dash.b2bSheet
  if (!available) return <Note>{kind === 'b2c' ? DASH_TEXT.NO_SHEET : DASH_TEXT.B2B_TOTALS_ONLY}</Note>
  if (q.isError) return <Note tone="warn">{PA_TEXT.NEEDS_ROLL}</Note>
  return <Loading />
}

export default function Overview({ dash, model, scope, focus, onFocus, metric, compare, date, span, onSpan, onPickDay, onOpen, openCsv }: {
  dash: Dashboard; model: PaModel; scope: DashScope; focus: DashKind; onFocus: (k: DashKind) => void; metric: DashMetric; compare: PaCompare
  date: string; span: number; onSpan: (n: number) => void; onPickDay: (d: string) => void; onOpen: (o: Open) => void; openCsv: OpenCsv
}) {
  const day = dash.day.data
  if (!day) return null
  const label = PA_COMPARES.find((c) => c.key === compare)?.label ?? ''
  const vs = (cmp: { day: string } | null) => (cmp ? PA_TEXT.VS(shortDay(cmp.day), label) : PA_TEXT.NO_COMPARE)
  const showB2c = scope !== 'b2b' && !!model.b2c
  const showB2b = scope !== 'b2c' && !!model.b2b
  const k: DashKind = scope === 'both' ? focus : scope
  const b2cRoll = dash.b2cRoll.data
  const b2bRoll = dash.b2bRoll.data
  const roll: DashRollup | undefined = k === 'b2c' ? b2cRoll : b2bRoll
  const c2 = b2cRoll ? rollSplit(b2cRoll, 'units') : null
  const c2Hint = c2 ? `${pct(c2.intransit, c2.soh + c2.intransit)} in transit · ${PA_TEXT.B2C_SPLIT_HINT}` : PA_TEXT.B2C_SPLIT_WAIT
  const dash_ = (v: number) => (c2 ? n(v) : '—')
  const headline: Totals | null = k === 'b2c' ? model.b2c : model.b2b
  const point = k === 'b2c' ? model.cmpB2c?.point ?? null : model.cmpB2b?.point ?? null
  const shown = k === 'b2c' ? day.b2c.shown : day.b2b.shown
  const money = (v: number) => rsShort(v)

  return (
    <div className="pf-fade-in space-y-4">
      {showB2c && model.b2c && (
        <Kpis kind="b2c" items={[
          { label: PA_TEXT.TOTAL, now: model.b2c.units, before: model.cmpB2c?.point.units ?? null, fmt: n, hint: vs(model.cmpB2c) },
          { label: PA_TEXT.GMV, now: model.b2c.gmv, before: model.cmpB2c?.point.gmv ?? null, fmt: money, hint: vs(model.cmpB2c) },
          { label: PA_TEXT.COGS, now: model.b2c.cogs, before: model.cmpB2c?.point.cogs ?? null, fmt: money, hint: vs(model.cmpB2c) },
          { label: PA_TEXT.SOH, now: c2?.soh ?? 0, before: null, fmt: dash_, hint: c2Hint, color: PA_COLOR.soh },
          { label: PA_TEXT.IN_TRANSIT, now: c2?.intransit ?? 0, before: null, fmt: dash_, hint: c2Hint, color: PA_IT_COLOR },
        ]} />
      )}
      {showB2b && model.b2b && (
        <Kpis kind="b2b" items={[
          { label: PA_TEXT.TOTAL, now: model.b2b.units, before: model.cmpB2b?.point.units ?? null, fmt: n, hint: vs(model.cmpB2b) },
          { label: PA_TEXT.GMV, now: model.b2b.gmv, before: model.cmpB2b?.point.gmv ?? null, fmt: money, hint: vs(model.cmpB2b) },
          { label: PA_TEXT.COGS, now: model.b2b.cogs, before: model.cmpB2b?.point.cogs ?? null, fmt: money, hint: vs(model.cmpB2b) },
          { label: PA_TEXT.SOH, now: model.b2b.soh, before: model.cmpB2b?.point.soh ?? null, fmt: n, hint: vs(model.cmpB2b), color: PA_COLOR.soh },
          { label: PA_TEXT.IN_TRANSIT, now: model.b2b.intransit, before: model.cmpB2b ? pointInTransit(model.cmpB2b.point) : null, fmt: n, hint: PA_TEXT.B2B_IT_HINT(n(model.b2b.totalIntransit), vs(model.cmpB2b)), color: PA_IT_COLOR },
        ]} />
      )}
      {(showB2c || showB2b) && <div className="text-[11.5px] text-ink-400">{PA_TEXT.IT_MEANS}</div>}

      {(showB2c || showB2b) && (
        <Card className="space-y-3 p-4">
          <div>
            <div className="text-[13px] font-semibold text-ink-900">{PA_TEXT.LEFT_OUT}</div>
            <div className="text-[11.5px] text-ink-400">{PA_TEXT.LEFT_OUT_SUB}</div>
          </div>
          {showB2c && <Tiles title={PA_TEXT.B2C} tiles={notCountedTiles('b2c', day.b2c, b2cRoll)} />}
          {showB2b && <Tiles title={PA_TEXT.B2B} tiles={notCountedTiles('b2b', day.b2b, b2bRoll)} />}
        </Card>
      )}

      {scope === 'both' && (
        <div className="flex items-center gap-2 pt-1">
          <span className="text-[12px] text-ink-400">{PA_TEXT.FOCUS}</span>
          <ColorToggle value={focus} onChange={onFocus} options={[{ key: 'b2c' as const, label: PA_TEXT.B2C, color: PA_KIND_COLOR.b2c }, { key: 'b2b' as const, label: PA_TEXT.B2B, color: PA_KIND_COLOR.b2b }]} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <TrendPanel kind={k} trend={dash.trend.data} error={dash.trend.error} pending={dash.trend.isPending} metric={metric} span={span} onSpan={onSpan} date={date} onPick={onPickDay} />
        {shown ? <ShareRing kind={k} b2c={day.b2c} b2b={day.b2b} metric={metric} onPick={(key) => onOpen({ what: 'group', kind: k, dim: 'group', key })} />
          : <Panel title={k === 'b2c' ? PA_TEXT.SHARE_B2C : PA_TEXT.SHARE_B2B}><Note>{DASH_TEXT.NONE(k === 'b2c' ? 'B2C' : 'B2B')}</Note></Panel>}
      </div>

      {shown && (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <StockRing roll={roll} metric={metric} wait={waitFor(dash, k)} onPick={(s) => onOpen({ what: 'stock', kind: k, stock: s })} />
            <StageRing kind={k} summary={day.b2c.summary} channels={day.b2b.channels} />
            {(!roll || roll.hasBrand) && <BrandRing roll={roll} metric={metric} wait={roll ? undefined : waitFor(dash, k)} onPick={(b) => onOpen({ what: 'group', kind: k, dim: 'brand', key: b })} />}
          </div>
          {k === 'b2b' && (
            <Panel title={PA_TEXT.B2B_FLOW} note={(day.b2b.channels ?? []).some(hasFlow) ? PA_TEXT.STAGES_B2B_NOTE : DASH_TEXT.B2B_NO_FLOW}>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
                {(day.b2b.channels ?? []).map((r) => <FlowCard key={r.channel} title={r.channel} rows={[r]} />)}
                <FlowCard title="Total" rows={day.b2b.channels ?? []} strong />
              </div>
              {model.b2b && model.b2b.manualCheckPos > 0 && <div className="mt-2 text-[11.5px] text-ink-400">{PA_TEXT.MANUAL_POS(n(model.b2b.manualCheckPos))}</div>}
            </Panel>
          )}
          {headline && (
            <Card className="p-4">
              <BreakdownTable kind={k} b2c={day.b2c} b2b={day.b2b} roll={roll} metric={metric} point={point} totals={headline} day={shown.day}
                onOpen={(dim, key) => onOpen({ what: 'group', kind: k, dim, key })} onSku={(sku) => onOpen({ what: 'sku', sku })} />
              <div className="mt-2 text-[11px] text-ink-400">{k === 'b2c' ? DASH_TEXT.HEADLINE : PA_TEXT.B2B_HEADLINE}</div>
            </Card>
          )}
        </>
      )}

      <div>
        <div className="mb-2">
          <div className="text-[13px] font-semibold text-ink-900">{PA_TEXT.CHECKS}</div>
          <div className="text-[11.5px] text-ink-400">{PA_TEXT.CHECKS_NOTE}</div>
        </div>
        <Checks scope={k} dash={dash} openCsv={openCsv} />
      </div>
    </div>
  )
}
