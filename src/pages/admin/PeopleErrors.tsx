import { Fragment, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, ClipboardCopy, Search, UserRound } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Badge } from '../../components/ui'
import { ErrorNote } from '../../components/ErrorNote'
import { getMonitorPeople, getMonitorPerson, type PersonRow, type TimelineLine } from '../../api/admin'
import { PEOPLE_TEXT as T, type MonitorWindow } from '../../constants/admin'
import { istDateTime } from '../../lib/time'
import { copyText } from '../../lib/clipboard'
import { RequestLog } from './RequestLog'

/*
 * Admin > Monitor > People & Errors (2026-12-01, user: "see the logs and errors of each user and filter them; when someone
 * says they got an error, see their logs"). Developers only, from CloudWatch (logs kept 30 days):
 *   - one row per person active in the window: requests, errors they saw, server errors, browser errors, slow, last error;
 *   - a row opens that person's timeline (what they did, newest first; background polling hidden unless it failed);
 *   - a line opens every log line of that request; "Copy for Claude" copies a short summary to paste into the chat.
 */

const who = (p: { name: string | null; email: string | null; userId?: number; id?: number }) => p.name || p.email || `#${p.userId ?? p.id}`
const tone = (n: number): 'crit' | 'neutral' => (n > 0 ? 'crit' : 'neutral')

/** The short text a developer pastes to Claude: who, when, what failed, request ids. */
const summaryOf = (p: PersonRow, win: string, lines: TimelineLine[]) => {
  const bad = lines.filter((l) => !l.ok).slice(0, 20)
  return [
    `POST_FG user ${who(p)} (id ${p.userId}), window ${win}: ${p.requests} requests, ${p.errors} errors seen, ${p.serverErrors} server errors, ${p.browserErrors} browser errors, ${p.slow} slow.`,
    ...bad.map((l) => `- ${istDateTime(l.t)} | ${l.page || '-'} | ${[l.method, l.path].filter(Boolean).join(' ') || l.code} | ${l.status ?? ''} | ${l.errorCode} | ${l.error || l.msg} | requestId ${l.requestId || '-'}`),
  ].join('\n')
}

