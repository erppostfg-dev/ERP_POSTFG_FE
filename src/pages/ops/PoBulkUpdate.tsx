import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Download, FileUp, TableProperties } from 'lucide-react'
import { ApiError } from '../../api/client'
import { checkBulkUpdate, saveBulkUpdate, type BulkUpdateBody, type BulkUpdateCheck, type BulkUpdateRow } from '../../api/poBulkUpdate'
import { getEditOptions, type ColumnDef, type TeamColumns } from '../../api/poOverview'
import { FloatingNote } from '../../components/ActionBar'
import { Button, Modal } from '../../components/ui'
import { PO_BULK_APPOINTMENT_FIELD, PO_BULK_CODE_FIELD, PO_BULK_DATE_TEXT, PO_BULK_REMARK_COLUMN, PO_BULK_TEXT as T } from '../../constants/poBulkUpdate'
import { downloadExcel } from '../../lib/excelExport'
import { errorText } from '../../lib/friendlyError'
import { readManualPoFile } from '../../lib/manualPoFile'

/*
 * PO Overview > a team's tab > Bulk update (2026-12-31, COPT: appointment and other dates for many POs): a file with PO
 * Number + any of the team's columns. Same rights and checks as saving one PO; the server checks every row first.
 */
export function PoBulkUpdate({ team }: { team: TeamColumns }) {
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState('')
  return (
    <>
      <FloatingNote text={saved} onClose={() => setSaved('')} />
      <Button variant="default" icon={<TableProperties className="size-4" />} onClick={() => { setSaved(''); setOpen(true) }}>{T.OPEN}</Button>
      {open && <Dialog team={team} onClose={() => setOpen(false)} onSaved={(m) => { setSaved(m); setOpen(false) }} />}
    </>
  )
}

/** The code's column may also be named as people say it. */
const col = (key: string, label: string) => ({ key, label, also: key === PO_BULK_CODE_FIELD ? ['Sale Order Code', 'Sale Order No', 'SO Code'] : [], help: '', example: '' })
const isList = (c: ColumnDef) => c.kind === 'status' || c.field === 'statusActive' || /Transporter$/.test(c.field)
const howTo = (c: ColumnDef) =>
  c.field === PO_BULK_CODE_FIELD ? T.HOW_CODE : isList(c) ? T.HOW_LIST : c.kind === 'date' || PO_BULK_DATE_TEXT.includes(c.field) ? T.HOW_DATE : c.kind === 'num' || c.kind === 'money' ? T.HOW_NUMBER : T.HOW_TEXT

