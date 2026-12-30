import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Download, FileUp } from 'lucide-react'
import { ApiError } from '../../api/client'
import { checkManualPos, manualPoFormat, manualPoFormatKey, saveManualPos, type ManualPoBody, type ManualPoCheck, type ManualPoColumn, type ManualPoFormat, type ManualPoPlan } from '../../api/manualPo'
import { useAuth } from '../../auth/AuthContext'
import { FloatingNote } from '../../components/ActionBar'
import { SelectBox } from '../../components/pickers'
import { Badge, Button, Modal } from '../../components/ui'
import { ACCESS } from '../../constants/auth'
import { MANUAL_PO_TEXT as T } from '../../constants/manualPo'
import { PATHS } from '../../constants/pages'
import { downloadExcel, type ExcelRule } from '../../lib/excelExport'
import { errorText } from '../../lib/friendlyError'
import { readManualPoFile } from '../../lib/manualPoFile'

/*
 * PO Overview > Upload PO (2026-12-30): raw material and hand-made POs with the Excel the team uses in PEPIMS. The browser
 * reads the file, the server checks every row (nothing saved), the person picks each PO's warehouse (the file has none)
 * and saves: all POs or none. Only for people who can edit PO Overview; hidden when the admin switch is off.
 */
export function ManualPoUpload() {
  const canEdit = useAuth().accessFor(PATHS.PO_OVERVIEW) === ACCESS.EDITOR
  const fmt = useQuery({ queryKey: manualPoFormatKey, queryFn: ({ signal }) => manualPoFormat(signal), enabled: canEdit })
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState('')
  if (!canEdit || !fmt.data?.enabled) return null
  return (
    <>
      <FloatingNote text={saved} onClose={() => setSaved('')} />
      <Button variant="primary" icon={<FileUp className="size-4" />} onClick={() => { setSaved(''); setOpen(true) }}>{T.OPEN}</Button>
      {open && <UploadDialog fmt={fmt.data} onClose={() => setOpen(false)} onSaved={(m) => { setSaved(m); setOpen(false) }} />}
    </>
  )
}

/** Excel's own day number of a date (what a date cell holds). */
const excelDay = (ms: number) => Math.floor(ms / 86_400_000) + 25_569
/** The template refuses a wrong date / number as it is typed (a date typed as text too); the server checks again. */
const templateRules = (fmt: ManualPoFormat): ExcelRule[] => fmt.columns.flatMap((c, col): ExcelRule[] => {
  const base = { col, title: c.label, prompt: c.help }
  if (c.key === 'poDate') return [{ ...base, type: 'whole', min: excelDay(Date.now()) - 365, max: excelDay(Date.now()) + 365, error: T.DATE_ERROR }]
  if (c.key === 'qty') return [{ ...base, type: 'whole', min: 1, max: 10_000_000 }]
  if (c.key === 'gmv' || c.key === 'poValue') return [{ ...base, type: 'decimal', min: 0.01, max: 1_000_000_000 }]
  return [{ ...base, type: 'textLength', max: 255 }]
})

