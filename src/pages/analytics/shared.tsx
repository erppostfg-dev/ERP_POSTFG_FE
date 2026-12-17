import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ChevronRight, Download, Search } from 'lucide-react'
import { ANALYTICS_PAGE_SIZE } from '../../constants/analytics'
import { Col, count, inr, statusTone } from './format'
import { Badge, Button, Card } from '../../components/ui'
import { downloadExcel } from '../../lib/excelExport'

/* Operations Analytics: helpers shared by its tabs (numbers, IST dates, the sortable / searchable table with Excel). */

// ---- table -------------------------------------------------------------------------------------------------------

export function Change({ p }: { p: number | null }) {
  if (p === null) return <span className="text-[12px] text-ink-400">new</span>
  const up = p >= 0
  return (
    <span className={`inline-flex items-center gap-0.5 tnum text-[12px] font-medium ${up ? 'text-ok' : 'text-crit'}`}>
      {up ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}{Math.abs(p).toFixed(1)}%
    </span>
  )
}


export function Table<T>({ cols, rows, rowKey, onRowClick, totals, searchOf, fileName, empty, onDownload, downloadBusy, toolbar }: {
  cols: Col<T>[]; rows: T[]; rowKey: (r: T) => string; onRowClick?: (r: T) => void
  totals?: (string | number | null)[]; searchOf: (r: T) => string; fileName: string; empty: string
  /** Own Excel (e.g. with a Lines sheet from the server) instead of the shown rows. */
  onDownload?: () => void; downloadBusy?: boolean
  /** More controls left of the row count. */
  toolbar?: ReactNode
}) {
  const [sort, setSort] = useState<{ i: number; asc: boolean } | null>(null)
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = needle ? rows.filter((r) => searchOf(r).toLowerCase().includes(needle)) : rows
    if (!sort) return list
    const c = cols[sort.i]
    return [...list].sort((a, b) => {
      const x = c.get(a) ?? ''
      const y = c.get(b) ?? ''
      const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
      return sort.asc ? d : -d
    })
  }, [rows, q, sort, cols, searchOf])
  const pages = Math.max(1, Math.ceil(shown.length / ANALYTICS_PAGE_SIZE))
  const at = Math.min(page, pages - 1)
  const pageRows = shown.slice(at * ANALYTICS_PAGE_SIZE, (at + 1) * ANALYTICS_PAGE_SIZE)
  const right = (c: Col<T>) => c.kind === 'num' || c.kind === 'money'
  const cell = (c: Col<T>, r: T): ReactNode => {
    if (c.render) return c.render(r)
    const v = c.get(r)
    if (v === null || v === '') return <span className="text-ink-400">—</span>
    if (c.kind === 'money') return inr(Number(v))
    if (c.kind === 'num') return count(Number(v))
    if (c.kind === 'mono') return <span className="font-mono text-[12px]">{v}</span>
    if (c.kind === 'status') return <Badge tone={statusTone(String(v))}>{v}</Badge>
    return v
  }
  const download = () => downloadExcel(fileName, [{
    name: 'Data',
    header: cols.map((c) => c.label),
    rows: shown.map((r) => cols.map((c) => {
      const v = c.get(r)
      return v === null || v === Number.POSITIVE_INFINITY ? '' : typeof v === 'number' ? Math.round(v * 100) / 100 : v
    })),
  }])

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <label className="flex h-8 w-64 items-center gap-1.5 rounded-md border border-line bg-surface px-2 text-[12.5px]">
          <Search className="size-3.5 text-ink-400" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} placeholder="Search" className="w-full bg-transparent outline-none" />
        </label>
        <div className="flex items-center gap-2 text-[12px] text-ink-600">
          {toolbar}
          <span className="tnum">{count(shown.length)} rows</span>
          <Button onClick={() => { if (onDownload) onDownload(); else void download() }} disabled={!shown.length || downloadBusy} icon={<Download className="size-3.5" />}>{downloadBusy ? 'Preparing…' : 'Excel'}</Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
        <table className="w-full border-collapse text-[12.5px]">
          <thead className="bg-alt/60">
            <tr>
              {cols.map((c, i) => (
                <th key={c.label} className={`whitespace-nowrap border-b border-line px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink-600 ${right(c) ? 'text-right' : 'text-left'}`}>
                  <button className="inline-flex items-center gap-1 uppercase hover:text-ink-900" onClick={() => setSort((s) => (s?.i === i ? { i, asc: !s.asc } : { i, asc: !right(c) }))}>
                    {c.dot && <span aria-hidden className="pa-dot" style={{ '--a': c.dot } as CSSProperties} />}{c.label}{sort?.i === i && (sort.asc ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => (
              <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={`border-b border-line last:border-0 ${onRowClick ? 'cursor-pointer hover:bg-primary-soft/50' : ''}`}>
                {cols.map((c) => (
                  <td key={c.label} className={`px-3 py-2 text-ink-900 ${right(c) ? 'tnum text-right' : 'max-w-[320px] truncate'}`}>{cell(c, r)}</td>
                ))}
              </tr>
            ))}
            {!pageRows.length && <tr><td colSpan={cols.length} className="px-3 py-8 text-center text-ink-400">{empty}</td></tr>}
          </tbody>
          {totals && pageRows.length > 0 && (
            <tfoot className="bg-alt/60 font-semibold">
              <tr>
                {cols.map((c, i) => (
                  <td key={c.label} className={`border-t border-line px-3 py-2 text-ink-900 ${right(c) ? 'tnum text-right' : ''}`}>
                    {totals[i] === null || totals[i] === undefined ? '' : c.kind === 'money' ? inr(Number(totals[i])) : c.kind === 'num' ? count(Number(totals[i])) : totals[i]}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-2 flex items-center justify-end gap-2 text-[12px] text-ink-600">
          <Button disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</Button>
          <span className="tnum">Page {at + 1} of {pages}</span>
          <Button disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</Button>
        </div>
      )}
    </div>
  )
}

export const Loading = () => <div className="py-10 text-center text-[12.5px] text-ink-400">Loading…</div>
export const Label = ({ children }: { children: ReactNode }) => <span className="mb-1 block text-[10px] text-ink-400">{children}</span>

/** A card with a title, a small grey note and an optional 'View all' link (or other controls: `right`). */
export function Panel({ title, note, onMore, right, children, className = '' }: {
  title: string; note?: string; onMore?: () => void; right?: ReactNode; children: ReactNode; className?: string
}) {
  return (
    <Card className={`min-w-0 p-4 ${className}`}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <div className="text-[13px] font-semibold text-ink-900">{title}</div>
          {note && <div className="text-[11.5px] text-ink-400">{note}</div>}
        </div>
        {onMore && (
          <button type="button" onClick={onMore} className="inline-flex shrink-0 items-center gap-0.5 text-[12px] text-primary hover:underline">
            View all<ChevronRight className="size-3.5" />
          </button>
        )}
        {right}
      </div>
      {children}
    </Card>
  )
}
