import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { getOpwStockStatus, listOpwStock, refreshOpwStock, type OpwStockList, type OpwStockRow } from '../../api/poWorking'
import { useAuth } from '../../auth/AuthContext'
import { Badge, Button, PillToggle } from '../../components/ui'
import { DataGrid, inputCls } from '../../components/kit'
import { ACCESS } from '../../constants/auth'
import { PATHS } from '../../constants/pages'
import { OPW_EDIT_ROLES, OPW_STOCK_TEXT as T } from '../../constants/poWorking'
import { errorText } from '../../lib/friendlyError'
import type { ColKind } from '../../lib/ops'

/*
 * Open PO Working > Daily stock (2026-12-07, step 2): what the engine will allocate from. Read only: the mother
 * warehouses' stock per SKU from Uniware's daily files (backend opw-stock.ts), split by shelf life left at the data day
 * (fresh = the B2B minimum setting), with what was left out and why, and the snapshot's putaway / in transfer / open
 * purchase / open sale. Editors may load the newest files now; the server also does it every hour.
 */

const STATUS_KEY = ['po-working', 'stock-status']
const PAGE = 500
type Only = '' | 'leftOut' | 'short'

const fmtAt = (v: string | null | undefined) => (v ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')
const n = (v: number) => v.toLocaleString('en-IN')

export default function OpwStock() {
  const auth = useAuth()
  const canEdit = (auth.status === 'signedIn' && auth.user.roles.some((r) => OPW_EDIT_ROLES.includes(r))) || auth.accessFor(PATHS.PO_WORKING) === ACCESS.EDITOR
  const qc = useQueryClient()
  const [warehouse, setWarehouse] = useState('')
  const [only, setOnly] = useState<Only>('')
  const [q, setQ] = useState('')
  const [pages, setPages] = useState(1)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  const status = useQuery({ queryKey: STATUS_KEY, queryFn: ({ signal }) => getOpwStockStatus(signal) })
  const filters = { warehouse, only, q: q.trim() }
  const list = useQuery({
    queryKey: ['po-working', 'stock', filters, pages, status.data?.current?.id ?? null, status.data?.freshMonths ?? null],
    queryFn: async ({ signal }) => {
      let first: OpwStockList | null = null
      const rows: OpwStockRow[] = []
      for (let p = 1; p <= pages; p++) {
        const r = await listOpwStock({ ...filters, page: String(p), size: String(PAGE) }, signal)
        first ??= r
        rows.push(...r.rows)
        if (rows.length >= r.total) break
      }
      return { ...first!, rows }
    },
    placeholderData: (prev) => prev,
  })

  const refresh = async () => {
    setBusy(true); setNote('')
    try {
      const r = await refreshOpwStock()
      setNote(T.REFRESHED(r.dataDay))
    } catch (e) { setNote(errorText(e)) } finally {
      setBusy(false)
      void qc.invalidateQueries({ queryKey: STATUS_KEY })
      void qc.invalidateQueries({ queryKey: ['po-working', 'stock'] })
    }
  }

  const s = status.data
  const fm = s?.freshMonths ?? 18
  const sm = s?.shortMonths ?? 6
  const cols = useMemo<[string, keyof OpwStockRow, ColKind][]>(() => [
    ['Warehouse', 'warehouse', 'mono'], ['SKU', 'skuCode', 'mono'], ['Product', 'productName', 'text'],
    ['Usable', 'usable', 'num'], [T.FRESH(fm), 'fresh', 'num'], [T.AGED(sm, fm), 'aged', 'num'], [T.SHORT(sm), 'short', 'num'],
    ['Expired', 'expired', 'num'], ['No expiry', 'noExpiry', 'num'], ['Blocked in Uniware', 'blocked', 'num'],
    ['Left out', 'leftOut', 'num'], ['Bad', 'bad', 'num'], ['QC rejected', 'qcRejected', 'num'], ['Allocation off', 'allocationOff', 'num'], ['Sync off', 'syncOff', 'num'],
    ['Putaway pending', 'putawayPending', 'num'], ['In transfer', 'inTransfer', 'num'], ['Open purchase', 'openPurchase', 'num'], ['Open sale', 'openSale', 'num'],
  ], [fm, sm])

  const data = list.data
  const noStock = (s?.current?.counts?.warehousesWithoutStock as string[] | undefined) ?? []
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold text-ink-900">
            Daily stock {s?.current?.dataDay && <span className="ml-2 align-middle"><Badge tone="info">{T.AS_OF(s.current.dataDay)}</Badge></span>}
          </div>
          <div className="text-[12px] text-ink-600">{T.SUB}</div>
          {s?.current && <div className="mt-0.5 text-[11.5px] text-ink-400">Loaded {fmtAt(s.current.finishedAt)} · {s.current.trigger} · checked every {s.checkMinutes} min on the server</div>}
        </div>
        {canEdit && <Button icon={<RefreshCw className={`size-3.5 ${busy ? 'animate-spin' : ''}`} />} disabled={busy} onClick={() => void refresh()}>{busy ? T.REFRESHING : T.REFRESH}</Button>}
      </div>
      {note && <div className="text-[12.5px] text-ink-600">{note}</div>}
      {status.error && <div className="text-[12.5px] text-crit">{errorText(status.error)}</div>}
      {s?.lastAttempt?.status === 'failed' && (
        <div className="flex items-start gap-2 rounded-[var(--radius)] border border-warn/40 bg-warn-soft px-3 py-2 text-[12.5px]">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn" /> {T.FAILED(s.lastAttempt.error ?? '')}
        </div>
      )}
      {s && !s.current && <div className="text-[13px] text-ink-600">{T.NONE}</div>}

      {data && data.warehouses.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {data.warehouses.map((w) => (
            <button key={w.code} type="button" onClick={() => { setWarehouse(warehouse === w.code ? '' : w.code); setPages(1) }}
              className={`rounded-[var(--radius)] border px-3 py-2 text-left text-[12px] ${warehouse === w.code ? 'border-primary bg-primary/5' : 'border-line bg-surface hover:border-primary/60'}`}>
              <div className="font-mono text-[12px] font-semibold text-ink-900">{w.code}</div>
              <div className="text-ink-600 tnum">{n(w.usable)} usable · {n(w.fresh)} fresh</div>
              <div className="text-ink-400 tnum">{w.skus} SKUs · {n(w.leftOut)} left out</div>
            </button>
          ))}
        </div>
      )}
      {noStock.length > 0 && <div className="text-[12px] text-ink-400">{T.NO_STOCK_WAREHOUSES(noStock.join(', '))}</div>}

      {s?.current && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <select value={warehouse} onChange={(e) => { setWarehouse(e.target.value); setPages(1) }} className={`${inputCls} w-48`}>
              <option value="">{T.ALL_WAREHOUSES}</option>
              {(data?.warehouses ?? []).map((w) => <option key={w.code} value={w.code}>{w.code}</option>)}
            </select>
            <PillToggle value={only} onChange={(v) => { setOnly(v); setPages(1) }} options={[{ key: '', label: T.ONLY_ALL }, { key: 'short', label: T.ONLY_SHORT }, { key: 'leftOut', label: T.ONLY_LEFT_OUT }]} />
            <input value={q} onChange={(e) => { setQ(e.target.value); setPages(1) }} placeholder={T.SEARCH} className={`${inputCls} w-56`} />
            <span className="text-[11.5px] text-ink-400" title={T.LEFT_OUT_HELP}>{T.LEFT_OUT_HELP}</span>
          </div>
          {list.error ? <div className="text-[12.5px] text-crit">{errorText(list.error)}</div> : (
            <DataGrid<OpwStockRow> pageSizeKey="opw-stock" maxPageSize={PAGE} cols={cols} rows={data?.rows ?? []} sticky={2}
              rowKey={(r) => `${r.warehouse}:${r.skuCode}`} totalRows={data?.total} onNeedRows={(c) => setPages(Math.ceil(c / PAGE))} />
          )}
        </>
      )}
    </div>
  )
}
