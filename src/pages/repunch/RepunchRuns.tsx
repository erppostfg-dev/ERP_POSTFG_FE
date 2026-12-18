import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Square } from 'lucide-react'
import { Badge, Button, Card, Drawer, PageTitle } from '../../components/ui'
import { ErrorNote } from '../../components/ErrorNote'
import { getRun, getRuns, stopRun, type RunRow } from '../../api/d2cRepunch'
import { REPUNCH_PAGES, REPUNCH_RUN_POLL_MS, REPUNCH_VERDICT_LABEL } from '../../constants/d2cRepunch'
import { Loading } from '../analytics/shared'
import { Empty } from './shared'

/*
 * D2C Repunching > Run Monitor (2026-12-17, port of his run view): every run (ours and the old console's imported ones),
 * newest first, refreshed every few seconds while one is going; click = its orders one by one, the worker's last lines
 * and Stop (stops before the next order).
 */

const LIVE = ['queued', 'running']
const stateTone = (s: string) => (s === 'done' ? 'ok' : s === 'error' ? 'crit' : s === 'stopped' ? 'warn' : 'info')
const outTone = (o: string | null) => (o === 'SUCCESS' ? 'ok' : o === 'FAILED' || o === 'BLOCKED_WAF' ? 'crit' : 'neutral')
const t = (v: string | number | null | undefined) => (v ? String(v).slice(0, 16).replace('T', ' ') : '—')

function Progress({ r }: { r: RunRow }) {
  const pct = r.total ? Math.round((r.done / r.total) * 100) : 0
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-line"><div className="h-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} /></div>
      <span className="tnum text-[11.5px] text-ink-500">{r.done}/{r.total}</span>
    </div>
  )
}

function RunPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['d2c-repunch', 'run', id], queryFn: ({ signal }) => getRun(id, signal),
    refetchInterval: (query) => (query.state.data && LIVE.includes(query.state.data.state) ? REPUNCH_RUN_POLL_MS : false) })
  const stop = useMutation({ mutationFn: () => stopRun(id), onSuccess: () => void qc.invalidateQueries({ queryKey: ['d2c-repunch'] }) })
  const r = q.data
  return (
    <Drawer open onClose={onClose} wide title={<span className="font-mono">{id}</span>} sub={r ? `${r.requested_by ?? ''} · ${t(r.started_at)} · ${r.reason ?? ''}` : undefined}
      footer={r && LIVE.includes(r.state) ? <Button icon={<Square className="size-3.5" />} disabled={stop.isPending || stop.isSuccess} onClick={() => stop.mutate()}>{stop.isSuccess ? 'Stopping…' : 'Stop run'}</Button> : undefined}>
      {q.error ? <ErrorNote error={q.error} /> : !r ? <Loading /> : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={stateTone(r.state)}>{r.state}</Badge><Progress r={r} />
            <Badge tone="ok">created {r.succeeded}</Badge><Badge tone="neutral">skipped {r.skipped}</Badge><Badge tone="crit">failed {r.failed}</Badge>
          </div>
          {r.note && <div className="text-[12px] text-ink-500">{r.note}</div>}
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full text-[12px]">
              <thead><tr className="text-left text-ink-400">{['Order', 'Result', 'New code', 'From → to', 'Why', 'At'].map((h) => <th key={h} className="whitespace-nowrap px-2 py-1.5 font-medium">{h}</th>)}</tr></thead>
              <tbody>{r.attempts.map((a, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="whitespace-nowrap px-2 py-1.5 font-mono text-ink-900">{a.display_order_code}</td>
                  <td className="whitespace-nowrap px-2 py-1.5"><Badge tone={outTone(a.outcome)}>{REPUNCH_VERDICT_LABEL[a.outcome ?? ''] ?? a.outcome}</Badge></td>
                  <td className="whitespace-nowrap px-2 py-1.5 font-mono">{a.new_so_code ?? '—'}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-ink-700">{a.channel_from ? `${a.channel_from} → ${a.channel_to ?? '?'}` : '—'}</td>
                  <td className="px-2 py-1.5 text-ink-500">{a.outcome_detail ?? '—'}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 tnum text-ink-500">{t(a.completed_at)}</td>
                </tr>
              ))}</tbody>
            </table>
            {r.codes.length > r.attempts.length && <div className="border-t border-line px-2 py-1.5 text-[11.5px] text-ink-400">{r.codes.length - r.attempts.length} order(s) not reached yet</div>}
          </div>
          {r.workerLog.length > 0 && (
            <details><summary className="cursor-pointer text-[12px] text-ink-500">Worker log</summary>
              <pre className="mt-2 max-h-60 overflow-auto rounded-md bg-slate-50 p-2 text-[11px] text-ink-700 dark:bg-transparent">{r.workerLog.join('\n')}</pre>
            </details>
          )}
        </div>
      )}
    </Drawer>
  )
}

export default function RepunchRuns() {
  const page = REPUNCH_PAGES.RUNS
  const [open, setOpen] = useState<string | null>(null)
  const q = useQuery({ queryKey: ['d2c-repunch', 'runs'], queryFn: ({ signal }) => getRuns(signal),
    refetchInterval: (query) => (query.state.data?.some((r) => LIVE.includes(r.state)) ? REPUNCH_RUN_POLL_MS : false) })
  return (
    <div className="space-y-4">
      <PageTitle title={page.title} sub={page.sub} />
      <Card className="p-4">
        {q.error ? <ErrorNote error={q.error} /> : !q.data ? <Loading /> : !q.data.length ? <Empty>No repunch runs yet</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead><tr className="text-left text-ink-400">{['Started', 'Run', 'By', 'Reason', 'State', 'Progress', 'Created', 'Skipped', 'Failed', 'From'].map((h) => <th key={h} className="whitespace-nowrap px-2 py-1.5 font-medium">{h}</th>)}</tr></thead>
              <tbody>{q.data.map((r) => (
                <tr key={r.run_id} onClick={() => setOpen(r.run_id)} className="cursor-pointer border-t border-line hover:bg-primary-soft/40">
                  <td className="whitespace-nowrap px-2 py-1.5 tnum">{t(r.started_at)}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 font-mono">{r.run_id}</td>
                  <td className="whitespace-nowrap px-2 py-1.5">{r.requested_by ?? '—'}</td>
                  <td className="whitespace-nowrap px-2 py-1.5">{r.reason ?? '—'}</td>
                  <td className="whitespace-nowrap px-2 py-1.5"><Badge tone={stateTone(r.state)}>{r.state}</Badge></td>
                  <td className="px-2 py-1.5"><Progress r={r} /></td>
                  <td className="tnum px-2 py-1.5 text-ok">{r.succeeded}</td>
                  <td className="tnum px-2 py-1.5">{r.skipped}</td>
                  <td className="tnum px-2 py-1.5 text-crit">{r.failed}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-ink-500">{r.origin === 'console' ? 'Old console' : 'POST FG'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
      {open && <RunPanel key={open} id={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