function Dialog({ team, onClose, onSaved }: { team: TeamColumns; onClose: () => void; onSaved: (message: string) => void }) {
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<BulkUpdateBody | null>(null)
  const [plan, setPlan] = useState<BulkUpdateCheck | null>(null)
  const [read, setRead] = useState<string[]>([])
  const [busy, setBusy] = useState<'' | 'template' | 'check' | 'save'>('')
  const [error, setError] = useState('')
  const [partly, setPartly] = useState('')

  const own = team.columns.filter((c) => !c.locked)
  const withRemark = own.some((c) => c.field === PO_BULK_APPOINTMENT_FIELD)
  const columns = [col('poNumber', 'PO Number'), col('uid', 'UID'), ...own.flatMap((c) => [col(c.field, c.label), ...(c.field === PO_BULK_APPOINTMENT_FIELD ? [col(PO_BULK_REMARK_COLUMN.key, PO_BULK_REMARK_COLUMN.label)] : [])])]

  const run = async (kind: 'template' | 'check' | 'save', fn: () => Promise<void>) => {
    setBusy(kind); setError('')
    try { await fn() } catch (e) { setError(e instanceof ApiError || !(e instanceof Error) ? errorText(e) : e.message) } finally { setBusy('') }
  }
  const template = () => run('template', async () => {
    // the lists as they are now, next to the sheet to fill
    const o = await getEditOptions()
    const stage = (f: string): string[] => (f === 'statusPlanning' ? o.statuses.planning : f === 'statusWarehouse' ? o.statuses.warehouse : f === 'statusLogistics' ? o.statuses.logistics : f === 'statusActive' ? o.statusActive : o.transporters)
    const lists: [string, string[]][] = own.filter(isList).map((c) => [c.label, stage(c.field)])
    if (withRemark) lists.push([PO_BULK_REMARK_COLUMN.label, o.appointmentRemarks.map((r) => r.remark)])
    const longest = Math.max(0, ...lists.map(([, v]) => v.length))
    await downloadExcel(T.TEMPLATE_FILE(team.key), [
      { name: T.SHEET_FILL, header: columns.map((c) => c.label), rows: [] },
      { name: T.SHEET_HOW, header: [...T.HOW_HEAD], rows: [['PO Number', T.HOW_PO], ['UID', T.HOW_UID], ...own.map((c) => [c.label, howTo(c)]), ...(withRemark ? [[PO_BULK_REMARK_COLUMN.label, T.HOW_REMARK]] : [])] },
      ...(lists.length ? [{ name: T.SHEET_VALUES, header: lists.map(([h]) => h), rows: Array.from({ length: longest }, (_, i) => lists.map(([, v]) => v[i] ?? '')) }] : []),
    ])
  })
  const pick = (f: File | undefined) => {
    if (input.current) input.current.value = ''
    if (!f) return
    setPlan(null); setFile(null); setPartly('')
    void run('check', async () => {
      if (!/\.(xlsx|xls|csv)$/i.test(f.name)) throw new Error(T.NOT_EXCEL(f.name))
      const { rows, missing } = await readManualPoFile(await f.arrayBuffer(), columns)
      if (missing.includes('PO Number')) throw new Error(T.NO_PO)
      const found = columns.map((c) => c.label).filter((l) => !missing.includes(l))
      if (!own.some((c) => found.includes(c.label))) throw new Error(T.NO_COLUMNS)
      if (!rows.length) throw new Error(T.NO_ROWS)
      const body = { fileName: f.name, rows }
      setPlan(await checkBulkUpdate(body))
      setRead(found)
      setFile(body)
    })
  }
  const save = () => run('save', async () => {
    if (!file || !plan) return
    const seen = Object.fromEntries(plan.rows.flatMap((r) => (r.status === 'change' && r.uid ? [[r.uid, Object.fromEntries(r.changes.map((c) => [c.field, c.from]))]] : [])))
    const r = await saveBulkUpdate({ ...file, seen })
    void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('po-overview') })
    if (!r.counts.errors) { onSaved(T.SAVED(r.saved)); return }
    // the wrong rows stay on screen; the file is done, so Save is off until another one is chosen
    setPlan({ ...r, rows: r.rows.filter((x) => x.status === 'error') }); setFile(null)
    setPartly(T.SAVED_SOME(r.saved, r.counts.errors))
  })

  const toSave = file && plan ? plan.counts.change : 0
  return (
    <Modal open wide onClose={() => { if (busy !== 'save') onClose() }} title={T.TITLE(team.label)} sub={T.SUB}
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
              <>
                <p className="text-[12px] text-ink-600">{T.READ(read)}</p>
                <div className="flex flex-wrap items-center gap-3 text-[12.5px]">
                  <span className="font-semibold text-ink-900">{T.SUMMARY(plan.counts.change, plan.counts.same)}</span>
                  {plan.counts.errors > 0 && <span className="text-crit">{T.ERRORS(plan.counts.errors)}</span>}
                </div>
              </>
            )}
            <PlanTable rows={plan.rows} />
          </>
        )}
      </div>
    </Modal>
  )
}

const RANK = { error: 0, change: 1, same: 2 } as const

/** Every row of the file, the ones with problems first. */
function PlanTable({ rows }: { rows: BulkUpdateRow[] }) {
  const td = 'border-t border-line px-2 py-1 align-top text-[12px]'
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
              <td className={td}>
                {!r.changes.length && T.EMPTY}
                {r.changes.map((c) => <div key={c.field}><span className="text-ink-600">{c.label}:</span> {c.from ?? T.BLANK} → <span className="font-semibold">{c.to ?? T.BLANK}</span></div>)}
              </td>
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