function Timeline({ p, win }: { p: PersonRow; win: MonitorWindow }) {
  const [errorsOnly, setErrorsOnly] = useState(false)
  const [quiet, setQuiet] = useState(true)
  const [open, setOpen] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const q = useQuery({
    queryKey: ['admin', 'monitor', 'person', p.userId, win, errorsOnly, quiet],
    queryFn: ({ signal }) => getMonitorPerson(p.userId, win, { errorsOnly, quiet }, signal),
    staleTime: 60_000,
  })
  const lines = q.data?.lines.data ?? []
  const copy = async () => { setCopied(await copyText(summaryOf(p, win, lines))); setTimeout(() => setCopied(false), 2000) }
  return (
    <div className="space-y-2 bg-alt/60 px-4 py-3 text-[12px]">
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={errorsOnly} onChange={(e) => setErrorsOnly(e.target.checked)} />{T.ERRORS_ONLY}</label>
        <label className="inline-flex items-center gap-1.5" title={T.POLLING_HINT}><input type="checkbox" checked={!quiet} onChange={(e) => setQuiet(!e.target.checked)} />{T.SHOW_POLLING}</label>
        <button type="button" onClick={() => void copy()} disabled={!lines.length} className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 font-semibold text-ink-800 disabled:opacity-40" title={T.COPY_HINT}>
          <ClipboardCopy className="size-3.5" />{copied ? T.COPIED : T.COPY}
        </button>
      </div>
      {q.isError ? <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
        : !q.data ? <p className="text-ink-400">{T.LOADING}</p>
          : !q.data.lines.ok ? <p className="text-warn">{q.data.lines.error}</p>
            : !lines.length ? <p className="text-ink-400">{T.NO_LINES}</p> : (
              <div className="max-h-[420px] overflow-auto rounded-md border border-line bg-surface">
                <table className="w-full text-left text-[11.5px]">
                  <thead className="sticky top-0 bg-alt text-ink-500"><tr>{T.LINE_COLS.map((c) => <th key={c} className="px-2 py-1.5 font-semibold">{c}</th>)}</tr></thead>
                  <tbody>
                    {lines.map((l, i) => {
                      const key = `${l.t}-${i}`
                      return (
                        <Fragment key={key}>
                          <tr onClick={() => l.requestId && setOpen(open === key ? null : key)} className={`border-t border-line ${l.ok ? '' : 'bg-crit-soft/40'} ${l.requestId ? 'cursor-pointer hover:bg-alt' : ''}`}>
                            <td className="whitespace-nowrap px-2 py-1 text-ink-500">{istDateTime(l.t)}</td>
                            <td className="px-2 py-1">{l.ok ? <Badge tone="ok">{T.OK}</Badge> : <Badge tone="crit">{l.kind === 'browser' ? T.BROWSER : T.ERROR}</Badge>}</td>
                            <td className="max-w-[180px] truncate px-2 py-1 text-ink-600" title={l.page}>{l.page || '—'}</td>
                            <td className="max-w-[320px] truncate px-2 py-1 font-mono" title={`${l.method} ${l.path}`}>{[l.method, l.path].filter(Boolean).join(' ') || l.code}</td>
                            <td className="px-2 py-1 font-mono">{l.status ?? ''}</td>
                            <td className="px-2 py-1 tnum">{l.ms ?? ''}</td>
                            <td className="max-w-[360px] px-2 py-1">{l.errorCode && <span className="font-mono text-crit">{l.errorCode}</span>} <span className="text-ink-700">{l.error || (l.ok ? '' : l.msg)}</span></td>
                          </tr>
                          {open === key && l.requestId && <tr><td colSpan={7} className="p-2"><RequestLog id={l.requestId} /></td></tr>}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
    </div>
  )
}

export function PeopleErrors({ win }: { win: MonitorWindow }) {
  const [text, setText] = useState('')
  const [withErrors, setWithErrors] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const q = useQuery({ queryKey: ['admin', 'monitor', 'people', win], queryFn: ({ signal }) => getMonitorPeople(win, signal), refetchInterval: 5 * 60_000, staleTime: 60_000 })
  const rows = useMemo(() => {
    const t = text.trim().toLowerCase()
    return (q.data?.people.data ?? []).filter((p) => (!withErrors || p.errors + p.browserErrors > 0)
      && (!t || [p.name, p.email, String(p.userId), p.lastError?.code, p.lastError?.page].some((v) => (v ?? '').toLowerCase().includes(t))))
  }, [q.data, text, withErrors])
  return (
    <section className="space-y-3 rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <UserRound className="size-4 text-primary" />
        <div><div className="font-semibold text-ink-900">{T.TITLE}</div><div className="text-[12px] text-ink-500">{T.SUB}</div></div>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <label className="flex h-8 items-center gap-2 rounded-[var(--radius)] border border-line px-2.5">
            <Search className="size-3.5 text-ink-400" />
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={T.SEARCH} className="w-56 bg-transparent text-[12.5px] outline-none" />
          </label>
          <label className="inline-flex items-center gap-1.5 text-[12.5px]"><input type="checkbox" checked={withErrors} onChange={(e) => setWithErrors(e.target.checked)} />{T.WITH_ERRORS}</label>
        </div>
      </div>
      {q.isError ? <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
        : !q.data ? <p className="text-[12px] text-ink-400">{T.LOADING}</p>
          : !q.data.people.ok ? <p className="text-[12px] text-warn">{q.data.people.error}</p>
            : !rows.length ? <p className="text-[12px] text-ink-400">{T.NONE}</p> : (
              <div className="overflow-auto rounded-md border border-line">
                <table className="w-full text-left text-[12.5px]">
                  <thead className="bg-alt text-[11.5px] text-ink-500"><tr>{T.COLS.map((c) => <th key={c} className="px-3 py-2 font-semibold">{c}</th>)}</tr></thead>
                  <tbody>
                    {rows.map((p) => (
                      <Fragment key={p.userId}>
                        <tr onClick={() => setOpen(open === p.userId ? null : p.userId)} className="cursor-pointer border-t border-line hover:bg-alt">
                          <td className="px-3 py-2">
                            <span className="inline-flex items-center gap-1.5">{open === p.userId ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                              <span className="font-medium text-ink-900">{who(p)}</span></span>
                            {p.name && p.email && <div className="pl-5 text-[11px] text-ink-400">{p.email}</div>}
                          </td>
                          <td className="px-3 py-2 tnum">{p.requests}</td>
                          <td className="px-3 py-2"><Badge tone={tone(p.errors)}>{p.errors}</Badge></td>
                          <td className="px-3 py-2"><Badge tone={tone(p.serverErrors)}>{p.serverErrors}</Badge></td>
                          <td className="px-3 py-2"><Badge tone={tone(p.browserErrors)}>{p.browserErrors}</Badge></td>
                          <td className="px-3 py-2 tnum">{p.slow}</td>
                          <td className="max-w-[340px] px-3 py-2">
                            {p.lastError ? (
                              <span className="text-[12px]"><span className="font-mono text-crit">{p.lastError.code}</span> <span className="text-ink-600">{p.lastError.error}</span>
                                <div className="text-[11px] text-ink-400">{istDateTime(p.lastError.at)} · {p.lastError.page || p.lastError.path}</div></span>
                            ) : <span className="text-ink-400">—</span>}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-[12px] text-ink-500">{istDateTime(p.lastSeen)}</td>
                        </tr>
                        {open === p.userId && <tr><td colSpan={8} className="p-0"><Timeline p={p} win={win} /></td></tr>}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
    </section>
  )
}
