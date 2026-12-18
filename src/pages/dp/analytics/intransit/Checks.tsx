import { FileText } from 'lucide-react'
import { Badge, Button, Td, Th } from '../../../../components/ui'
import type { DashDayB2b, DashDayB2c } from '../../../../api/intransit'
import { DASH_ISSUE_SHEETS, DASH_TEXT, QC_PORTAL_NAME, QC_PORTAL_STATUS_TEXT, type DashScope } from '../../../../constants/intransit'
import { PA_KIND_COLOR } from '../../../../constants/planningAnalytics'
import { dayLabel, type OpenCsv } from '../../intransit/shared'
import { n } from './format'
import { Block, Note } from './parts'
import { sheetName, type Dashboard } from './useDashboard'

/*
 * Checks (moved from the In-transit Dashboard's Issues to Planning Analytics' Overview 2026-12-16; first 2026-12-13): the shown builds' issue sheets with their row counts (sheetRows), opened in the table
 * viewer (B2C always; B2B only when the build saved that sheet - new builds), the inputs that were not the day's own
 * copy, the portal robots (B2B) and the builds' warnings.
 */

function IssueTable({ sheets, rows, canOpen, onOpen }: { sheets: readonly string[]; rows: Record<string, number>; canOpen: (s: string) => boolean; onOpen: (s: string) => void }) {
  const list = sheets.filter((s) => (rows[s] ?? 0) > 0)
  if (!list.length) return <Note>{DASH_TEXT.ISSUES_NONE}</Note>
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead><tr><Th>{DASH_TEXT.ISSUES}</Th><Th right>Rows</Th><Th right>{''}</Th></tr></thead>
        <tbody>
          {list.map((s) => (
            <tr key={s} className="border-t border-line">
              <Td className="font-medium">{s}</Td>
              <Td right mono>{n(rows[s] ?? 0)}</Td>
              <Td right>
                {canOpen(s)
                  ? <Button variant="ghost" icon={<FileText className="size-3.5" />} onClick={() => onOpen(s)}>{DASH_TEXT.OPEN}</Button>
                  : <span className="text-[11.5px] text-ink-400">{DASH_TEXT.OPEN_LATER}</span>}
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const Warnings = ({ list }: { list: string[] }) => (list.length ? (
  <div>
    <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-500">{DASH_TEXT.WARNINGS}</div>
    <ul className="list-disc space-y-0.5 pl-5 text-[12.5px] text-warn">{list.map((w) => <li key={w}>{w}</li>)}</ul>
  </div>
) : null)

function B2cIssues({ b2c, openCsv }: { b2c: DashDayB2c; openCsv: OpenCsv }) {
  const shown = b2c.shown
  if (!shown) return <Note>{DASH_TEXT.NONE('B2C')}</Note>
  const earlier = b2c.inputsEarlier ?? []
  const fetched = b2c.fetchedErrors ?? []
  return (
    <Block title="B2C" color={PA_KIND_COLOR.b2c} sub={`report #${shown.runId} of ${dayLabel(shown.day)}`}>
      <IssueTable sheets={DASH_ISSUE_SHEETS.b2c} rows={b2c.sheetRows ?? {}} canOpen={() => true}
        onOpen={(s) => openCsv({ kind: 'sheet', runId: shown.runId, name: s }, `B2C report #${shown.runId}`)} />
      <div>
        <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-500">{DASH_TEXT.STALE}</div>
        {earlier.length + fetched.length === 0 ? <div className="text-[12.5px] text-ink-600">{DASH_TEXT.STALE_NONE}</div> : (
          <ul className="space-y-0.5 text-[12.5px] text-ink-600">
            {earlier.map((e) => <li key={e.name}><span className="font-medium text-ink-900">{e.name}</span>: copy of {dayLabel(e.date)}</li>)}
            {fetched.map((f) => <li key={f.source}><span className="font-medium text-ink-900">{f.source}</span> fetch: <span className="text-crit">{f.error}</span></li>)}
          </ul>
        )}
      </div>
      <Warnings list={b2c.warnings ?? []} />
    </Block>
  )
}

function B2bIssues({ b2b, openCsv }: { b2b: DashDayB2b; openCsv: OpenCsv }) {
  const shown = b2b.shown
  if (!shown) return <Note>{DASH_TEXT.NONE('B2B')}</Note>
  const saved = new Set((b2b.files ?? []).map(sheetName))
  const stale = (b2b.inputsUsed ?? []).filter((u) => u.from === 'earlier' || u.from === 'missing')
  const portals = b2b.portals ?? []
  return (
    <Block title="B2B (quick-commerce)" color={PA_KIND_COLOR.b2b} sub={`report #${shown.runId} of ${dayLabel(shown.day)}`}>
      <IssueTable sheets={DASH_ISSUE_SHEETS.b2b} rows={b2b.sheetRows ?? {}} canOpen={(s) => saved.has(s)}
        onOpen={(s) => openCsv({ kind: 'sheet', runId: shown.runId, name: s }, `B2B report #${shown.runId}`)} />
      <div>
        <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-500">{DASH_TEXT.STALE}</div>
        {!stale.length ? <div className="text-[12.5px] text-ink-600">{DASH_TEXT.STALE_NONE}</div> : (
          <ul className="space-y-0.5 text-[12.5px] text-ink-600">
            {stale.map((u) => <li key={u.name}><span className="font-medium text-ink-900">{u.name}</span>: {u.from === 'missing' ? 'none' : `copy of ${u.day ? dayLabel(u.day) : 'an earlier day'}`}</li>)}
          </ul>
        )}
      </div>
      {portals.length > 0 && (
        <div>
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-500">{DASH_TEXT.PORTALS}</div>
          <div className="flex flex-wrap gap-2">
            {portals.map((p) => {
              const st = QC_PORTAL_STATUS_TEXT[p.status] ?? { label: p.status, tone: 'neutral' as const }
              return <span key={`${p.portal}${p.report}`} className="inline-flex items-center gap-1.5 text-[12.5px]">{QC_PORTAL_NAME[p.portal] ?? p.portal}{p.report ? ` ${p.report.toUpperCase()}` : ''} <Badge tone={st.tone}>{st.label}</Badge></span>
            })}
          </div>
        </div>
      )}
      <Warnings list={b2b.warnings ?? []} />
    </Block>
  )
}

export default function Checks({ scope, dash, openCsv }: { scope: DashScope; dash: Dashboard; openCsv: OpenCsv }) {
  const day = dash.day.data
  if (!day) return null
  return (
    <div className="space-y-4">
      {scope !== 'b2b' && <B2cIssues b2c={day.b2c} openCsv={openCsv} />}
      {scope !== 'b2c' && <B2bIssues b2b={day.b2b} openCsv={openCsv} />}
    </div>
  )
}
