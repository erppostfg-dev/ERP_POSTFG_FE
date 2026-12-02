import { useQuery } from '@tanstack/react-query'
import { ErrorNote } from '../../components/ErrorNote'
import { getRequestLines } from '../../api/admin'
import { MONITOR_TEXT as T } from '../../constants/admin'
import { istDateTime } from '../../lib/time'

/* Every log line of one request / job, oldest first (Admin > Monitor: Errors and People & Errors). */
const hhmm = (iso: string) => istDateTime(iso).slice(11)

export function RequestLog({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['admin', 'monitor', 'request', id], queryFn: ({ signal }) => getRequestLines(id, signal), staleTime: 60_000 })
  if (q.isError) return <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
  if (!q.data) return <p className="text-[12px] text-ink-400">{T.LOADING}</p>
  if (!q.data.lines.length) return <p className="text-[12px] text-ink-400">{T.DETAIL.LOG_EMPTY}</p>
  return (
    <ol className="max-h-80 space-y-1 overflow-auto rounded-md border border-line bg-alt p-2 font-mono text-[11.5px]">
      {q.data.lines.map((l, i) => (
        <li key={`${l.t}-${i}`} className="break-words">
          <span className="text-ink-400">{hhmm(l.t)}</span>{' '}
          <span className={l.level === 'error' ? 'text-crit' : l.level === 'warn' ? 'text-warn' : 'text-ink-500'}>{l.code}</span>{' '}
          <span className="text-ink-800">{l.msg}</span>
          {l.reason && <div className="pl-14 text-ink-500">{l.reason}</div>}
          {Object.keys(l.fields).length > 0 && <div className="pl-14 text-ink-400">{JSON.stringify(l.fields)}</div>}
        </li>
      ))}
    </ol>
  )
}
