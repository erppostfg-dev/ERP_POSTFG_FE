import { useState } from 'react'
import { useLocation } from 'react-router'
import { Download, Mail } from 'lucide-react'
import { Button, Card, PageTitle, PillToggle } from '../../../components/ui'
import { DatePicker } from '../../../components/pickers'
import { useAuth } from '../../../auth/AuthContext'
import { ACCESS } from '../../../constants/auth'
import { PATHS } from '../../../constants/pages'
import { downloadQcReport, downloadReport, runMailUrl, type CsvTarget, type DashShown, type DaySummary } from '../../../api/intransit'
import { DASH_METRICS, DASH_RIBBON_DAYS, DASH_SCOPES, DASH_TEXT, type DashMetric, type DashScope } from '../../../constants/intransit'
import { PA_COLOR, PA_COMPARE, PA_COMPARES, PA_KIND_COLOR, PA_SHOW, PA_SHOWS, PA_SPAN_DEFAULT, PA_TEXT, type PaCompare, type PaShow } from '../../../constants/planningAnalytics'
import { SR_TEXT } from '../../../constants/stockReport'
import { dashDiff, type DashKind } from '../../../lib/sheet35'
import { istDay } from '../../../lib/time'
import { oneOf, useUrlParam } from '../../../lib/urlState'
import { Label } from '../../analytics/shared'
import CsvViewer from '../CsvViewer'
import DayRibbon from '../intransit/DayRibbon'
import { dayLabel, errText, type OpenCsv } from '../intransit/shared'
import { GroupDrawer, SkuDrawer, StockDrawer } from './intransit/Drawers'
import Insights from './intransit/Insights'
import Overview, { type Open } from './intransit/Overview'
import { ColorToggle, Note, SheetNote } from './intransit/parts'
import { paModel, useDashboard } from './intransit/useDashboard'
import StockReport from './stock/StockReport'

/*
 * Planning Analytics (Demand Planning > Analytics, user 2026-12-16, plan planning-analytics-plan-v2 P1). Replaces the
 * sample DP Analytics page and the In-transit Stock page's Dashboard pill. A day (Day = the report's day), B2C / B2B /
 * both, compared with the previous build or the build 7 / 30 days before, in units / GMV / COGS:
 *   Overview  KPIs (= the mail), what is left out, by day, rings, the main table, side panels, checks
 *   Insights  plain-language cards from the same data
 *   Stock report  (P2, 2026-12-17) the old Stock Report Explorer on the same rollups and stored figures (stock/)
 * Figures only for people who also see In-transit Stock (user decision A); the page asks nothing while it is not on
 * screen (pages stay mounted, App.tsx). Nothing new is stored on a build.
 */

/** The day ribbon from the trend: a day is dark when it has a final build (B2C or B2B), its dot green. */
const ribbonOf = (days: { day: string; b2c: { runId: string } | null; b2b: { runId: string } | null }[]): DaySummary[] =>
  days.slice(-DASH_RIBBON_DAYS).map((d) => {
    const run = d.b2c ?? d.b2b
    return { date: d.day, ofDate: run ? 1 : 0, total: 0, report: run ? { id: run.runId, status: 'succeeded' } : null }
  })

function Fallback({ what, requested, shown, latestMissing }: { what: string; requested: string; shown: DashShown | null; latestMissing: boolean }) {
  if (!shown) return <Note tone="warn">{DASH_TEXT.NONE(what)}</Note>
  if (!latestMissing) return null
  return <Note tone="warn">{DASH_TEXT.LATEST_MISSING(what, dayLabel(requested), dayLabel(shown.day), shown.runId)}</Note>
}

const SHOW_KEYS = PA_SHOWS.map((s) => s.key)

