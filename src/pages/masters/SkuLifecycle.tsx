import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Loader2 } from 'lucide-react'
import { discontinuedOrders, setSkuLifecycle, type DiscontinuedOrderRow } from '../../api/masters'
import { LIFECYCLE_TEXT, SKU_LIFECYCLE } from '../../constants/masters'
import { Button, Modal } from '../../components/ui'
import { inputCls } from '../../components/kit'
import { errorText } from '../../lib/friendlyError'

/*
 * Continue / Discontinued (owner, 2026-12-17): a label on the shared SKU list, set from either ERP; nothing is blocked
 * (a discontinued SKU stays active; switching a SKU off is what blocks POs and inwarding). The report lists discontinued
 * SKUs still on channel POs (POST_FG GET /masters/pep-skus/discontinued-orders).
 */

/** Confirm a change of one SKU's status. */
export function LifecycleDialog({ id, code, name, current, onClose, onDone }: {
  id: string; code: string; name: string; current: string; onClose: () => void; onDone: (message: string) => void
}) {
  const next = current === SKU_LIFECYCLE.DISCONTINUED ? SKU_LIFECYCLE.CONTINUE : SKU_LIFECYCLE.DISCONTINUED
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    setBusy(true)
    setError('')
    try {
      await setSkuLifecycle(id, next)
      onDone(`${code} is now ${LIFECYCLE_TEXT.LABEL[next]}`)
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} title={`Mark ${code} as ${LIFECYCLE_TEXT.LABEL[next]}?`} sub={name}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : `Mark ${LIFECYCLE_TEXT.LABEL[next]}`}</Button></>}>
      <p className="text-[13px] text-ink-600">{LIFECYCLE_TEXT.EFFECT}</p>
      {error && <p className="mt-2 text-[12.5px] text-crit">{error}</p>}
    </Modal>
  )
}

const csvCell = (v: string | number | null) => {
  const s = v === null ? '' : String(v)
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const COLS: [string, keyof DiscontinuedOrderRow][] = [
  ['PEP code', 'pepCode'], ['Product', 'productName'], ['Brand', 'brand'], ['Category', 'category'], ['Subcategory', 'subcategory'], ['POs', 'pos'],
  ['Channels', 'channels'], ['Units ordered', 'orderedUnits'], ['Value ordered (₹)', 'orderedValue'], ['Units dispatched', 'dispatchedUnits'],
  ['Units open', 'openUnits'], ['Last PO date', 'lastPoDate'],
]
const download = (rows: DiscontinuedOrderRow[], from: string, to: string) => {
  const text = [COLS.map(([l]) => l), ...rows.map((r) => COLS.map(([, k]) => r[k]))].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  a.download = `discontinued-skus-on-pos${from ? `-${from}` : ''}${to ? `-to-${to}` : ''}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}
const num = (v: number) => v.toLocaleString('en-IN')

/** Discontinued SKUs on channel POs, by PO date. */
export function DiscontinuedOrdersDialog({ onClose }: { onClose: () => void }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const q = useQuery({ queryKey: ['masters', 'discontinued-orders', from, to], queryFn: ({ signal }) => discontinuedOrders(from, to, signal) })
  const rows = q.data?.rows ?? []
  const total = rows.reduce((s, r) => ({ ordered: s.ordered + r.orderedUnits, value: s.value + r.orderedValue, open: s.open + r.openUnits }), { ordered: 0, value: 0, open: 0 })
  return (
    <Modal open wide onClose={onClose} title="Discontinued SKUs on channel POs" sub={LIFECYCLE_TEXT.REPORT_SUB}
      footer={<><Button icon={<Download className="size-3.5" />} disabled={!rows.length} onClick={() => download(rows, from, to)}>Download CSV</Button><Button variant="primary" onClick={onClose}>Close</Button></>}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-3 text-[12.5px]">
          <label className="flex flex-col gap-1">PO date from<input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="flex flex-col gap-1">to<input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} /></label>
          {rows.length > 0 && <span className="ml-auto text-ink-600">{rows.length} SKU(s) · {num(total.ordered)} units ordered · ₹{num(Math.round(total.value))} · {num(total.open)} units open</span>}
        </div>
        {q.isPending ? <div className="flex items-center gap-2 text-[12.5px] text-ink-600"><Loader2 className="size-3.5 animate-spin" /> Loading…</div>
          : q.error ? <p className="text-[12.5px] text-crit">{errorText(q.error)}</p>
            : !rows.length ? <p className="text-[12.5px] text-ink-600">{LIFECYCLE_TEXT.REPORT_EMPTY}</p>
              : (
                <div className="max-h-[60vh] overflow-auto rounded-[var(--radius)] border border-line">
                  <table className="w-full text-[12.5px]">
                    <thead className="sticky top-0 bg-canvas text-left text-[11px] uppercase tracking-wide text-ink-400">
                      <tr>{COLS.map(([l]) => <th key={l} className="px-3 py-2">{l}</th>)}</tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {rows.map((r) => (
                        <tr key={r.pepCode}>
                          {COLS.map(([l, k]) => <td key={l} className={`px-3 py-1.5 ${typeof r[k] === 'number' ? 'tnum text-right' : ''} ${k === 'pepCode' ? 'font-mono' : ''}`}>{typeof r[k] === 'number' ? num(r[k]) : (r[k] ?? '—')}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
      </div>
    </Modal>
  )
}
