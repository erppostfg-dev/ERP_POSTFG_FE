import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { ApiError } from '../../api/client'
import { getHeadOffice, saveHeadOffice, type BulkHeadOffice } from '../../api/bulkOrders'
import { BULK_LIMIT, BULK_TEXT } from '../../constants/bulkOrders'
import { ErrorNote } from '../../components/ErrorNote'
import { readableProblem } from '../../lib/bulkErrors'

const input = 'w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] outline-none focus:border-primary'
type Row = { key: number; id?: string } & Record<'label' | 'receiverName' | 'receiverPhone' | 'line' | 'city' | 'state' | 'pincode', string>
let nextKey = 1
const rowOf = (h?: BulkHeadOffice): Row => ({
  key: nextKey++, id: h?.id, label: h?.label ?? '', receiverName: h?.receiverName ?? '', receiverPhone: h?.receiverPhone ?? '',
  line: h?.line ?? '', city: h?.city ?? '', state: h?.state ?? '', pincode: h?.pincode ?? '',
})

/*
 * Head office addresses (2026-11-25 one default; 2026-11-30 a LIST, user: "Head office = locked address only, from the
 * setting; they can pick; several addresses in the setting"): Head office orders pick one of these and cannot type their
 * own. The whole list is saved together; a problem shows under its field (addresses[i].<field> from the server).
 */
function HeadOfficeList({ saved }: { saved: BulkHeadOffice[] }) {
  const qc = useQueryClient()
  const [rows, setRows] = useState<Row[]>(() => (saved.length ? saved.map(rowOf) : [rowOf()]))
  const [done, setDone] = useState(false)
  const save = useMutation({
    mutationFn: () => saveHeadOffice({
      addresses: rows.map((r) => ({ id: r.id, label: r.label, receiverName: r.receiverName, receiverPhone: r.receiverPhone, address: { line: r.line, city: r.city, state: r.state, pincode: r.pincode } })),
    }),
    onSuccess: (h) => {
      qc.setQueryData(['bulk', 'head-office'], h)
      void qc.invalidateQueries({ queryKey: ['bulk', 'form-meta'] })
      setRows(h.addresses.length ? h.addresses.map(rowOf) : [rowOf()])
      setDone(true)
    },
  })
  const details = save.error instanceof ApiError && Array.isArray(save.error.details) ? (save.error.details as { field?: string; message: string }[]) : []
  /** The problem of row i's field, in people's words (without the "Address 1 · ..." part: it is under that box). */
  const bad = (i: number, k: string) => {
    const d = details.find((x) => x.field === `addresses[${i}].${k}`)
    return d ? readableProblem({ field: k, message: d.message.replace(`addresses[${i}].`, '') }).replace(/^[^:]+: /, '') : undefined
  }
  const set = (key: number, patch: Partial<Row>) => { setDone(false); setRows((xs) => xs.map((r) => (r.key === key ? { ...r, ...patch } : r))) }
  const field = (r: Row, i: number, k: keyof Omit<Row, 'key' | 'id'>, label: string, errKey: string, wide = false) => (
    <label className={`block ${wide ? 'md:col-span-2' : ''}`}>
      <span className="mb-1 block text-[12px] font-medium text-ink-600">{label}<span className="ml-0.5 text-ink-400">*</span></span>
      <input className={`${input} ${bad(i, errKey) ? 'border-crit' : ''}`} value={r[k]} onChange={(e) => set(r.key, { [k]: e.target.value })} />
      {bad(i, errKey) && <span className="pf-fade-in mt-0.5 block text-[11.5px] text-crit">{bad(i, errKey)}</span>}
    </label>
  )
  const listProblem = details.find((d) => d.field === 'addresses')
  return (
    <>
      {rows.map((r, i) => (
        <div key={r.key} className="pf-fade-in mt-3 max-w-3xl rounded-md border border-line p-3">
          <div className="mb-2 flex items-center gap-2">
            <span className="text-[12.5px] font-semibold text-ink-900">{BULK_TEXT.HO_ADDRESS_N(i + 1)}</span>
            <button type="button" onClick={() => { setDone(false); setRows((xs) => (xs.length > 1 ? xs.filter((x) => x.key !== r.key) : [rowOf()])) }}
              title={BULK_TEXT.HO_REMOVE} className="ml-auto rounded p-1 text-ink-400 hover:text-crit"><Trash2 className="size-4" /></button>
          </div>
          <div className="grid gap-2.5 md:grid-cols-2">
            {field(r, i, 'label', BULK_TEXT.HO_LABEL, 'label', true)}
            {field(r, i, 'receiverName', BULK_TEXT.RECEIVER_NAME, 'receiverName')}
            {field(r, i, 'receiverPhone', BULK_TEXT.RECEIVER_PHONE, 'receiverPhone')}
            {field(r, i, 'line', BULK_TEXT.ADDRESS_LINE, 'address.line', true)}
            {field(r, i, 'city', BULK_TEXT.CITY, 'address.city')}
            {field(r, i, 'state', BULK_TEXT.STATE, 'address.state')}
            {field(r, i, 'pincode', BULK_TEXT.PINCODE, 'address.pincode')}
          </div>
        </div>
      ))}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={rows.length >= BULK_LIMIT.HEAD_OFFICES_MAX} onClick={() => { setDone(false); setRows((xs) => [...xs, rowOf()]) }}
          className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-line px-3 py-1.5 text-[12px] font-semibold text-primary hover:bg-primary-soft/50 disabled:opacity-40"><Plus className="size-4" />{BULK_TEXT.HO_ADD}</button>
        <button type="button" disabled={save.isPending} onClick={() => save.mutate()} className="rounded-md bg-primary px-3 py-1.5 text-[12.5px] font-medium text-white disabled:opacity-50">{save.isPending ? BULK_TEXT.HO_SAVING : BULK_TEXT.HO_SAVE}</button>
        {done && <span className="pf-fade-in text-[12px] text-ok">{BULK_TEXT.HO_SAVED}</span>}
        {listProblem && <span className="text-[12px] text-crit">{readableProblem(listProblem)}</span>}
        {save.error && !details.length && <ErrorNote inline error={save.error} />}
      </div>
    </>
  )
}

export function BulkHeadOfficeCard() {
  const q = useQuery({ queryKey: ['bulk', 'head-office'], queryFn: getHeadOffice })
  return (
    <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <Building2 className="mt-0.5 size-5 shrink-0 text-primary" />
      <div className="flex-1">
        <div className="text-[14px] font-semibold text-ink-900">{BULK_TEXT.HO_TITLE}</div>
        <p className="mt-1 max-w-3xl text-[12.5px] text-ink-600">{BULK_TEXT.HO_SUB}</p>
        {q.data && !q.data.addresses.length && <p className="mt-1 text-[12px] text-warn">{BULK_TEXT.HO_NOT_SET}</p>}
        {q.isSuccess && <HeadOfficeList saved={q.data.addresses} />}
        <ErrorNote inline error={q.error} className="mt-1" />
      </div>
    </div>
  )
}
