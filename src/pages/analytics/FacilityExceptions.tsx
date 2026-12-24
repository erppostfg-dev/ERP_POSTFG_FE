import { useQuery } from '@tanstack/react-query'
import { Warehouse } from 'lucide-react'
import { getFacilityExceptions } from '../../api/analytics'
import { Card } from '../../components/ui'
import { ErrorNote } from '../../components/ErrorNote'
import { FACILITY_EXCEPTIONS_TEXT as T } from '../../constants/analytics'
import { Loading } from './shared'

/*
 * Analytics > Insights: facility exceptions (PRD piece 5, 2026-12-24): POs shipped from another warehouse than their
 * location's master one, for the period picked: by week, channel, reason, person, move, and the locations that keep
 * needing it (a master to fix).
 */

function Top({ title, rows }: { title: string; rows: { key: string; count: number; label?: string }[] }) {
  return (
    <div className="rounded-[var(--radius)] bg-alt/50 p-3">
      <div className="mb-1 text-[12px] font-semibold text-ink-900">{title}</div>
      {rows.length ? (
        <ul className="space-y-0.5 text-[12px]">
          {rows.slice(0, 6).map((r) => <li key={r.key} className="flex justify-between gap-2"><span className="truncate text-ink-600">{r.label ?? r.key}</span><span className="font-mono text-ink-900">{r.count}</span></li>)}
        </ul>
      ) : <div className="text-[12px] text-ink-400">{T.NONE}</div>}
    </div>
  )
}

export function FacilityExceptions({ from, to }: { from: string; to: string }) {
  const q = useQuery({ queryKey: ['analytics', 'facility-exceptions', from, to], queryFn: ({ signal }) => getFacilityExceptions(from, to, signal) })
  const d = q.data
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-start gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-full bg-warn-soft text-warn"><Warehouse className="size-4" /></div>
        <div>
          <div className="text-[14px] font-semibold text-ink-900">{T.TITLE}</div>
          <p className="text-[12.5px] text-ink-600">{d ? T.SUB(d.total, d.masterUpdated) : T.SUB_EMPTY}</p>
        </div>
      </div>
      {q.error ? <ErrorNote error={q.error} /> : !d ? <Loading /> : !d.total ? <div className="text-[12.5px] text-ink-400">{T.NONE_PERIOD}</div> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Top title={T.REPEAT} rows={d.repeatLocations} />
          <Top title={T.BY_CHANNEL} rows={d.byChannel} />
          <Top title={T.BY_REASON} rows={d.byReason} />
          <Top title={T.BY_MOVE} rows={d.byMove} />
          <Top title={T.BY_PERSON} rows={d.byPerson} />
          <Top title={T.BY_WEEK} rows={d.byWeek} />
        </div>
      )}
    </Card>
  )
}
