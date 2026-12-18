import { useEffect, useRef, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button, PageTitle, PillToggle, SubTabs } from '../../components/ui'
import { useAuth } from '../../auth/AuthContext'
import { ACCESS } from '../../constants/auth'
import { PATHS } from '../../constants/pages'
import { downloadInputsBook, getDay, getRun, type CsvTarget } from '../../api/intransit'
import { INPUTS_BOOK, INTRANSIT_POLL_MS, INTRANSIT_REPORT_PARAM, INTRANSIT_REPORTS, INTRANSIT_TABS, INTRANSIT_TEXT, type IntransitReport, type IntransitTab } from '../../constants/intransit'
import { istDay } from '../../lib/time'
import CsvViewer from './CsvViewer'
import DayRibbon from './intransit/DayRibbon'
import DailyRun from './intransit/DailyRun'
import FacilityCheckBanner from './intransit/FacilityCheckBanner'
import HistoryTab from './intransit/HistoryTab'
import MastersTab from './intransit/MastersTab'
import QcReport from './intransit/QcReport'
import RunAlerts, { useRunAlerts } from './intransit/RunAlerts'
import { NoticeBar, type Notice, type OpenCsv } from './intransit/shared'
import { errorText } from '../../lib/friendlyError'

/*
 * In-transit Stock (Demand Planning, user 2026-10-15 / 19): one day at a time.
 *   Daily run  the day's to-do list: masters, the day's files (uploaded or fetched), build; then the day's report.
 *   History    every build and fetch.
 *   Masters    the 11 masters, their versions.
 * The day ribbon on top picks the day (today by default) and shows the last two weeks: files in, report built.
 * Everything for the day comes from one call (GET /intransit/day), re-read every few seconds while something runs.
 * B2C | B2B (2026-12-02, ?report=b2b): the quick-commerce report has its own day, files and builds (intransit/QcReport).
 * Dashboard: moved to Demand Planning > Analytics (2026-12-16); ?report=dashboard opens it (or is dropped without access).
 */

