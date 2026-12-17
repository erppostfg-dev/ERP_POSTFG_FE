import { createContext, useContext, type ComponentProps, type ReactNode } from 'react'
import { HeartPulse, PackageX, Scale, TrendingUp, Workflow, type LucideIcon } from 'lucide-react'
import { Card, Td, Th } from '../../../../components/ui'
import type { DashTrendDay } from '../../../../api/intransit'
import { DASH_ISSUE_SHEETS, DASH_QC_CHANNELS, type DashMetric, type DashScope } from '../../../../constants/intransit'
import {
  PA_COLOR, PA_COMMITTED, PA_COMPARES, PA_DISPATCHED, PA_INSIGHT_TOP, PA_IT_COLOR, PA_KIND_COLOR, PA_ODD_MIN_LINES, PA_ODD_TIMES, PA_SECTION_COLOR, PA_SHARE_TOP,
  PA_SPARK_DAYS, PA_TEXT, PA_TILE_COLOR, PA_TOP_SKU_SHARE, PA_TOP_SKUS, paCat, paStageColor, type PaCompare,
} from '../../../../constants/planningAnalytics'
import {
  b2cStages, bySku, channelBalance, concentration, cubeBy, freshnessByChannel, issueGrowth, issueShrank, missingBuilds, movers, notCountedTiles, oddLines,
  perUnit, rowsWhere, seriesMoves, sparkUpTo, splitOf, topSlices, type Move, type SeriesMove, type Totals,
} from '../../../../lib/planningAnalytics'
import type { DashKind, DashRollup, DashSkuRow } from '../../../../lib/sheet35'
import { B, InsightCard, RankBars, Section } from '../../../analytics/Insights'
import { dayLabel, shortDay } from '../../intransit/shared'
import { fmtMetric, n, rsShort } from './format'
import { accent, Note } from './parts'
import type { Dashboard, PaModel } from './useDashboard'

/*
 * Planning Analytics > Insights (2026-12-16, Operations Analytics' cards: a label, one plain sentence, the picture
 * behind it, a "what to do" hint). Everything from the same data as the Overview (no extra calls); B2C and B2B are never
 * summed together (one line or block per report). Totals are shown in a neutral colour; red / green only where the
 * direction is clearly good or bad (unsynced, issue sheets, what is left out, stuck stages).
 *   How the stock moved   totals vs the compared build, the rows that moved most, unsynced, GMV per unit, sharp moves in
 *                         the chart span, days with no build
 *   On hand vs in transit by channel / WH row, stuck stages ("in transit" = PA_STAGES, the same for both reports)
 *   What is left out      not in the totals, SKUs with no price / not in the master / unknown brand, concentration, odd
 *                         lines, brand and entity share
 *   Data health           issue sheets grew / shrank, inputs not of the day and failed fetches, B2B data age by channel
 *   B2B flow              committed vs dispatched, vs the compared build
 */

const KIND_LABEL: Record<DashKind, string> = { b2c: 'B2C', b2b: 'B2B' }
const word = (m: DashMetric) => (m === 'units' ? 'units' : m === 'gmv' ? 'GMV' : 'COGS')
const signed = (m: DashMetric, v: number) => `${v >= 0 ? '+' : '−'}${fmtMetric(m, Math.abs(v), true)}`
const pctWord = (p: number | null) => (p === null ? '' : ` (${p >= 0 ? '+' : ''}${Math.round(p)}%)`)
const share = (x: number) => `${Math.round(x * 100)}%`
/** Red when the change is bad, green when good (`goodWhenUp` says which way is good). */
const Tone = ({ v, goodWhenUp, children }: { v: number; goodWhenUp: boolean; children: ReactNode }) =>
  <span className={v === 0 ? '' : (v > 0) === goodWhenUp ? 'text-ok' : 'text-crit'}>{children}</span>