function UploadDialog({ fmt, onClose, onSaved }: { fmt: ManualPoFormat; onClose: () => void; onSaved: (message: string) => void }) {
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<Omit<ManualPoBody, 'facilities'> | null>(null)
  const [plan, setPlan] = useState<ManualPoCheck | null>(null)
  const [facilities, setFacilities] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<'' | 'template' | 'check' | 'save'>('')
  const [error, setError] = useState('')

  const run = async (kind: 'template' | 'check' | 'save', fn: () => Promise<void>) => {
    setBusy(kind); setError('')
    try { await fn() } catch (e) {
      // a refused save answers with the plan: its problems are shown on the POs
      if (e instanceof ApiError && e.details && typeof e.details === 'object' && 'pos' in e.details) setPlan(e.details as ManualPoCheck)
      setError(e instanceof ApiError || !(e instanceof Error) ? errorText(e) : e.message)
    } finally { setBusy('') }
  }
  const template = () => run('template', () => downloadExcel(T.TEMPLATE_FILE, [
    { name: T.SHEET_FILL, header: fmt.columns.map((c) => c.label), rows: [], rules: templateRules(fmt), ruleRows: fmt.maxRows, dateCols: fmt.columns.flatMap((c, i) => (c.key === 'poDate' ? [i] : [])) },
    { name: T.SHEET_HOW, header: ['Column', 'How to fill', 'Example'], rows: fmt.columns.map((c) => [c.label, c.help, c.example]) },
  ]))
  const pick = (f: File | undefined) => {
    if (input.current) input.current.value = ''
    if (!f) return
    setPlan(null); setFile(null); setFacilities({})
    void run('check', async () => {
      if (!/\.(xlsx|xls|csv)$/i.test(f.name)) throw new Error(T.NOT_EXCEL(f.name))
      const { rows, missing } = await readManualPoFile(await f.arrayBuffer(), fmt.columns)
      if (missing.length) throw new Error(T.MISSING_COLUMNS(missing))
      if (!rows.length) throw new Error(T.NO_ROWS)
      setPlan(await checkManualPos({ fileName: f.name, rows, facilities: {} }))
      setFile({ fileName: f.name, rows })
    })
  }
  const save = () => run('save', async () => {
    if (!file) return
    const r = await saveManualPos({ ...file, facilities })
    // both lists and the filter choices show the new POs at once
    void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('po-overview') })
    onSaved(T.SAVED(r.pos.length))
  })

  const pos = plan?.pos ?? []
  const clean = !!plan && !plan.counts.withErrors
  const noWarehouse = pos.filter((p) => !facilities[p.key]).length
  return (
    <Modal open wide onClose={() => { if (busy !== 'save') onClose() }} title={T.TITLE} sub={T.DIALOG_SUB}
      footer={(close) => (
        <>
          {clean && noWarehouse > 0 && <span className="mr-auto text-[12.5px] text-warn">{T.PICK_ALL_FIRST(noWarehouse)}</span>}
          <Button variant="ghost" onClick={close} disabled={busy === 'save'}>{T.CANCEL}</Button>
          <Button variant="primary" onClick={() => void save()} disabled={!clean || noWarehouse > 0 || !!busy}>{busy === 'save' ? T.SAVING : T.SAVE(pos.length)}</Button>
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
        {plan && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
              <span className="font-semibold text-ink-900">{T.SUMMARY(plan.counts.pos, plan.counts.lines)}</span>
              <span className={clean ? 'text-ok' : 'text-crit'}>{clean ? T.CLEAN : T.ERRORS(plan.counts.withErrors)}</span>
              {clean && pos.length > 1 && (
                <span className="ml-auto flex items-center gap-2">
                  <span className="text-ink-600">{T.ALL_WAREHOUSES}</span>
                  <span className="w-[220px]"><SelectBox value="" options={fmt.facilities} placeholder={T.PICK_WAREHOUSE} allowEmpty={false} onChange={(v) => setFacilities(Object.fromEntries(pos.map((p) => [p.key, v])))} /></span>
                </span>
              )}
            </div>
            {pos.map((p) => (
              <PoCard key={p.key} po={p} columns={fmt.columns.filter((c) => LINE_COLUMNS.has(c.key))} facility={facilities[p.key] ?? ''} options={clean ? fmt.facilities : null} onFacility={(v) => setFacilities((cur) => ({ ...cur, [p.key]: v }))} />
            ))}
          </>
        )}
      </div>
    </Modal>
  )
}

/** The file's columns shown per line (the others are the PO's own facts), in the file's order. */
const LINE_COLUMNS = new Set(['srNo', 'productName', 'skuCode', 'labelCode', 'qty', 'gmv', 'poValue'])
const NUMBERS = new Set(['qty', 'gmv', 'poValue'])

/** One PO of the file: its facts, warehouse, problems, then its lines. */
function PoCard({ po, columns, facility, options, onFacility }: { po: ManualPoPlan; columns: ManualPoColumn[]; facility: string; options: string[] | null; onFacility: (v: string) => void }) {
  const money = (n: number) => `₹${n.toLocaleString('en-IN')}`
  const td = 'border-t border-line px-2 py-1 text-[12px]'
  return (
    <div className={`rounded-[var(--radius)] border ${po.errors.length ? 'border-crit/50' : 'border-line'}`}>
      <div className="flex flex-wrap items-center gap-3 px-3 py-2">
        <div className="min-w-[220px] flex-1">
          <div className="font-mono text-[13px] font-semibold text-ink-900">{po.poNumber || '—'}</div>
          <div className="text-[12px] text-ink-600">{[po.platform, po.location, po.poDate].filter(Boolean).join(' · ')}</div>
        </div>
        {po.group && <Badge tone="info">{po.group}</Badge>}
        <div className="tnum text-[12px] text-ink-600">{T.LINES(po.lines.length)} · {po.totals.qty.toLocaleString('en-IN')} {T.UNITS} · {money(po.totals.poValue)}</div>
        {options && <div className="w-[220px]" title={T.WAREHOUSE}><SelectBox value={facility} options={options} placeholder={T.PICK_WAREHOUSE} allowEmpty={false} onChange={onFacility} /></div>}
      </div>
      {po.errors.length > 0 && <ul className="border-t border-line bg-crit-soft px-3 py-2 text-[12px] text-crit">{po.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
      {po.warnings.length > 0 && <ul className="border-t border-line bg-warn-soft px-3 py-2 text-[12px] text-warn">{po.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
      <div className="max-h-[220px] overflow-auto">
        <table className="min-w-full">
          <thead><tr>{columns.map((c) => <th key={c.key} className={`px-2 py-1 text-[11px] font-semibold text-ink-600 ${NUMBERS.has(c.key) ? 'text-right' : 'text-left'}`}>{c.label}</th>)}</tr></thead>
          <tbody>
            {po.lines.map((l) => (
              <tr key={l.row}>
                <td className={`${td} text-ink-400`}>{l.srNo}</td>
                <td className={td}>{l.productName}</td>
                <td className={`${td} font-mono`}>{l.skuCode}</td>
                <td className={`${td} font-mono text-ink-600`}>{l.labelCode}</td>
                <td className={`${td} tnum text-right`}>{l.qty.toLocaleString('en-IN')}</td>
                <td className={`${td} tnum text-right`}>{money(l.gmv)}</td>
                <td className={`${td} tnum text-right`}>{money(l.poValue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
