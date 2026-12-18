import { useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Download, Search } from 'lucide-react'
import { Badge, Button, Card } from '../../components/ui'
import { ErrorNote } from '../../components/ErrorNote'
import { postLookup } from '../../api/d2cRepunch'
import { REPUNCH_LOOKUP_COLUMNS as COLS, REPUNCH_LOOKUP_UI as U } from '../../constants/d2cRepunch'
import { downloadExcel } from '../../lib/excelExport'
import { count } from '../analytics/format'

/*
 * D2C Repunching > Explorer & Lookup > Order lookup, "many orders at once" (2026-12-17, his bulk lookup + Excel): paste
 * codes, answered from the night copy; ticks ask Uniware for the codes the copy lacks and / or for live phone, name and
 * street. Click a row = that order's whole story. Excel = the table as shown.
 */

const box = 'w-full rounded-md border border-line bg-surface px-2.5 py-1.5 font-mono text-[12.5px] text-ink-900 outline-none focus:border-primary'

export default function BulkLookup({ onOpen }: { onOpen: (code: string) => void }) {
  const [codes, setCodes] = useState('')
  const [fill, setFill] = useState(true)
  const [live, setLive] = useState(false)
  const run = useMutation({ mutationFn: () => postLookup({ codes, live, fillMissing: fill }) })
  const d = run.data
  const lines = useMemo(() => codes.split(/[\r\n,;\t]+/).filter((c) => c.trim()).length, [codes])
  const missing = useMemo(() => new Set([...(d?.notInCopy ?? [])]), [d])
  const notFound = useMemo(() => new Map((d?.notFound ?? []).map((n) => [n.code, n.why])), [d])

  return (
    <Card className="space-y-3 p-4">
      <div className="text-[13px] font-semibold text-ink-900">{U.TITLE}</div>
      <textarea value={codes} onChange={(e) => setCodes(e.target.value)} rows={5} spellCheck={false} placeholder={U.HINT} className={box} />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-ink-700">
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} />{U.FILL}</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />{U.LIVE}</label>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-[11.5px] text-ink-400">{count(lines)} code{lines === 1 ? '' : 's'}</span>
          {d && <Button icon={<Download className="size-3.5" />} onClick={() => void downloadExcel(`D2C repunch lookup ${new Date().toISOString().slice(0, 10)}`, [{
            name: 'Orders', header: COLS.map(([, t]) => t), rows: d.records.map((r) => COLS.map(([k]) => r[k] ?? '')),
          }])}>{U.EXCEL}</Button>}
          <Button variant="primary" icon={<Search className="size-3.5" />} disabled={!lines || run.isPending} onClick={() => run.mutate()}>{run.isPending ? U.GOING : U.GO}</Button>
        </div>
      </div>
      {run.error && <ErrorNote error={run.error} />}
      {d && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-ink-500">
            <span>{U.SOURCE(d.source, d.askedUniware, d.ucCalls)}</span>
            {d.notInCopy.length > 0 && <Badge tone="neutral">not in the copy {d.notInCopy.length}</Badge>}
            {d.notFound.length > 0 && <Badge tone="warn">not found {d.notFound.length}</Badge>}
            {!live && <span>{U.LIVE_ONLY}</span>}
          </div>
          {d.liveError && <div className="text-[12px] text-warn">{d.liveError}</div>}
          <div className="max-h-[480px] overflow-auto rounded-md border border-line">
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-surface"><tr className="text-left text-ink-400">{COLS.map(([k, t]) => <th key={k} className="whitespace-nowrap px-2 py-1.5 font-medium">{t}</th>)}</tr></thead>
              <tbody>{d.records.map((r) => (
                <tr key={r.order_code} onClick={() => onOpen(r.order_code)} className="cursor-pointer border-t border-line hover:bg-primary-soft/40">
                  {COLS.map(([k]) => (
                    <td key={k} className={`whitespace-nowrap px-2 py-1.5 ${k === 'order_code' || k === 'latest_so_code' ? 'font-mono text-ink-900' : 'text-ink-700'}`}>
                      {k === 'is_repunched' && r[k] ? <Badge tone={r[k] === 'YES' ? 'info' : 'neutral'}>{r[k]}</Badge>
                        : k === 'order_code' && notFound.has(r[k]) ? <span title={notFound.get(r[k])}>{r[k]} <span className="text-warn">· {notFound.get(r[k])}</span></span>
                        : k === 'order_code' && missing.has(r[k]) && !notFound.has(r[k]) ? <span>{r[k]} <span className="text-ink-400">· Uniware</span></span>
                        : r[k] || '—'}
                    </td>
                  ))}
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  )
}
