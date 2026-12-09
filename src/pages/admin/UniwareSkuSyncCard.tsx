import { useState } from 'react'
import { AlertTriangle, ArrowRight, PackageSearch } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge, Button } from '../../components/ui'
import { getUniwareSkuSync, startUniwareSkuSync, type UniwareSkuSyncMode, type UniwareSkuSyncRun } from '../../api/admin'
import { DATA_SYNC_REFRESH_MS, UNIWARE_SKU_SYNC_TEXT as T } from '../../constants/admin'
import { istDateTime } from '../../lib/time'
import { errorText } from '../../lib/friendlyError'

/*
 * Admin > Data sync: the Uniware SKU sync (2026-12-09). Uniware's Item Master -> PEP SKUs + the shared SKU list, every
 * day at 07:30 IST where it is switched on (backend UNIWARE_SKU_SYNC_*). Shows whether it is on and may write here, the
 * last runs with their counts, and Check now (report only) / Sync now (writes; only where the backend allows it).
 */

const KEY = ['admin', 'data-sync', 'uniware-skus'] as const

function RunRow({ r }: { r: UniwareSkuSyncRun }) {
  const counts = Object.entries(r.summary ?? {}).filter(([k, n]) => T.SUMMARY[k] && n > 0)
  return (
    <li className="space-y-0.5 py-2">
      <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
        {r.status === 'succeeded' ? <Badge tone="ok">OK</Badge> : r.status === 'failed' ? <Badge tone="crit">Failed</Badge> : <Badge tone="info">Running…</Badge>}
        <span className="text-ink-900">{istDateTime(r.startedAt)}</span>
        <span className="text-ink-400">{T.BY(r.triggeredBy)} · {T.MODE[r.mode] ?? r.mode}</span>
      </div>
      {r.error && <p className="text-[12px] text-crit">{r.error}</p>}
      {r.summary && (
        <p className="text-[12px] text-ink-600">
          {counts.length ? counts.map(([k, n]) => `${n.toLocaleString('en-IN')} ${T.SUMMARY[k]}`).join(' · ') : 'nothing changed'}
          {r.summary.items ? <span className="text-ink-400"> (of {r.summary.items.toLocaleString('en-IN')} Uniware items)</span> : null}
        </p>
      )}
    </li>
  )
}

export function UniwareSkuSyncCard() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: KEY, queryFn: ({ signal }) => getUniwareSkuSync(signal), refetchInterval: DATA_SYNC_REFRESH_MS })
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const run = async (mode: UniwareSkuSyncMode) => {
    setBusy(true)
    setNote(null)
    try {
      await startUniwareSkuSync(mode)
      setNote({ tone: 'ok', text: T.STARTED })
    } catch (e) {
      setNote({ tone: 'err', text: errorText(e) })
    } finally {
      setBusy(false)
      void qc.invalidateQueries({ queryKey: KEY })
    }
  }
  const d = q.data
  return (
    <section className="space-y-3 rounded-[var(--radius-card)] border border-line p-4">
      <div className="flex flex-wrap items-center gap-2">
        <PackageSearch className="size-4 text-primary" />
        <h3 className="font-semibold text-ink-900">{T.TITLE}</h3>
        <span className="flex items-center gap-1 text-[12px] text-ink-400">Uniware<ArrowRight className="size-3" />{d?.database ?? '…'}</span>
        {d && <Badge tone={d.enabled ? 'ok' : 'warn'}>{d.enabled ? T.ON : T.OFF}</Badge>}
        {d && <Badge tone="neutral">{T.MODE[d.mode] ?? d.mode}</Badge>}
        {d?.running ? <Badge tone="info">Running…</Badge> : null}
      </div>
      <p className="text-[12.5px] text-ink-600">{T.WHAT}</p>
      {q.isError && <p className="text-[12.5px] text-crit">{errorText(q.error)}</p>}
      {d && (
        <>
          <div className="text-[12px] text-ink-400">{T.NIGHTLY(d.nightly.atIst, d.nightly.timerOn)} · {T.LAST_NIGHT(d.nightly.lastDate)}</div>
          {d.applyBlocked && (
            <div className="flex items-start gap-2 rounded-md bg-warn-soft px-3 py-2 text-[12.5px] text-warn"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{T.APPLY_BLOCKED(d.applyBlocked)}</div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || d.running !== null} onClick={() => void run('report')}>{T.REPORT_BUTTON}</Button>
            <Button icon={<PackageSearch className="size-4" />} disabled={busy || d.running !== null || d.applyBlocked !== null} onClick={() => void run('apply')}>{T.APPLY_BUTTON}</Button>
          </div>
          {note && <p className={`text-[12.5px] ${note.tone === 'ok' ? 'text-ok' : 'text-crit'}`}>{note.text}</p>}
          <div>
            <h4 className="text-[12px] font-semibold text-ink-600">{T.RUNS}</h4>
            {d.runs.length ? <ul className="divide-y divide-line">{d.runs.slice(0, 5).map((r) => <RunRow key={r.id} r={r} />)}</ul> : <p className="text-[12.5px] text-ink-400">{T.NO_RUNS}</p>}
          </div>
        </>
      )}
    </section>
  )
}
