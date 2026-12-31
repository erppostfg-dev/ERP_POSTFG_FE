import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Download, FileUp } from 'lucide-react'
import { ApiError } from '../../api/client'
import { checkPartialPicklists, savePartialPicklists, type PicklistBody, type PicklistCheck, type PicklistRow } from '../../api/partialPicklists'
import { FloatingNote } from '../../components/ActionBar'
import { Button, Modal } from '../../components/ui'
import { PARTIAL_PICKLISTS_COLUMNS as COLUMNS, PARTIAL_PICKLISTS_OPTIONAL, PARTIAL_PICKLISTS_TEXT as T } from '../../constants/partialPicklists'
import { downloadExcel } from '../../lib/excelExport'
import { errorText } from '../../lib/friendlyError'
import { readManualPoFile } from '../../lib/manualPoFile'

/*
 * PO Overview > Warehouse tab > Upload partial picklists (2026-12-31, PM): PO Number + Pick List No (+ UID) mark those POs
 * "PKV… / PP", as the warehouse team did in PEPIMS. The server checks every row first; good rows are saved, the others stay
 * on screen with why.
 */
export function PartialPicklistUpload() {
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState('')
  return (
    <>
      <FloatingNote text={saved} onClose={() => setSaved('')} />
      <Button variant="default" icon={<FileUp className="size-4" />} onClick={() => { setSaved(''); setOpen(true) }}>{T.OPEN}</Button>
      {open && <UploadDialog onClose={() => setOpen(false)} onSaved={(m) => { setSaved(m); setOpen(false) }} />}
    </>
  )
}

function UploadDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (message: string) => void }) {
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<PicklistBody | null>(null)
  const [plan, setPlan] = useState<PicklistCheck | null>(null)
  const [busy, setBusy] = useState<'' | 'template' | 'check' | 'save'>('')
  const [error, setError] = useState('')
  const [partly, setPartly] = useState('')

  const run = async (kind: 'template' | 'check' | 'save', fn: () => Promise<void>) => {
    setBusy(kind); setError('')
    try { await fn() } catch (e) { setError(e instanceof ApiError || !(e instanceof Error) ? errorText(e) : e.message) } finally { setBusy('') }
  }
  const template = () => run('template', () => downloadExcel(T.TEMPLATE_FILE, [
    { name: T.SHEET_FILL, header: COLUMNS.map((c) => c.label), rows: [] },
    { name: T.SHEET_HOW, header: ['Column', 'How to fill', 'Example'], rows: COLUMNS.map((c) => [c.label, c.help, c.example]) },
  ]))
  const pick = (f: File | undefined) => {
    if (input.current) input.current.value = ''
    if (!f) return
    setPlan(null); setFile(null); setPartly('')
    void run('check', async () => {
      if (!/\.(xlsx|xls|csv)$/i.test(f.name)) throw new Error(T.NOT_EXCEL(f.name))
      const { rows, missing } = await readManualPoFile(await f.arrayBuffer(), COLUMNS)
      const needed = missing.filter((c) => !PARTIAL_PICKLISTS_OPTIONAL.includes(c))
      if (needed.length) throw new Error(T.MISSING_COLUMNS(needed))
      if (!rows.length) throw new Error(T.NO_ROWS)
      const body = { fileName: f.name, rows }
      setPlan(await checkPartialPicklists(body))
      setFile(body)
    })
  }
  const save = () => run('save', async () => {
    if (!file || !plan) return
    const seen = Object.fromEntries(plan.rows.flatMap((r) => (r.status === 'change' && r.uid ? [[r.uid, r.from]] : [])))
    const r = await savePartialPicklists({ ...file, seen })
    void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('po-overview') })
    if (!r.counts.errors) { onSaved(T.SAVED(r.saved)); return }
    // the wrong rows stay on screen; the file is done, so Save is off until another one is chosen
    setPlan({ ...r, rows: r.rows.filter((x) => x.status === 'error') }); setFile(null)
    setPartly(T.SAVED_SOME(r.saved, r.counts.errors))
  })

  const toSave = file && plan ? plan.counts.change : 0
  return (
    <Modal open wide onClose={() => { if (busy !== 'save') onClose() }} title={T.TITLE} sub={T.SUB}
      footer={(close) => (
        <>
          <Button variant="ghost" onClick={close} disabled={busy === 'save'}>{T.CLOSE}</Button>
          <Button variant="primary" onClick={() => void save()} disabled={!toSave || !!busy}>{busy === 'save' ? T.SAVING : T.SAVE(toSave)}</Button>
        </>
      )}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="default" onClick={() => void template()} disabled={!!busy}><Download className="size-4" />{T.TEMPLATE}</Button>
          <Button variant={plan ? 'default' : 'primary'} onClick={() => input.current?.click()} disabled={!!busy}><FileUp className="size-4" />{busy === 'check' ? T.CHECKING : plan ? T.PICK_AGAIN : T.PICK}</Button>
          <input ref={input} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          {plan && <span className="truncate font-mono text-[12px] text-ink-600">{plan.fileName}</span>}
        </div>
        {error && <div className="pf-tab-in flex items-start gap-2 rounded-[var(--radius)] bg-crit-soft px-3 py-2 text-[12.5px] text-crit"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{error}</div>}
        {partly && <div className="rounded-[var(--radius)] bg-warn-soft px-3 py-2 text-[12.5px] text-warn">{partly}</div>}
        {plan && (
          <>
            {file && (
              <div className="flex flex-wrap items-center gap-3 text-[12.5px]">
                <span className="font-semibold text-ink-900">{T.SUMMARY(plan.counts.change, plan.counts.same)}</span>
                {plan.counts.errors > 0 && <span className="text-crit">{T.ERRORS(plan.counts.errors)}</span>}
              </div>
            )}
            {file && plan.counts.unmarked > 0 && <div className="rounded-[var(--radius)] bg-warn-soft px-3 py-2 text-[12.5px] text-warn">{T.UNMARKED(plan.counts.unmarked)}</div>}
            <PlanTable rows={plan.rows} />
          </>
        )}
      </div>
    </Modal>
  )
}