export default function IntransitStock() {
  const qc = useQueryClient()
  const { accessFor } = useAuth()
  const canEdit = accessFor(PATHS.INTRANSIT_STOCK) === ACCESS.EDITOR
  const canSeeAnalytics = accessFor(PATHS.PLANNING_ANALYTICS) !== ACCESS.NONE
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [date, setDate] = useState(() => istDay(new Date()))
  const [tab, setTab] = useState<IntransitTab>('run')
  const [notice, setNotice] = useState<Notice>(null)
  const [viewing, setViewing] = useState<{ target: CsvTarget; subtitle?: string } | null>(null)
  const openCsv: OpenCsv = (target, subtitle) => setViewing({ target, subtitle })
  const onNotice = (tone: 'ok' | 'warn', text: string) => setNotice({ tone, text })

  // the mail's link to a build's input files (?run=<id>&get=inputs, 2026-11-02): downloaded once, then the link is cleared
  const [params, setParams] = useSearchParams()
  const asked = params.get(INTRANSIT_REPORT_PARAM)
  const report: IntransitReport = asked === 'b2b' ? 'b2b' : 'b2c'
  const setReport = (r: IntransitReport) => {
    setNotice(null)
    setParams(r === 'b2c' ? {} : { [INTRANSIT_REPORT_PARAM]: r }, { replace: true })
  }
  // the old Dashboard pill's link (?report=dashboard): open Planning Analytics, or drop it without access
  useEffect(() => {
    if (pathname !== PATHS.INTRANSIT_STOCK || asked !== 'dashboard') return
    if (canSeeAnalytics) void navigate(PATHS.PLANNING_ANALYTICS, { replace: true })
    else setParams({}, { replace: true })
  }, [asked, pathname, canSeeAnalytics, navigate, setParams])
  const linkRun = params.get(INPUTS_BOOK.PARAM_GET) === INPUTS_BOOK.GET_VALUE ? params.get(INPUTS_BOOK.PARAM_RUN) : null
  useEffect(() => {
    if (!linkRun) return
    setParams({}, { replace: true })
    onNotice('ok', INPUTS_BOOK.DOWNLOADING(linkRun))
    void getRun(linkRun)
      .then((r) => {
        if (r.report?.state === 'expired') throw new Error(`it was kept until ${r.report.expiresOn} (90 days)`)
        return downloadInputsBook(r.id, r.asOf)
      })
      .then(() => setNotice(null))
      .catch((err: unknown) => onNotice('warn', INPUTS_BOOK.GONE(linkRun, errorText(err))))
  }, [linkRun])

  const day = useQuery({
    queryKey: ['intransit', 'day', date],
    queryFn: ({ signal }) => getDay(date, signal),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.running.length ? INTRANSIT_POLL_MS : false),
    enabled: report === 'b2c',
  })
  const plan = day.data
  // a build or fetch that ends badly pops up (with its log) instead of passing unnoticed
  const { alerts, dismiss } = useRunAlerts(plan?.running ?? [])

  // When a build or fetch ends, the files and figures changed: reload the runs and Inventory Calculation too.
  const activeIds = (plan?.running ?? []).map((r) => r.id).join(',')
  const prevActive = useRef(activeIds)
  useEffect(() => {
    if (prevActive.current && prevActive.current !== activeIds) {
      void qc.invalidateQueries({ queryKey: ['intransit', 'runs'] })
      void qc.invalidateQueries({ queryKey: ['intransit', 'inventory'] })
      void qc.invalidateQueries({ queryKey: ['intransit', 'run'] })
    }
    prevActive.current = activeIds
  }, [activeIds, qc])

  return (
    <div className="space-y-5">
      <PageTitle title={INTRANSIT_TEXT.TITLE} sub={INTRANSIT_TEXT.SUB}
        right={<>
          <PillToggle value={report} onChange={setReport} options={INTRANSIT_REPORTS.map((r) => ({ key: r.key, label: r.label }))} />
          {canSeeAnalytics && <Button variant="ghost" onClick={() => void navigate(PATHS.PLANNING_ANALYTICS)}>{INTRANSIT_TEXT.DASHBOARD_LINK}</Button>}
        </>} />
      {report === 'b2b' && (
        <>
          <NoticeBar notice={notice} onClose={() => setNotice(null)} />
          <QcReport canEdit={canEdit} onNotice={onNotice} />
        </>
      )}
      {report === 'b2c' && <>
      <FacilityCheckBanner canEdit={canEdit} />
      {plan && <DayRibbon days={plan.days} date={date} today={plan.today} onPick={(d) => { setDate(d); setNotice(null) }} />}
      <SubTabs value={tab} onChange={(t) => { setTab(t); setNotice(null) }} tabs={INTRANSIT_TABS.map((t) => ({ key: t.key, label: t.label }))} />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />

      {day.isError && !plan && (
        <div className="flex items-center justify-between gap-3 rounded-[var(--radius)] border border-crit/30 bg-crit-soft px-4 py-3 text-[13px] text-crit">
          <span>Could not load {date}: {day.error.message}</span>
          <Button onClick={() => void day.refetch()}>Try again</Button>
        </div>
      )}
      {day.isPending && <div className="rounded-[var(--radius)] border border-line bg-surface px-4 py-10 text-center text-[13px] text-ink-600">Loading…</div>}

      {plan && tab === 'run' && (
        <div className={day.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}>
          <DailyRun plan={plan} canEdit={canEdit} onNotice={onNotice} openCsv={openCsv} onManageMasters={() => setTab('masters')} />
        </div>
      )}
      {tab === 'history' && <HistoryTab canEdit={canEdit} onNotice={onNotice} openCsv={openCsv} />}
      {plan && tab === 'masters' && <MastersTab plan={plan} canEdit={canEdit} onNotice={onNotice} openCsv={openCsv} />}
      </>}

      <RunAlerts alerts={alerts} onClose={dismiss} onNotice={onNotice} />
      {viewing && <CsvViewer target={viewing.target} subtitle={viewing.subtitle} onClose={() => setViewing(null)} />}
    </div>
  )
}
