import { useState } from 'react'
import { Button, PillToggle, SubTabs } from '../../../../components/ui'
import { DatePicker } from '../../../../components/pickers'
import type { DashShown, DaySummary } from '../../../../api/intransit'
import { DASH_RIBBON_DAYS, DASH_SCOPES, DASH_TABS, DASH_TEXT, DASH_TREND_DAYS, type DashScope, type DashTab } from '../../../../constants/intransit'
import { istDay } from '../../../../lib/time'
import DayRibbon from '../DayRibbon'
import { dayLabel, errText, type OpenCsv } from '../shared'
import IssuesPanel from './IssuesPanel'
import { Note } from './parts'
import SkuDrill from './SkuDrill'
import SplitPanel from './SplitPanel'
import TotalsCards from './TotalsCards'
import TrendPanel from './TrendPanel'
import { useDashboard } from './useDashboard'

/*
 * In-transit Dashboard (user 2026-12-13, plan ~/.claude/plans/intransit-dashboard-plan-v2.md): the third pill of the
 * In-transit Stock page (?report=dashboard). A day (Day = the report's day) and B2C / B2B / both:
 *   Overview       headline totals (= the mail), unsynced, SOH vs in transit, B2B flow per channel, deltas vs the previous build
 *   Splits         by WH row / channel / entity / brand, by stock type, in units / GMV / COGS
 *   Trend          each day's totals over 14-90 days, rule changes marked, gaps where no build
 *   SKU & issues   issue sheets (open in the table viewer), stale inputs, portals, warnings; the SKU drill
 * Nothing new is stored on a build: history comes from the builds' stored figures, the picked day's splits and drill from
 * its Sheet35(2) worked out in this browser (shared with Inventory Calculation's cache).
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

export default function IntransitDashboard({ openCsv }: { openCsv: OpenCsv }) {
  const today = istDay(new Date())
  const [date, setDate] = useState(today)
  const [scope, setScope] = useState<DashScope>('both')
  const [tab, setTab] = useState<DashTab>('overview')
  const [trendDays, setTrendDays] = useState<number>(DASH_TREND_DAYS.DEFAULT)
  const dash = useDashboard(date, trendDays)
  const day = dash.day.data
  const ribbon = ribbonOf(dash.trend.data?.days ?? [])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PillToggle value={scope} onChange={setScope} options={DASH_SCOPES.map((s) => ({ key: s.key, label: s.label }))} />
        <span className="text-[12px] text-ink-400">{DASH_TEXT.DAY_HINT}</span>
      </div>
      {ribbon.length > 0
        ? <DayRibbon days={ribbon} date={date} today={today} onPick={setDate} />
        : <DatePicker value={date} onChange={(v) => v && v <= today && setDate(v)} className="w-40" />}
      <SubTabs value={tab} onChange={setTab} tabs={DASH_TABS.map((t) => ({ key: t.key, label: t.label }))} />

      {dash.day.isError && !day && (
        <div className="flex items-center justify-between gap-3 rounded-[var(--radius)] border border-crit/30 bg-crit-soft px-4 py-3 text-[13px] text-crit">
          <span>{DASH_TEXT.LOAD_FAILED} ({date}): {errText(dash.day.error)}</span>
          <Button onClick={() => void dash.day.refetch()}>{DASH_TEXT.TRY_AGAIN}</Button>
        </div>
      )}
      {dash.day.isPending && <div className="rounded-[var(--radius)] border border-line bg-surface px-4 py-10 text-center text-[13px] text-ink-600">{DASH_TEXT.LOADING}</div>}

      {day && (
        <div className={`space-y-4 ${dash.day.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}`}>
          {tab !== 'trend' && (
            <div className="space-y-2">
              {scope !== 'b2b' && <Fallback what="B2C" requested={day.requested} shown={day.b2c.shown} latestMissing={day.b2c.latestMissing} />}
              {scope !== 'b2c' && <Fallback what="B2B" requested={day.requested} shown={day.b2b.shown} latestMissing={day.b2b.latestMissing} />}
            </div>
          )}
          {tab === 'overview' && <TotalsCards scope={scope} dash={dash} />}
          {tab === 'splits' && <SplitPanel scope={scope} dash={dash} />}
          {tab === 'sku' && <><IssuesPanel scope={scope} dash={dash} openCsv={openCsv} /><SkuDrill scope={scope} dash={dash} /></>}
        </div>
      )}
      {tab === 'trend' && <TrendPanel scope={scope} dash={dash} days={trendDays} onDays={setTrendDays} />}
    </div>
  )
}