const RANK = { error: 0, change: 1, same: 2 } as const

/** Every row of the file, the ones with problems first. */
function PlanTable({ rows }: { rows: PicklistRow[] }) {
  const td = 'border-t border-line px-2 py-1 text-[12px]'
  return (
    <div className="max-h-[380px] overflow-auto rounded-[var(--radius)] border border-line">
      <table className="min-w-full">
        <thead><tr>{T.HEAD.map((h) => <th key={h} className="sticky top-0 bg-surface px-2 py-1 text-left text-[11px] font-semibold text-ink-600">{h}</th>)}</tr></thead>
        <tbody>
          {[...rows].sort((a, b) => RANK[a.status] - RANK[b.status] || a.row - b.row).map((r) => (
            <tr key={r.row} className={r.status === 'error' ? 'bg-crit-soft' : ''}>
              <td className={`${td} tnum text-ink-400`}>{r.row}</td>
              <td className={`${td} font-mono`}>{r.poNumber || T.EMPTY}</td>
              <td className={td}>{r.channel ?? T.EMPTY}</td>
              <td className={td}>{r.facility ?? T.EMPTY}</td>
              <td className={`${td} font-mono text-ink-600`}>{r.from ?? T.EMPTY}</td>
              <td className={`${td} font-mono font-semibold`}>{r.to ?? T.EMPTY}</td>
              <td className={`${td} ${r.status === 'error' ? 'text-crit' : r.status === 'same' ? 'text-ink-600' : 'text-ok'}`}>
                {r.error ?? (r.status === 'same' ? T.SAME : T.WILL_SAVE)}
                {r.note && <div className="text-warn">{r.note}</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