/** A small line of the values in the series' own colour (a total going up is neither good nor bad). */
function Line({ values, color = PA_COLOR.both }: { values: number[]; color?: string }) {
  const max = Math.max(1, ...values)
  const min = Math.min(0, ...values)
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 60},${18 - ((v - min) / (max - min || 1)) * 16}`).join(' ')
  return (
    <svg viewBox="0 0 60 20" className="h-5 w-16 shrink-0" aria-hidden>
      <polyline points={pts} fill="none" style={{ stroke: color }} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function moveRows(list: Move[], m: DashMetric, color: string) {
  return list.map((x) => ({ key: x.key, label: x.key, value: x.change, text: `${signed(m, x.change)}${pctWord(x.pct)}`, color }))
}

/** "rose 104% (2,100 → 4,300) in 30 days; rose on 2 of the last 3 builds" */
function moveText(m: SeriesMove, span: number) {
  const how = m.first === 0 ? `came in from 0 to ${n(m.last)}` : m.last >= 2 * m.first && m.first > 0
    ? `${m.last >= 3 * m.first ? `grew ${(m.last / m.first).toFixed(1)}x` : 'doubled'} (${n(m.first)} → ${n(m.last)})`
    : `${m.change > 0 ? 'rose' : 'fell'} ${Math.abs(Math.round(m.pct ?? 0))}% (${n(m.first)} → ${n(m.last)})`
  const streak = m.change > 0 ? `rose on ${m.ups} of the last ${m.steps} builds` : `fell on ${m.downs} of the last ${m.steps} builds`
  return { how: `${how} in ${span} days`, streak }
}

/** One block per report inside a card. */
function PerKind({ kind, children }: { kind: DashKind; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div><span className="pa-chip" style={accent(PA_KIND_COLOR[kind])}>{KIND_LABEL[kind]}</span></div>
      {children}
    </div>
  )
}

function SkuBars({ kind, rows }: { kind: DashKind; rows: ReturnType<typeof bySku> }) {
  return <RankBars rows={rows.slice(0, PA_INSIGHT_TOP).map((s) => ({ key: `${kind}${s.sku}`, label: s.sku, sub: s.name || null, value: s.units, text: `${n(s.units)} units`, color: PA_KIND_COLOR[kind] }))} />
}

/** The section's colour: its icon chip, and the top edge / tinted header / label of every card in it. */
const SectionColor = createContext<string | undefined>(undefined)
function Card_(props: ComponentProps<typeof InsightCard>) {
  return <InsightCard accent={useContext(SectionColor)} {...props} />
}
function Sec({ title, icon: Icon, color, children }: { title: string; icon: LucideIcon; color: string; children: () => ReactNode }) {
  return (
    <Section title={<span className="inline-flex items-center gap-2.5"><span className="pa-icon" style={accent(color)}><Icon className="size-4" /></span>{title}</span>}>
      {() => <SectionColor.Provider value={color}>{children()}</SectionColor.Provider>}
    </Section>
  )
}

export default function Insights({ dash, model, scope, compare, metric, span }: {
  dash: Dashboard; model: PaModel; scope: DashScope; compare: PaCompare; metric: DashMetric; span: number
}) {
  const day = dash.day.data
  if (!day) return null
  const label = PA_COMPARES.find((c) => c.key === compare)?.label.toLowerCase() ?? ''
  const kinds = (['b2c', 'b2b'] as const).filter((k) => scope !== (k === 'b2c' ? 'b2b' : 'b2c') && (k === 'b2c' ? model.b2c : model.b2b))
  const rollOf = (k: DashKind): DashRollup | undefined => (k === 'b2c' ? dash.b2cRoll.data : dash.b2bRoll.data)
  const rolls = kinds.map((k) => rollOf(k)).filter((r): r is DashRollup => !!r)
  const trendDays: DashTrendDay[] = dash.trend.data?.days ?? []
  const shownDay = (k: DashKind) => (k === 'b2c' ? day.b2c.shown?.day : day.b2b.shown?.day)
  const cmpOf = (k: DashKind) => (k === 'b2c' ? model.cmpB2c : model.cmpB2b)
  const nowOf = (k: DashKind): Totals | null => (k === 'b2c' ? model.b2c : model.b2b)
  const vsText = (k: DashKind) => { const c = cmpOf(k); return c ? `${shortDay(c.day)} (${label})` : '' }
  const grid = `grid gap-4 ${kinds.length > 1 ? 'lg:grid-cols-2' : ''}`
  const windowDays = trendDays.slice(-span)

  return (
    <div className="pf-fade-in space-y-6">
      <div className="text-[11.5px] text-ink-400">{PA_TEXT.IT_MEANS}</div>

      <Sec title={PA_TEXT.SEC_MOVED} icon={TrendingUp} color={PA_SECTION_COLOR.moved}>{() => (
        <div className="space-y-4">
          <div className={grid}>
            {kinds.map((k) => {
              const now = nowOf(k)?.[metric] ?? 0
              const cmp = cmpOf(k)
              const before = cmp ? cmp.point[metric] : null
              const values = sparkUpTo(trendDays, shownDay(k), (d) => d[k]?.[metric], PA_SPARK_DAYS)
              return (
                <Card_ key={k} label={PA_TEXT.I_CHANGE(KIND_LABEL[k])}
                  headline={<>
                    <B>{fmtMetric(metric, now, true)}</B> {word(metric)}
                    {before !== null ? <>, {now >= before ? 'up' : 'down'} {fmtMetric(metric, Math.abs(now - before), true)}{pctWord(before ? ((now - before) / Math.abs(before)) * 100 : null)} on {vsText(k)}.</> : `. ${PA_TEXT.NO_COMPARE}.`}
                  </>}>
                  {values.length > 1 && <div className="flex items-center gap-2 text-[11.5px] text-ink-400"><Line values={values} color={PA_KIND_COLOR[k]} /> last {values.length} builds up to {shortDay(shownDay(k) ?? '')}</div>}
                </Card_>
              )
            })}
          </div>
          <div className={grid}>
            {kinds.map((k) => {
              const cmp = cmpOf(k)
              const now = k === 'b2c' ? (day.b2c.whSummary ?? []).map((r) => ({ key: r.wh, value: r[metric] })) : (day.b2b.channels ?? []).map((r) => ({ key: r.channel, value: r[metric] }))
              const before = !cmp ? [] : 'byWh' in cmp.point ? cmp.point.byWh.map((r) => ({ key: r.wh, value: r[metric] })) : cmp.point.byChannel.map((r) => ({ key: r.channel, value: r[metric] }))
              const noRows = !!cmp && before.length === 0
              const mv = movers(now, before, PA_INSIGHT_TOP)
              const up = mv.risers[0]
              const down = mv.fallers[0]
              return (
                <Card_ key={k} label={`${PA_TEXT.I_MOVERS} · ${KIND_LABEL[k]}${cmp ? ` · vs ${vsText(k)}` : ''}`}
                  headline={!cmp ? PA_TEXT.NO_COMPARE : noRows ? PA_TEXT.I_NO_ROWS_CMP : up || down ? <>
                    {up && <><B>{up.key}</B> grew the most ({signed(metric, up.change)})</>}
                    {up && down && '; '}
                    {down && <><B>{down.key}</B> fell the most ({signed(metric, down.change)})</>}.
                  </> : PA_TEXT.I_NO_MOVES}>
                  {cmp && !noRows && (up || down) && (
                    <div className={`grid gap-6 ${up && down ? 'md:grid-cols-2' : ''}`}>
                      {up && <RankBars rows={moveRows(mv.risers, metric, PA_COLOR.rise)} />}
                      {down && <RankBars rows={moveRows(mv.fallers, metric, PA_COLOR.fall)} />}
                    </div>
                  )}
                </Card_>
              )
            })}
          </div>
          <div className={grid}>
            {kinds.map((k) => {
              const now = nowOf(k)
              const cmp = cmpOf(k)
              const a = now ? perUnit(now) : null
              const b = cmp ? perUnit(cmp.point) : null
              return (
                <Card_ key={k} label={`${PA_TEXT.I_PER_UNIT} · ${KIND_LABEL[k]}`} hint={PA_TEXT.I_PER_UNIT_HINT}
                  headline={!a || a.gmvPerUnit === null ? PA_TEXT.NOTHING : <>
                    <B>{rsShort(a.gmvPerUnit)}</B> GMV per unit{a.margin !== null && <>, margin <B>{share(a.margin)}</B></>}
                    {b && b.gmvPerUnit !== null ? <> ({rsShort(b.gmvPerUnit)}{b.margin !== null ? `, ${share(b.margin)}` : ''} on {vsText(k)}).</> : '.'}
                  </>} />
              )
            })}
          </div>
          {kinds.includes('b2c') && model.b2c && (() => {
            const now = model.b2c.unsynced?.units ?? dash.b2cRoll.data?.unsynced.units ?? null
            const before = model.cmpB2c?.point.unsyncedUnits ?? null
            const values = sparkUpTo(trendDays, shownDay('b2c'), (d) => d.b2c?.unsyncedUnits, PA_SPARK_DAYS)
            return (
              <Card_ label={PA_TEXT.I_UNSYNCED}
                headline={now === null ? PA_TEXT.NEEDS_ROLL : <>
                  <B>{n(now)}</B> {PA_TEXT.I_UNSYNCED_LINE}
                  {before !== null ? <>, <Tone v={now - before} goodWhenUp={false}>{now >= before ? 'up' : 'down'} {n(Math.abs(now - before))}</Tone> on {vsText('b2c')}.</> : '.'}
                </>}
                hint={now ? PA_TEXT.I_UNSYNCED_HINT : undefined}>
                {values.length > 1 && <div className="flex items-center gap-2 text-[11.5px] text-ink-400"><Line values={values} color={PA_COLOR.unsynced} /> last {values.length} builds</div>}
              </Card_>
            )
          })()}
          <div className={grid}>
            {kinds.map((k) => {
              const at = shownDay(k)
              const points = trendDays.filter((d) => d[k]).map((d) => ({
                day: d.day,
                rows: k === 'b2c'
                  ? d.b2c!.byWh.map((r) => ({ key: r.wh, value: r.units }))
                  : d.b2b!.byChannel.flatMap((r) => [{ key: `${r.channel} · ${PA_TEXT.I_MOVES_TOTAL}`, value: r.units }, { key: `${r.channel} · ${PA_TEXT.I_MOVES_ON_HAND}`, value: r.soh }]),
              }))
              const moves = at ? seriesMoves(points, at, span) : []
              const top = moves[0]
              return (
                <Card_ key={k} label={`${PA_TEXT.I_MOVES} · ${KIND_LABEL[k]} · ${span} d`} hint={PA_TEXT.I_MOVES_HINT}
                  headline={!top ? PA_TEXT.I_MOVES_NONE : <><B>{top.key}</B> {moveText(top, span).how}; {moveText(top, span).streak}.</>}>
                  {moves.length > 0 && (
                    <ul className="space-y-1.5 text-[12px]">
                      {moves.slice(0, PA_INSIGHT_TOP).map((m) => (
                        <li key={m.key} className="flex items-center justify-between gap-2">
                          <span className="min-w-0 truncate"><span className="font-medium text-ink-900">{m.key}</span><span className="ml-1.5 text-ink-400">{moveText(m, span).streak}</span></span>
                          <span className="flex shrink-0 items-center gap-2"><Line values={m.values} color={PA_KIND_COLOR[k]} /><span className="tnum text-ink-600">{n(m.first)} → {n(m.last)}{pctWord(m.pct)}</span></span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card_>
              )
            })}
          </div>
          {windowDays.length > 0 && (() => {
            const from = windowDays[0].day
            const to = windowDays[windowDays.length - 1].day
            const gaps = kinds.map((k) => ({ k, days: missingBuilds(trendDays, k, from, to) }))
            const any = gaps.some((g) => g.days.length)
            return (
              <Card_ label={`${PA_TEXT.I_MISSING} · ${span} d`} hint={any ? PA_TEXT.I_MISSING_HINT : undefined}
                headline={!any ? PA_TEXT.I_MISSING_NONE : <>{gaps.filter((g) => g.days.length).map((g, i) => <span key={g.k}>{i > 0 && '; '}{KIND_LABEL[g.k]}: <B>{g.days.length}</B> {g.days.length === 1 ? 'day' : 'days'}</span>)} with no final build.</>}>
                {any && (
                  <div className="space-y-1 text-[12px] text-ink-600">
                    {gaps.filter((g) => g.days.length).map((g) => <div key={g.k}><span className="font-medium text-ink-900">{KIND_LABEL[g.k]}</span> · {g.days.map(shortDay).join(', ')}</div>)}
                  </div>
                )}
              </Card_>
            )
          })()}
        </div>
      )}</Sec>

      <Sec title={PA_TEXT.SEC_BALANCE} icon={Scale} color={PA_SECTION_COLOR.balance}>{() => (
        <div className={grid}>
          {kinds.map((k) => {
            const cmp = model.cmpB2b
            const rows = k === 'b2b'
              ? channelBalance(day.b2b.channels).map((r) => ({ key: r.key, soh: r.soh, it: r.intransit, before: cmp?.point.byChannel.find((c) => c.channel === r.key)?.soh ?? null }))
              : (() => {
                const roll = rollOf('b2c')
                if (!roll) return null
                const sp = splitOf(roll.cube, (c) => c.group, 'units')
                return (day.b2c.whSummary ?? []).map((r) => ({ key: r.wh, soh: sp.get(r.wh)?.soh ?? 0, it: sp.get(r.wh)?.intransit ?? 0, before: null as number | null }))
              })()
            const ranked = (rows ?? []).filter((r) => r.soh + r.it > 0).map((r) => ({ ...r, p: r.it / (r.soh + r.it) })).sort((a, b) => a.p - b.p)
            const low = ranked.find((r) => r.soh > 0)
            return (
              <Card_ key={k} label={k === 'b2b' ? PA_TEXT.I_BALANCE : `${KIND_LABEL[k]}: on hand vs in transit by WH row`}
                hint={k === 'b2b' && low ? PA_TEXT.I_BALANCE_HINT : rows === null ? PA_TEXT.NEEDS_ROLL : undefined}
                headline={rows === null ? PA_TEXT.NEEDS_ROLL : !low ? PA_TEXT.NOTHING : PA_TEXT.I_BALANCE_LINE(low.key, n(low.soh), n(low.it), share(low.p))}>
                <RankBars rows={ranked.map((r) => ({
                  key: r.key, label: r.key, value: r.p,
                  sub: r.before === null ? null : `on hand ${signed('units', r.soh - r.before)} on ${vsText('b2b')}`,
                  text: `${n(r.soh)} on hand · ${n(r.it)} in transit (${share(r.p)})`, color: PA_IT_COLOR,
                }))} />
              </Card_>
            )
          })}
          {kinds.map((k) => {
            if (k === 'b2b') {
              const st = channelBalance(day.b2b.channels).filter((r) => r.workingHold !== null)
              const wh = st.reduce((t, r) => t + (r.workingHold ?? 0), 0)
              const mc = st.reduce((t, r) => t + (r.manualCheck ?? 0), 0)
              const it = st.reduce((t, r) => t + r.intransit, 0)
              const pos = st.reduce((t, r) => t + r.manualPos, 0)
              return (
                <Card_ key={`s${k}`} label={`${PA_TEXT.I_STUCK} · ${PA_TEXT.I_STUCK_B2B}`} hint={wh + mc ? PA_TEXT.I_STUCK_HINT : undefined}
                  headline={!st.length ? PA_TEXT.I_FLOW_NO_STAGES : <>
                    <span className={wh + mc ? 'text-crit' : ''}><B>{n(wh + mc)}</B> units</span> wait in Working Hold ({n(wh)}) or Manual Check ({n(mc)}): {it ? share((wh + mc) / it) : '0%'} of in transit{pos ? <>; <B>{n(pos)}</B> POs with no known stage</> : ''}.
                  </>}>
                  <RankBars tone="crit" rows={st.filter((r) => (r.workingHold ?? 0) + (r.manualCheck ?? 0) > 0).map((r) => ({
                    key: r.key, label: r.key, sub: r.manualPos ? `${n(r.manualPos)} POs` : null, value: (r.workingHold ?? 0) + (r.manualCheck ?? 0),
                    text: `Hold ${n(r.workingHold ?? 0)} · Manual ${n(r.manualCheck ?? 0)}`,
                  }))} />
                </Card_>
              )
            }
            const s = b2cStages(day.b2c.summary)
            const stuck = s ? s.stages['Working Hold'] + s.stages['Manual Check'] : 0
            return (
              <Card_ key={`s${k}`} label={`${PA_TEXT.I_STUCK} · ${PA_TEXT.I_STUCK_B2C}`} hint={stuck ? PA_TEXT.I_STUCK_HINT : undefined}
                headline={!s ? PA_TEXT.NONE_ROWS : <>
                  <span className={stuck ? 'text-crit' : ''}><B>{n(stuck)}</B> shipment units</span> wait in Working Hold ({n(s.stages['Working Hold'])}) or Manual Check ({n(s.stages['Manual Check'])}): {s.total ? share(stuck / s.total) : '0%'} of in transit.
                </>}>
                {s && <RankBars rows={Object.entries(s.stages).map(([st, v]) => ({ key: st, label: st, value: v, text: n(v), color: paStageColor(st) }))} />}
              </Card_>
            )
          })}
        </div>
      )}</Sec>

      <Sec title={PA_TEXT.SEC_LEFT_OUT} icon={PackageX} color={PA_SECTION_COLOR.leftOut}>{() => {
        const checks = (keep: (r: DashSkuRow) => boolean, only?: (r: DashRollup) => boolean) =>
          rolls.filter((r) => !only || only(r)).map((roll) => ({ kind: roll.kind, skus: bySku(rowsWhere(roll).filter(keep)) }))
        const unpriced = checks((r) => r.units > 0 && !r.gmv)
        const notMaster = checks((r) => r.notInMaster)
        const unknown = checks((r) => r.brandFrom === 'unknown', (r) => r.hasBrand)
        const lines = (list: typeof unpriced, what: (c: number, u: number) => string) => list.map((x, i) => (
          <span key={x.kind}>{i > 0 && '; '}{KIND_LABEL[x.kind]}: <B>{n(x.skus.length)}</B> {what(x.skus.length, x.skus.reduce((t, s) => t + s.units, 0))}</span>
        ))
        const bars = (list: typeof unpriced) => list.some((x) => x.skus.length)
          ? <div className="space-y-3">{list.filter((x) => x.skus.length).map((x) => <PerKind key={x.kind} kind={x.kind}><SkuBars kind={x.kind} rows={x.skus} /></PerKind>)}</div>
          : null
        return (
          <div className="space-y-4">
            <div className={grid}>
              {kinds.map((k) => {
                const roll = rollOf(k)
                const q = k === 'b2c' ? dash.b2cRoll : dash.b2bRoll
                const sheet = k === 'b2c' ? !!dash.b2cSheet || dash.snap.isPending : !!dash.b2bSheet
                const loading = !roll && sheet && !q.isError
                const tiles = k === 'b2c' ? notCountedTiles('b2c', day.b2c, roll) : notCountedTiles('b2b', day.b2b, roll)
                const out = tiles.filter((t) => t.key !== 'unpriced').reduce((s, t) => s + (t.units ?? 0), 0)
                const noPrice = tiles.find((t) => t.key === 'unpriced')?.units ?? 0
                const known = tiles.every((t) => t.units !== null)
                return (
                  <Card_ key={k} label={`${PA_TEXT.I_LEFT_OUT} · ${KIND_LABEL[k]}`}
                    headline={<>
                      {!known && `${PA_TEXT.I_LEFT_AT_LEAST} `}<span className={out ? 'text-crit' : ''}><B>{n(out)}</B></span> units are kept out of the {KIND_LABEL[k]} totals
                      {noPrice ? <>; <B>{n(noPrice)}</B> more count in units but have no price</> : ''}.
                    </>}
                    hint={known ? undefined : loading ? PA_TEXT.I_LEFT_LOADING : PA_TEXT.NEEDS_ROLL}>
                    <RankBars tone="crit" rows={tiles.filter((t) => t.units).map((t) => ({ key: t.key, label: PA_TEXT.TILES[t.key].label, sub: PA_TEXT.TILES[t.key].hint, value: t.units ?? 0, text: n(t.units ?? 0), color: PA_TILE_COLOR[t.key] }))} />
                  </Card_>
                )
              })}
            </div>
            {!rolls.length ? <Note>{PA_TEXT.NEEDS_ROLL}</Note> : (
              <>
                <div className="grid gap-4 lg:grid-cols-3">
                  <Card_ label={`${PA_TEXT.I_UNPRICED} · ${PA_TEXT.I_UNPRICED_SOURCE}`}
                    headline={unpriced.some((x) => x.skus.length) ? <>{lines(unpriced, (c, u) => `${c === 1 ? 'SKU' : 'SKUs'} (${n(u)} units)`)} have no MRP.</> : PA_TEXT.I_ALL_PRICED}
                    hint={<>
                      {unpriced.some((x) => x.skus.length) && PA_TEXT.I_UNPRICED_HINT}
                      {kinds.includes('b2b') && model.b2b && <> {PA_TEXT.I_UNPRICED_STORED(n(model.b2b.unpriced))}</>}
                    </>}>{bars(unpriced)}</Card_>
                  <Card_ label={PA_TEXT.I_NOT_MASTER}
                    headline={notMaster.some((x) => x.skus.length) ? <>{lines(notMaster, (c) => (c === 1 ? 'SKU is' : 'SKUs are'))} not in the Sheet35 master.</> : PA_TEXT.I_ALL_IN_MASTER}
                    hint={notMaster.some((x) => x.skus.length) ? PA_TEXT.I_NOT_MASTER_HINT : undefined}>{bars(notMaster)}</Card_>
                  <Card_ label={PA_TEXT.I_UNKNOWN_BRAND}
                    headline={!unknown.length ? PA_TEXT.I_NO_BRANDS : unknown.some((x) => x.skus.length) ? <>{lines(unknown, (c) => (c === 1 ? 'SKU has' : 'SKUs have'))} no known brand.</> : PA_TEXT.I_ALL_BRANDED}
                    hint={unknown.some((x) => x.skus.length) ? PA_TEXT.I_UNKNOWN_BRAND_HINT : undefined}>{bars(unknown)}</Card_>
                </div>
                <div className="grid gap-4 lg:grid-cols-3">
                  <Card_ label={`${PA_TEXT.I_CONC} · ${word(metric)}`}
                    headline={<>{rolls.map((roll, i) => {
                      const c = concentration(bySku(rowsWhere(roll)).map((s) => s[metric]), PA_TOP_SKUS, PA_TOP_SKU_SHARE)
                      return <span key={roll.kind}>{i > 0 && ' '}{KIND_LABEL[roll.kind]}: {c ? PA_TEXT.I_CONC_LINE(c.topN, share(c.topNShare), PA_TOP_SKU_SHARE, share(c.topPctShare), `${KIND_LABEL[roll.kind]} ${word(metric)}`) : PA_TEXT.NOTHING}</span>
                    })}</>}>
                    <div className="space-y-3">
                      {rolls.map((roll) => {
                        const skus = bySku(rowsWhere(roll)).sort((a, b) => b[metric] - a[metric])
                        const whole = skus.reduce((t, s) => t + Math.max(0, s[metric]), 0)
                        return (
                          <PerKind key={roll.kind} kind={roll.kind}>
                            <RankBars rows={skus.slice(0, 5).map((s) => ({ key: s.sku, label: s.sku, sub: s.name || null, value: s[metric], text: whole ? share(s[metric] / whole) : '–', color: PA_KIND_COLOR[roll.kind] }))} />
                          </PerKind>
                        )
                      })}
                    </div>
                  </Card_>
                  <Card_ label={PA_TEXT.I_ODD} hint={rolls.some((r) => oddLines(rowsWhere(r), PA_ODD_TIMES, PA_ODD_MIN_LINES).length) ? PA_TEXT.I_ODD_HINT : undefined}
                    headline={<>{rolls.map((roll, i) => {
                      const odd = oddLines(rowsWhere(roll), PA_ODD_TIMES, PA_ODD_MIN_LINES)
                      return <span key={roll.kind}>{i > 0 && '; '}{KIND_LABEL[roll.kind]}: {odd.length ? <><span className="text-crit"><B>{n(odd.length)}</B></span> odd {odd.length === 1 ? 'line' : 'lines'}</> : PA_TEXT.I_ODD_NONE.toLowerCase().replace('.', '')}</span>
                    })}.</>}>
                    <div className="space-y-3">
                      {rolls.map((roll) => {
                        const odd = oddLines(rowsWhere(roll), PA_ODD_TIMES, PA_ODD_MIN_LINES)
                        return odd.length ? (
                          <PerKind key={roll.kind} kind={roll.kind}>
                            <ul className="space-y-1 text-[12px] text-ink-600">
                              {odd.slice(0, PA_INSIGHT_TOP).map((o, i) => (
                                <li key={`${o.row.sku}${o.row.location}${o.row.stock}${i}`} className="flex justify-between gap-2">
                                  <span className="min-w-0 truncate"><span className="font-medium text-ink-900">{o.row.sku}</span> · {o.row.location} · {o.row.stock} · <span className="text-crit">{PA_TEXT.I_ODD_WHY[o.why]}</span></span>
                                  <span className="tnum shrink-0">{n(o.row.units)}{o.median !== null ? ` (usual ${n(o.median)})` : o.why === 'cogs-over-mrp' ? ` · COGS ${rsShort(o.row.cogs)} > ${rsShort(o.row.gmv)}` : ''}</span>
                                </li>
                              ))}
                            </ul>
                          </PerKind>
                        ) : null
                      })}
                    </div>
                  </Card_>
                  <Card_ label={`${PA_TEXT.I_SHARE} · ${word(metric)}`}
                    headline={(() => {
                      const parts = rolls.flatMap((roll) => (['brand', 'entity'] as const).filter((d) => (d === 'brand' ? roll.hasBrand : roll.hasEntity)).map((d) => {
                        const list = cubeBy(roll, d, metric)
                        const whole = list.reduce((t, x) => t + Math.max(0, x[metric]), 0)
                        const top = list[0]
                        return top && whole ? `${KIND_LABEL[roll.kind]}: ${top.key} = ${share(top[metric] / whole)} by ${d}` : null
                      })).filter(Boolean)
                      return parts.length ? `${parts.join('; ')}.` : PA_TEXT.I_SHARE_NONE
                    })()}>
                    <div className="space-y-3">
                      {rolls.flatMap((roll) => (['brand', 'entity'] as const).filter((d) => (d === 'brand' ? roll.hasBrand : roll.hasEntity)).map((d) => {
                        const list = cubeBy(roll, d, metric)
                        const whole = list.reduce((t, x) => t + Math.max(0, x[metric]), 0)
                        return (
                          <PerKind key={`${roll.kind}${d}`} kind={roll.kind}>
                            <div className="text-[11px] text-ink-400">by {d}</div>
                            <RankBars rows={topSlices(list.map((x) => ({ key: x.key, value: x[metric] })), PA_SHARE_TOP).map((x, i) => ({ key: x.key, label: x.label, value: x.value, text: whole ? share(x.value / whole) : '–', color: x.other ? PA_COLOR.out : paCat(i) }))} />
                          </PerKind>
                        )
                      }))}
                    </div>
                  </Card_>
                </div>
              </>
            )}
          </div>
        )
      }}</Sec>

      <Sec title={PA_TEXT.SEC_HEALTH} icon={HeartPulse} color={PA_SECTION_COLOR.health}>{() => {
        const grew = kinds.flatMap((k) => issueGrowth(k === 'b2c' ? day.b2c.sheetRows : day.b2b.sheetRows, cmpOf(k)?.point.issues, DASH_ISSUE_SHEETS[k]).map((g) => ({ ...g, k })))
        const shrank = kinds.flatMap((k) => issueShrank(k === 'b2c' ? day.b2c.sheetRows : day.b2b.sheetRows, cmpOf(k)?.point.issues, DASH_ISSUE_SHEETS[k]).map((g) => ({ ...g, k })))
        const earlier = kinds.includes('b2c') ? day.b2c.inputsEarlier ?? [] : []
        const failed = kinds.includes('b2c') ? day.b2c.fetchedErrors ?? [] : []
        const notOwnB2b = kinds.includes('b2b') ? (day.b2b.inputsUsed ?? []).filter((u) => u.from === 'earlier' || u.from === 'missing') : []
        const failedPortals = kinds.includes('b2b') ? (day.b2b.portals ?? []).filter((p) => p.status === 'failed' || p.status === 'login_needed') : []
        const notOwn = earlier.length + notOwnB2b.length
        const fails = failed.length + failedPortals.length
        const b2bDay = day.b2b.shown?.day
        const fresh = kinds.includes('b2b') && b2bDay ? freshnessByChannel(day.b2b, b2bDay, DASH_QC_CHANNELS) : []
        const oldest = fresh.filter((f) => f.oldest !== null).sort((a, b) => (b.oldest ?? 0) - (a.oldest ?? 0))[0]
        return (
          <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <Card_ label={PA_TEXT.I_ISSUES} hint={grew.length ? PA_TEXT.I_ISSUES_HINT : undefined}
                headline={!kinds.some((k) => cmpOf(k)) ? PA_TEXT.NO_COMPARE : grew.length || shrank.length ? <>
                  {grew.length ? <><span className="text-crit"><B>{grew.length}</B></span> issue {grew.length === 1 ? 'sheet grew' : 'sheets grew'}</> : PA_TEXT.I_NO_ISSUE_GROWTH.replace('.', '')}
                  {shrank.length > 0 && <>; <span className="text-ok">{PA_TEXT.I_SHRANK(shrank.length)}</span></>} on the compared build.
                </> : PA_TEXT.I_NO_ISSUE_GROWTH}>
                <div className="space-y-3">
                  {grew.length > 0 && <RankBars tone="crit" rows={grew.map((g) => ({ key: `${g.k}${g.key}`, label: g.key, sub: KIND_LABEL[g.k], value: g.change, text: `+${n(g.change)} (now ${n(g.now)})` }))} />}
                  {shrank.length > 0 && <RankBars tone="ok" rows={shrank.map((g) => ({ key: `${g.k}${g.key}`, label: g.key, sub: KIND_LABEL[g.k], value: g.change, text: `−${n(-g.change)} (now ${n(g.now)})` }))} />}
                </div>
              </Card_>
              <Card_ label={PA_TEXT.I_INPUTS}
                headline={notOwn + fails ? <>
                  {notOwn > 0 && <><B>{notOwn}</B> {PA_TEXT.I_NOT_OWN(notOwn).replace(/^\d+ /, '')}</>}
                  {notOwn > 0 && fails > 0 && '; '}
                  {fails > 0 && <span className="text-crit">{PA_TEXT.I_FAILED(fails)}</span>}.
                </> : PA_TEXT.ALL_OWN_COPY}>
                <ul className="space-y-1 text-[12px] text-ink-600">
                  {earlier.map((e) => <li key={`c${e.name}`}><span className="font-medium text-ink-900">{e.name}</span> · B2C · copy of {dayLabel(e.date)}</li>)}
                  {notOwnB2b.map((u) => (
                    <li key={`b${u.name}`}><span className="font-medium text-ink-900">{u.name}</span> · B2B · {u.from === 'missing' ? 'none' : `copy of ${u.day ? dayLabel(u.day) : 'an earlier day'}`}</li>
                  ))}
                  {failed.map((f) => <li key={`f${f.source}`}><span className="font-medium text-ink-900">{f.source}</span> · B2C · <span className="text-crit">fetch failed: {f.error}</span></li>)}
                  {failedPortals.map((p) => <li key={`p${p.portal}${p.report}`}><span className="font-medium text-ink-900">{p.portal} {p.report}</span> · B2B · <span className="text-crit">portal: {p.status}</span></li>)}
                </ul>
              </Card_>
            </div>
            {kinds.includes('b2b') && (
              <Card_ label={PA_TEXT.I_FRESH} hint={fresh.length ? PA_TEXT.I_FRESH_HINT : undefined}
                headline={!fresh.length ? PA_TEXT.I_FRESH_NONE : oldest && oldest.oldest ? <><B>{oldest.key}</B>’s oldest input is <span className="text-crit">{oldest.oldest} {oldest.oldest === 1 ? 'day' : 'days'}</span> old.</> : PA_TEXT.ALL_OWN_COPY}>
                {fresh.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[12px]">
                      <thead><tr><Th>Channel</Th><Th right>Oldest copy</Th><Th right>Missing</Th><Th>Inputs</Th><Th>Portals</Th><Th right>Warnings</Th></tr></thead>
                      <tbody>
                        {fresh.map((f) => (
                          <tr key={f.key} className="border-t border-line">
                            <Td className="font-medium">{f.key}</Td>
                            <Td right mono className={f.oldest ? 'text-crit' : ''}>{f.oldest === null ? '–' : f.oldest === 0 ? 'today' : `${f.oldest} d`}</Td>
                            <Td right mono className={f.missing ? 'text-crit' : ''}>{f.missing || '–'}</Td>
                            <Td className="text-ink-600">{f.inputs.map((i) => `${i.name} (${i.age === null ? 'none' : i.age === 0 ? 'today' : `${i.age} d`})`).join(', ') || '–'}</Td>
                            <Td className="text-ink-600">{f.portals.map((p) => `${p.report}: ${p.status}`).join(', ') || '–'}</Td>
                            <Td right mono>{f.warnings || '–'}</Td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card_>
            )}
          </div>
        )
      }}</Sec>

      {kinds.includes('b2b') && model.b2b && (
        <Sec title={PA_TEXT.SEC_FLOW} icon={Workflow} color={PA_SECTION_COLOR.flow}>{() => {
          const flow = model.b2b?.flow ?? null
          const before = model.cmpB2b?.point.flow ?? null
          const committed = (f: Record<string, number>) => PA_COMMITTED.reduce((t, s) => t + (f[s] ?? 0), 0)
          if (!flow) return <Note>{PA_TEXT.I_FLOW_NO_STAGES}</Note>
          const nowC = committed(flow)
          const nowD = flow[PA_DISPATCHED] ?? 0
          const dD = before ? nowD - (before[PA_DISPATCHED] ?? 0) : 0
          const dC = before ? nowC - committed(before) : 0
          return (
            <Card_ label={PA_TEXT.I_FLOW}
              headline={<>
                <B>{n(nowD)}</B> units dispatched, <B>{n(nowC)}</B> {PA_TEXT.I_FLOW_COMMITTED}
                {before ? <>; dispatched <Tone v={dD} goodWhenUp>{signed('units', dD)}</Tone>, committed <Tone v={dC} goodWhenUp={false}>{signed('units', dC)}</Tone> on {vsText('b2b')}.</> : '.'}
              </>}
              hint={before ? undefined : PA_TEXT.I_FLOW_NO_COMPARE}>
              <RankBars rows={Object.keys(flow).map((s) => ({
                key: s, label: s, value: flow[s as keyof typeof flow] ?? 0, color: paStageColor(s),
                text: before ? `${n(flow[s as keyof typeof flow] ?? 0)} (${signed('units', (flow[s as keyof typeof flow] ?? 0) - (before[s] ?? 0))})` : n(flow[s as keyof typeof flow] ?? 0),
              }))} />
            </Card_>
          )
        }}</Sec>
      )}
      {!kinds.length && <Card className="p-4"><Note>{PA_TEXT.NOTHING}</Note></Card>}
    </div>
  )
}