export default function PlanningAnalytics() {
  const { pathname } = useLocation()
  const { accessFor } = useAuth()
  const canData = accessFor(PATHS.INTRANSIT_STOCK) !== ACCESS.NONE
  const [show, setShow] = useUrlParam<PaShow>(PATHS.PLANNING_ANALYTICS, 'show', oneOf(SHOW_KEYS), PA_SHOW.OVERVIEW)
  const today = istDay(new Date())
  const [date, setDate] = useState(today)
  const [scope, setScope] = useState<DashScope>('both')
  const [compare, setCompare] = useState<PaCompare>(PA_COMPARE.PREV)
  const [metric, setMetric] = useState<DashMetric>('units')
  const [focus, setFocus] = useState<DashKind>('b2c')
  const [span, setSpan] = useState(PA_SPAN_DEFAULT)
  const [open, setOpen] = useState<Open[]>([])
  const [viewing, setViewing] = useState<{ target: CsvTarget; subtitle?: string } | null>(null)
  const [failed, setFailed] = useState<unknown>(null)
  const openCsv: OpenCsv = (target, subtitle) => setViewing({ target, subtitle })

  const dash = useDashboard(date, pathname === PATHS.PLANNING_ANALYTICS && canData)
  const day = dash.day.data
  const model = paModel(dash, compare)
  const ribbon = ribbonOf(dash.trend.data?.days ?? [])
  const b2cRun = day?.b2c.shown ?? null
  const b2bRun = day?.b2b.shown ?? null
  const b2cRoll = dash.b2cRoll.data
  const diff = b2cRoll && day ? dashDiff(b2cRoll.groups, (day.b2c.whSummary ?? []).map((r) => ({ group: r.wh, units: r.units }))) : 0
  const isInsights = show === PA_SHOW.INSIGHTS
  const isStock = show === PA_SHOW.STOCK
  const push = (o: Open) => setOpen((s) => [...s, o])
  const pop = () => setOpen((s) => s.slice(0, -1))
  const top = open.at(-1)
  const rollOf = (k: DashKind) => (k === 'b2c' ? dash.b2cRoll.data : dash.b2bRoll.data)
  const save = (p: Promise<unknown>) => { setFailed(null); p.catch(setFailed) }

  if (!canData) {
    return (
      <div className="space-y-4">
        <PageTitle title={PA_TEXT.TITLE} sub={PA_TEXT.SUB_OVERVIEW} />
        <Note>{PA_TEXT.NEED_INTRANSIT}</Note>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <PageTitle title={PA_TEXT.TITLE} sub={isStock ? SR_TEXT.SUB : isInsights ? PA_TEXT.SUB_INSIGHTS : PA_TEXT.SUB_OVERVIEW}
        right={<>
          <PillToggle value={show} onChange={setShow} options={PA_SHOWS} />
          {b2cRun && <Button icon={<Download className="size-3.5" />} onClick={() => save(downloadReport(b2cRun.runId))}>{PA_TEXT.DOWNLOAD_B2C}</Button>}
          {b2bRun && <Button icon={<Download className="size-3.5" />} onClick={() => save(downloadQcReport(b2bRun.runId, b2bRun.day))}>{PA_TEXT.DOWNLOAD_B2B}</Button>}
          {b2cRun && (
            <a href={runMailUrl(b2cRun.runId)} target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-900 hover:bg-slate-50">
              <Mail className="size-3.5" />{PA_TEXT.B2C_MAIL}
            </a>
          )}
        </>} />

      <Card className="space-y-3 p-3">
        <div>
          <Label>{PA_TEXT.DAY} · {DASH_TEXT.DAY_HINT}</Label>
          {ribbon.length > 0
            ? <DayRibbon days={ribbon} date={date} today={today} onPick={setDate} />
            : <DatePicker value={date} onChange={(v) => v && v <= today && setDate(v)} className="w-40" />}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div><Label>{PA_TEXT.REPORT}</Label><ColorToggle value={scope} onChange={setScope} options={DASH_SCOPES.map((s) => ({ key: s.key, label: s.label, color: s.key === 'both' ? PA_COLOR.both : PA_KIND_COLOR[s.key] }))} /></div>
          {!isStock && <div><Label>{PA_TEXT.COMPARE}</Label><PillToggle value={compare} onChange={setCompare} options={PA_COMPARES} /></div>}
          <div><Label>{PA_TEXT.MEASURE}</Label><PillToggle value={metric} onChange={setMetric} options={DASH_METRICS.map((m) => ({ key: m.key, label: m.label }))} /></div>
          <div className="ml-auto text-[11px] text-ink-400">
            {dash.day.isFetching || dash.b2cRoll.isFetching || dash.b2bRoll.isFetching ? PA_TEXT.UPDATING : PA_TEXT.BUILDS(b2cRun?.runId ?? null, b2bRun?.runId ?? null)}
          </div>
        </div>
      </Card>

      {failed !== null && <Note tone="warn">{errText(failed)}</Note>}
      {dash.day.isError && !day && (
        <div className="flex items-center justify-between gap-3 rounded-[var(--radius)] border border-crit/30 bg-crit-soft px-4 py-3 text-[13px] text-crit">
          <span>{DASH_TEXT.LOAD_FAILED} ({date}): {errText(dash.day.error)}</span>
          <Button onClick={() => void dash.day.refetch()}>{DASH_TEXT.TRY_AGAIN}</Button>
        </div>
      )}
      {dash.day.isPending && !dash.day.isError && <div className="rounded-[var(--radius)] border border-line bg-surface px-4 py-10 text-center text-[13px] text-ink-600">{DASH_TEXT.LOADING}</div>}

      {day && (
        <div className={`space-y-4 ${dash.day.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}`}>
          <div className="space-y-2">
            {scope !== 'b2b' && <Fallback what="B2C" requested={day.requested} shown={day.b2c.shown} latestMissing={day.b2c.latestMissing} />}
            {scope !== 'b2c' && <Fallback what="B2B" requested={day.requested} shown={day.b2b.shown} latestMissing={day.b2b.latestMissing} />}
            {scope !== 'b2b' && b2cRun && <SheetNote roll={dash.b2cRoll} available={!!dash.b2cSheet || dash.snap.isPending} unavailable={`B2C: ${DASH_TEXT.NO_SHEET}`} />}
            {scope !== 'b2b' && b2cRun && dash.sheetRunOther && <Note tone="info">{DASH_TEXT.SHEET_OTHER_RUN(dash.sheetRunOther, b2cRun.runId)}</Note>}
            {scope !== 'b2b' && b2cRoll && diff >= 1 && <Note tone="warn">{DASH_TEXT.DIFFERS(diff)}</Note>}
            {scope !== 'b2c' && b2bRun && !dash.b2bSheet && <Note>B2B: {DASH_TEXT.B2B_TOTALS_ONLY}</Note>}
            {scope !== 'b2c' && b2bRun && dash.b2bSheet && <SheetNote roll={dash.b2bRoll} available unavailable="" />}
            {dash.brands.isError && <Note>{DASH_TEXT.NO_BRANDS}</Note>}
          </div>
          {isStock
            ? <StockReport dash={dash} scope={scope} metric={metric} onSku={(sku) => push({ what: 'sku', sku })} openCsv={openCsv} />
            : isInsights
            ? <Insights dash={dash} model={model} scope={scope} compare={compare} metric={metric} span={span} />
            : <Overview dash={dash} model={model} scope={scope} focus={focus} onFocus={setFocus} metric={metric} compare={compare} date={date}
              span={span} onSpan={setSpan} onPickDay={(d) => d <= today && setDate(d)} onOpen={push} openCsv={openCsv} />}
        </div>
      )}

      {top?.what === 'group' && (
        <GroupDrawer key={`${top.kind}${top.dim}${top.key}`} kind={top.kind} dim={top.dim} value={top.key} roll={rollOf(top.kind)} metric={metric}
          stored={top.dim !== 'group' || !day ? null : top.kind === 'b2c'
            ? (day.b2c.whSummary ?? []).find((r) => r.wh === top.key) ?? null
            : (day.b2b.channels ?? []).find((r) => r.channel === top.key) ?? null}
          point={top.kind === 'b2c' ? model.cmpB2c?.point ?? null : model.cmpB2b?.point ?? null}
          compareDay={top.kind === 'b2c' ? model.cmpB2c?.day ?? null : model.cmpB2b?.day ?? null}
          onSku={(sku) => push({ what: 'sku', sku })} onClose={pop} />
      )}
      {top?.what === 'stock' && rollOf(top.kind) && (
        <StockDrawer key={`${top.kind}${top.stock}`} kind={top.kind} stock={top.stock} roll={rollOf(top.kind)!} metric={metric}
          onGroup={(key) => push({ what: 'group', kind: top.kind, dim: 'group', key })} onSku={(sku) => push({ what: 'sku', sku })} onClose={pop} />
      )}
      {top?.what === 'sku' && (
        <SkuDrawer key={top.sku} sku={top.sku} rolls={[dash.b2cRoll.data, dash.b2bRoll.data].filter((r) => !!r)} onClose={pop} />
      )}
      {viewing && <CsvViewer target={viewing.target} subtitle={viewing.subtitle} onClose={() => setViewing(null)} />}
    </div>
  )
}
