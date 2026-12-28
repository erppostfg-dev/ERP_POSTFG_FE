import { useMemo, useRef, useState } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Download, FileUp, History, Plus, Upload } from 'lucide-react'
import { Link } from 'react-router'
import { ApiError } from '../../api/client'
import {
  addOpwRow, applyOpwBulk, checkOpwBulk, editOpwRow, getOpwEngineStatus, getOpwOptions, getOpwRowHistory, getOpwSettings, getOpwSettingsHistory, listOpwMaster,
  saveOpwSettings, setOpwRowActive, type OpwBulkResult, type OpwHistoryItem, type OpwOptions, type OpwRow, type OpwSettings, type OpwTextSetting, type OpwValue,
} from '../../api/poWorking'
import type { HistoryItem } from '../../api/poOverview'
import { useAuth } from '../../auth/AuthContext'
import { Button, Drawer, Modal, PageTitle } from '../../components/ui'
import { DataGrid, Field, inputCls, textareaCls } from '../../components/kit'
import { ACCESS } from '../../constants/auth'
import { PATHS } from '../../constants/pages'
import {
  OPW_ACTION_LABEL, OPW_FINAL_TEXT, OPW_MASTER, OPW_MASTERS, OPW_MASTERS_PAGE as P, OPW_OPTION_LABEL, OPW_PO_TEXT, OPW_RECO_TEXT, OPW_SOURCE_LABEL, OPW_TEXT as T, OPW_TIE_OPTIONS,
  OPW_TIE_SETTINGS, OPW_VIEW_PARAM,
  opwMasterDef, type OpwField, type OpwMasterDef,
} from '../../constants/poWorking'
import { downloadExcel } from '../../lib/excelExport'
import { errorText } from '../../lib/friendlyError'
import { OPW_KEYS, useCanEditOpwRules } from '../../lib/opwFinal'
import type { ColKind } from '../../lib/ops'
import { useUrlParam } from '../../lib/urlState'
import { OpwMissingDownload } from './OpwMissingDownload'
import { Timeline } from './ShipmentHistory'
import { OpwBadge as Badge, OpwHelp, OpwLoading, OpwNote, OpwSeg, OpwSelect } from './OpwUi'

/*
 * Masters > PO Working Masters + Open PO Working > Settings (one tab there until 2026-12-28; step 1, 2026-12-02): the masters the engine reads (channel rules, warehouses,
 * rate cities, lanes, pincodes, cities, SKU packs) + its settings. List / Add / Edit (with the values seen, so a change made meanwhile is
 * caught: 409) / switch off / History / bulk upload (check, then all or nothing). Editors: admin / developer always,
 * else Editor on Open PO Working (the backend checks the same).
 */

type Row = OpwRow & Record<string, unknown>
const OPTIONS_KEY = ['po-working', 'options']
const listKey = (type: string) => ['po-working', 'master', type]
/** List columns that hold counts. */
const NUM_EXTRA = ['locations', 'lanes', 'pincodes', 'cities']
const str = (v: unknown): string => (v === null || v === undefined ? '' : typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '')
const toHistory = (h: OpwHistoryItem): HistoryItem => ({
  id: h.id, at: h.at, by: h.by, byEmail: h.by, byTeam: null, action: h.action, source: h.source, field: h.field, oldValue: h.oldValue,
  newValue: h.newValue, remark: h.remark, batchId: h.batchId, valueHidden: false,
})

/** Rules the last engine run had no value for: listed once here with the sheet's way the app uses (user 2026-12-08). */
function DefaultedRules() {
  const st = useQuery({ queryKey: OPW_KEYS.ENGINE, queryFn: ({ signal }) => getOpwEngineStatus(signal) })
  const d = Object.entries(st.data?.current?.summary?.defaulted ?? {}).sort((a, b) => b[1] - a[1])
  if (!d.length) return null
  return (
    <OpwNote tone="warn" icon={<AlertTriangle />}>
      <div className="font-semibold">{OPW_PO_TEXT.DEFAULTED_TITLE}</div>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {d.map(([k, n]) => <li key={k}><b>{k}</b>: {OPW_PO_TEXT.DEFAULTED_AS[k] ?? '-'} <span className="text-ink-400">({n.toLocaleString('en-IN')} POs)</span></li>)}
      </ul>
      <div className="mt-1 text-ink-600">{OPW_PO_TEXT.DEFAULTED_HELP}</div>
    </OpwNote>
  )
}

/** Masters > PO Working Masters: the masters the engine reads (moved from Open PO Working 2026-12-28). */
export function PoWorkingMastersPage() {
  const canEdit = useCanEditOpwRules()
  const lists = useQueries({ queries: OPW_MASTERS.map((m) => ({ queryKey: listKey(m.type), queryFn: ({ signal }: { signal: AbortSignal }) => listOpwMaster(m.type, signal) })) })
  const views = OPW_MASTERS.map((m) => ({ key: m.type, label: m.label }))
  const [view, setView] = useUrlParam<string>(PATHS.PO_WORKING_MASTERS, OPW_VIEW_PARAM, (v) => views.some((x) => x.key === v), OPW_MASTER.CHANNEL_RULES)
  const options = useQuery({ queryKey: OPTIONS_KEY, queryFn: ({ signal }) => getOpwOptions(signal) })
  const def = opwMasterDef(view)
  const empty = OPW_MASTERS.filter((_, i) => lists[i].data?.length === 0).map((m) => m.label)
  return (
    <div className="opw space-y-4">
      <PageTitle title={P.TITLE} sub={T.TAB_SUB} />
      {empty.length > 0 && <OpwNote tone="warn" icon={<AlertTriangle />}>{P.EMPTY(empty.join(', '))}</OpwNote>}
      <DefaultedRules />
      <OpwMissingDownload />
      <OpwSeg value={view} onChange={setView} options={views} />
      {!canEdit && <div><Badge tone="neutral">{T.VIEW_ONLY}</Badge></div>}
      {options.error && <div className="text-[12.5px] text-crit">{errorText(options.error)}</div>}
      {def && <MasterView key={def.type} def={def} canEdit={canEdit} options={options.data} />}
    </div>
  )
}

/** Open PO Working > Settings (the masters are on their own page). */
export default function OpwSettingsTab() {
  const canEdit = useCanEditOpwRules()
  const auth = useAuth()
  return (
    <div className="space-y-4">
      {auth.accessFor(PATHS.PO_WORKING_MASTERS) !== ACCESS.NONE && <OpwHelp>{P.MOVED} <Link to={PATHS.PO_WORKING_MASTERS} className="font-semibold underline underline-offset-2">{P.LINK}</Link>.</OpwHelp>}
      {!canEdit && <div><Badge tone="neutral">{T.VIEW_ONLY}</Badge></div>}
      <SettingsView canEdit={canEdit} />
    </div>
  )
}

// ---- one master ----------------------------------------------------------------------------------------------------
/** Also used by the SKU short tab (step 5: virtual stock, SKU remarks); `onChanged` = after any save there. */
export function MasterView({ def, canEdit, options, onChanged, savedNote }: { def: OpwMasterDef; canEdit: boolean; options?: OpwOptions; onChanged?: () => void; savedNote?: string }) {
  const qc = useQueryClient()
  const list = useQuery({ queryKey: listKey(def.type), queryFn: ({ signal }) => listOpwMaster(def.type, signal) })
  const [form, setForm] = useState<{ row: Row | null; preset?: Record<string, string> } | null>(null)
  const [history, setHistory] = useState<Row | null>(null)
  const [bulk, setBulk] = useState(false)
  const [note, setNote] = useState('')
  const [q, setQ] = useState('')
  const reload = () => { void qc.invalidateQueries({ queryKey: listKey(def.type) }); void qc.invalidateQueries({ queryKey: OPTIONS_KEY }); onChanged?.() }
  const saved = (m: string) => setNote(savedNote && m !== T.NOTHING_CHANGED ? savedNote : m)

  const cols = useMemo<[string, string, ColKind][]>(() => [
    ...def.keys.map((k): [string, string, ColKind] => [k.label, k.fileKey, k.pick === 'facility' || k.pick === 'facilityCode' ? 'mono' : 'text']),
    ...(def.extra ?? []).map((x): [string, string, ColKind] => [x.label, x.key, NUM_EXTRA.includes(x.key) ? 'num' : 'text']),
    ...def.fields.map((f): [string, string, ColKind] => [f.label, f.key, f.kind === 'int' ? 'num' : f.kind === 'date' ? 'date' : 'text']),
  ], [def])
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    // Yes / No fields show as Yes / No (the list sends true / false / null)
    const yesNo = def.fields.filter((f) => f.kind === 'yesNo')
    const all = ((list.data ?? []) as Row[]).map((r) => (yesNo.length ? { ...r, ...Object.fromEntries(yesNo.map((f) => [f.key, formValue(f, r[f.key]) || null])) } : r))
    return needle ? all.filter((r) => cols.some(([, k]) => str(r[k]).toLowerCase().includes(needle))) : all
  }, [list.data, q, cols, def.fields])
  const toggle = async (r: Row) => {
    if (r.id === null) return
    try { await setOpwRowActive(def.type, r.id, !r.isActive); saved(T.SAVED); reload() } catch (e) { setNote(errorText(e)) }
  }
  const showCover = def.type === OPW_MASTER.CITIES || def.type === OPW_MASTER.PINCODES
  const cityGaps = def.type === OPW_MASTER.CITIES ? options?.citiesWithoutRateCity ?? [] : []
  // a master with no fields (rate cities) has nothing to edit: switch on / off only
  const editable = canEdit && def.fields.length > 0

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold text-ink-900">{def.label} <span className="ml-1 text-[11.5px] font-normal text-ink-400">filled by {def.owner}</span></div>
          <div className="text-[12px] text-ink-600">{def.sub}</div>
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className={`${inputCls} w-56`} />
        <Button icon={<Upload className="size-3.5" />} onClick={() => setBulk(true)}>{T.BULK}</Button>
        {canEdit && def.type !== OPW_MASTER.CHANNEL_RULES && <Button variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setForm({ row: null })}>{T.ADD(def.label)}</Button>}
      </div>
      {note && <div className="text-[12.5px] text-ink-600">{note}</div>}

      {showCover && options && <div className="text-[12.5px] text-ink-600">{T.COVERAGE(options.coverage)}</div>}
      {cityGaps.length > 0 && (
        <div className="rounded-[var(--radius)] border border-warn/40 bg-warn-soft px-3 py-2 text-[12.5px]">
          <div className="font-medium text-ink-900">{T.CITIES_NO_RATE_CITY(cityGaps.length)}</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {cityGaps.slice(0, 40).map((c) => (
              <button key={c.city} type="button" disabled={!canEdit} onClick={() => setForm({ row: null, preset: { city: c.city } })}
                className="rounded-full border border-line bg-surface px-2 py-0.5 text-[11.5px] hover:border-primary disabled:cursor-default" title={canEdit ? T.ADD_RATE_CITY : undefined}>
                {c.city} <span className="text-ink-400">· {c.locations}</span>
              </button>
            ))}
            {cityGaps.length > 40 && <span className="text-ink-400">+{cityGaps.length - 40} more (bulk upload)</span>}
          </div>
          {(options?.locationsWithoutCity ?? 0) > 0 && <div className="mt-1 text-ink-600">{T.NO_CITY(options!.locationsWithoutCity)}</div>}
        </div>
      )}

      {list.error ? <div className="text-[12.5px] text-crit">{errorText(list.error)}</div> : (
        <DataGrid<Row> pageSizeKey={`opw-${def.type}`} cols={cols} rows={rows} rowKey={(r) => `${str(r.id)}:${def.rowLabel(r)}`}
          onRowClick={editable ? (r) => setForm({ row: r }) : undefined}
          trailing={[{
            label: 'Status',
            render: (r) => (r.id === null ? <Badge tone="warn">{T.NOT_SET}</Badge> : r.isActive ? <Badge tone="ok">On</Badge> : <Badge tone="neutral">Off</Badge>),
          }]}
          rowMenu={(r) => [
            ...(editable ? [{ label: r.id === null ? T.SET : T.EDIT, onClick: () => setForm({ row: r }) }] : []),
            ...(r.id !== null ? [{ label: T.HISTORY, onClick: () => setHistory(r) }] : []),
            ...(canEdit && r.id !== null ? [{ label: r.isActive ? T.SWITCH_OFF : T.SWITCH_ON, onClick: () => void toggle(r) }] : []),
          ]} />
      )}

      {form && <RowForm def={def} row={form.row} preset={form.preset} options={options} onClose={() => setForm(null)} onSaved={(m) => { saved(m); reload() }} onConflict={reload} />}
      {history && history.id !== null && (
        <HistoryDrawer title={def.rowLabel(history)} sub={def.label} labelOf={(f) => def.fields.find((x) => x.key === f)?.label ?? f}
          load={(signal) => getOpwRowHistory(def.type, history.id!, signal)} queryKey={['po-working', 'history', def.type, history.id]} onClose={() => setHistory(null)} />
      )}
      {bulk && <BulkDialog def={def} canEdit={canEdit} options={options} current={(list.data ?? [])} onClose={() => setBulk(false)} onSaved={(m) => { saved(m); reload() }} />}
    </div>
  )
}

// ---- Add / Edit ----------------------------------------------------------------------------------------------------
const fieldValue = (f: OpwField, raw: string): OpwValue => (raw.trim() === '' ? null : f.kind === 'int' ? Number(raw) : f.kind === 'yesNo' ? (raw === 'Yes' ? 1 : 0) : raw.trim())
/** A row value as the form shows it (yesNo: true / false -> Yes / No). */
const formValue = (f: OpwField, v: unknown): string => (f.kind === 'yesNo' ? (v === true || v === 1 || v === 'Yes' ? 'Yes' : v === false || v === 0 || v === 'No' ? 'No' : '') : str(v))

export function RowForm({ def, row, preset, options, onClose, onSaved, onConflict }: {
  def: OpwMasterDef; row: Row | null; preset?: Record<string, string>; options?: OpwOptions; onClose: () => void; onSaved: (m: string) => void; onConflict: () => void
}) {
  // channel rules: every channel is listed, so "Set rule" on a channel with no rule = an Add with its channel
  const adding = !row || row.id === null
  const start = Object.fromEntries(def.fields.map((f) => [f.key, row ? formValue(f, row[f.key]) : '']))
  const [vals, setVals] = useState<Record<string, string>>(start)
  const [keys, setKeys] = useState<Record<string, string>>(() => {
    if (row) return Object.fromEntries(def.keys.map((k) => [k.key, str(row[k.key] ?? row[k.fileKey])]))
    return Object.fromEntries(def.keys.map((k) => [k.key, preset?.[k.key] ?? preset?.[k.fileKey] ?? '']))
  })
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const save = async (close: () => void) => {
    setBusy(true); setError('')
    try {
      if (adding) {
        if (def.type === OPW_MASTER.SKU_PACKS) {
          // the SKU is picked by its PEP code: the bulk route takes codes (one row, same checks)
          await applyOpwBulk(def.type, [{ pepCode: keys.pepCode ?? '', ...vals }], remark || undefined)
        } else {
          const body: Record<string, OpwValue> = { ...Object.fromEntries(def.keys.map((k) => [k.key, keys[k.key] ?? ''])), remark: remark || null }
          for (const f of def.fields) body[f.key] = fieldValue(f, vals[f.key] ?? '')
          await addOpwRow(def.type, body)
        }
        onSaved(T.SAVED); close()
      } else {
        const changes: Record<string, OpwValue> = {}
        const original: Record<string, OpwValue> = {}
        for (const f of def.fields) if ((vals[f.key] ?? '') !== start[f.key]) { changes[f.key] = fieldValue(f, vals[f.key] ?? ''); original[f.key] = fieldValue(f, start[f.key]) }
        if (!Object.keys(changes).length) { onSaved(T.NOTHING_CHANGED); close(); return }
        await editOpwRow(def.type, row.id!, { changes, original, remark: remark || undefined })
        onSaved(T.SAVED); close()
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) { setError(T.CONFLICT); onConflict() } else setError(errorText(e))
    } finally { setBusy(false) }
  }

  const keyInput = (k: OpwMasterDef['keys'][number]) => {
    if (!adding || (row && row.id === null) || preset?.[k.key]) return <div className="flex h-9 items-center font-mono text-[13px] text-ink-900">{row ? str(row[k.fileKey]) : keys[k.key]}</div>
    const set = (v: string) => setKeys({ ...keys, [k.key]: v })
    if (k.pick === 'channel') return <OpwSelect value={String(keys[k.key])} onChange={set} emptyLabel="—" options={(options?.channels ?? []).map((c) => ({ value: String(c.id), label: c.name }))} />
    if (k.pick === 'facility') return <OpwSelect value={String(keys[k.key])} onChange={set} emptyLabel="—" options={(options?.facilities ?? []).map((f) => ({ value: String(f.id), label: f.code }))} />
    if (k.pick === 'facilityCode') return <OpwSelect value={String(keys[k.key])} onChange={set} emptyLabel="—" options={(options?.facilities ?? []).map((f) => f.code)} />
    if (k.pick === 'rateCity') return <OpwSelect value={String(keys[k.key])} onChange={set} emptyLabel="—" options={options?.rateCities ?? []} />
    return <input value={keys[k.key]} onChange={(e) => set(e.target.value)} className={inputCls} placeholder={k.help} />
  }
  const fieldInput = (f: OpwField) => {
    const set = (v: string) => setVals({ ...vals, [f.key]: v })
    if (f.kind === 'yesNo') return <OpwSelect value={String(vals[f.key])} onChange={set} emptyLabel="—" options={['Yes', 'No']} />
    if (f.kind === 'oneOf') {
      const list = (f.list && options?.[f.list]) ?? []
      return <OpwSelect value={String(vals[f.key])} onChange={set} emptyLabel="—" options={list} />
    }
    if (f.kind === 'date') return <input type="date" value={vals[f.key]} onChange={(e) => set(e.target.value)} className={`${inputCls} w-48`} />
    if (f.kind === 'int') return <input type="number" min={f.min} max={f.max} step={1} value={vals[f.key]} onChange={(e) => set(e.target.value)} className={`${inputCls} tnum`} />
    const groups = f.key === 'channelGroup' ? options?.channelGroups ?? [] : []
    return <><input list={groups.length ? 'opw-groups' : undefined} maxLength={f.max} value={vals[f.key]} onChange={(e) => set(e.target.value)} className={inputCls} />
      {groups.length > 0 && <datalist id="opw-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>}</>
  }

  return (
    <Drawer open onClose={onClose} title={adding ? (row ? `${T.SET} · ${def.rowLabel(row)}` : T.ADD(def.label)) : `${T.EDIT} · ${def.rowLabel(row)}`} sub={def.sub}
      footer={(close) => <><Button onClick={close}>Cancel</Button><Button variant="primary" disabled={busy} onClick={() => void save(close)}>{busy ? 'Saving…' : T.SAVE}</Button></>}>
      <div className="opw-stagger space-y-3">
        {def.keys.map((k) => <Field key={k.key} label={k.label}>{keyInput(k)}</Field>)}
        {def.fields.map((f) => (
          <Field key={f.key} label={`${f.label}${f.required ? ' *' : ''}`}>
            {fieldInput(f)}
            <div className="mt-0.5 text-[11px] text-ink-400">{f.help}</div>
          </Field>
        ))}
        <Field label={T.REMARK}><textarea value={remark} maxLength={1000} onChange={(e) => setRemark(e.target.value)} className={textareaCls} /></Field>
        {error && <div className="flex items-start gap-2 rounded-md border border-crit/30 bg-crit-soft px-3 py-2 text-[12.5px] text-crit"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{error}</div>}
      </div>
    </Drawer>
  )
}

// ---- History -------------------------------------------------------------------------------------------------------
function HistoryDrawer({ title, sub, labelOf, load, queryKey, onClose }: {
  title: string; sub: string; labelOf: (f: string) => string; load: (signal: AbortSignal) => Promise<OpwHistoryItem[]>; queryKey: unknown[]; onClose: () => void
}) {
  const q = useQuery({ queryKey, queryFn: ({ signal }) => load(signal) })
  const items = useMemo(() => q.data?.map(toHistory), [q.data])
  return (
    <Drawer open onClose={onClose} title={<span className="inline-flex items-center gap-2"><History className="size-4 text-ink-600" />History · <span className="font-mono">{title}</span></span>}
      sub={sub} footer={(close) => <Button onClick={close}>Close</Button>}>
      <Timeline items={items} pending={q.isPending} error={q.isError} onRetry={() => void q.refetch()} labelOf={labelOf} empty={T.EMPTY_HISTORY}
        options={{ actionLabel: OPW_ACTION_LABEL, sourceLabel: OPW_SOURCE_LABEL, notes: true }} />
    </Drawer>
  )
}

// ---- Bulk upload ---------------------------------------------------------------------------------------------------
const BULK_TONE = { new: 'ok', update: 'info', unchanged: 'neutral', error: 'crit' } as const
const BULK_LABEL = { new: 'New', update: 'Change', unchanged: 'No change', error: 'Problem' } as const

function BulkDialog({ def, canEdit, options, current, onClose, onSaved }: {
  def: OpwMasterDef; canEdit: boolean; options?: OpwOptions; current: Row[]; onClose: () => void; onSaved: (m: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  // the file's columns: the keys by the names people know (channel, warehouse code ...), then the fields
  const cols = useMemo(() => [
    ...def.keys.map((k) => ({ key: k.fileKey, label: k.label, help: k.help, list: k.pick === 'rateCity' ? options?.rateCities : undefined })),
    ...def.fields.map((f) => ({ key: f.key, label: f.label, help: f.help, list: f.kind === 'yesNo' ? ['Yes', 'No'] : f.list ? options?.[f.list] : undefined })),
  ], [def, options])
  const [file, setFile] = useState<{ name: string; rows: Record<string, string>[] } | null>(null)
  const [plan, setPlan] = useState<OpwBulkResult | null>(null)
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState<'' | 'check' | 'save'>('')
  const [error, setError] = useState('')

  const download = async (withData: boolean) => {
    const rows = withData ? current.filter((r) => r.id !== null || def.type === OPW_MASTER.CHANNEL_RULES).map((r) => cols.map((c) => (typeof r[c.key] === 'boolean' ? (r[c.key] ? 'Yes' : 'No') : str(r[c.key])))) : []
    await downloadExcel(`open_po_working_${def.type}_${withData ? 'current' : 'blank'}_${new Date().toISOString().slice(0, 10)}`, [
      { name: 'Fill here', header: cols.map((c) => c.label), rows, lists: cols.flatMap((c, i) => (c.list?.length ? [{ col: i, values: c.list, prompt: c.help }] : [])) },
      { name: 'How to fill', header: ['Column', 'What to enter'], rows: [...cols.map((c) => [c.label, c.help]), ['', ''], ['', T.BULK_SUB]] },
    ])
  }
  const pick = async (f: File | undefined) => {
    if (!f) return
    if (input.current) input.current.value = ''
    setPlan(null); setError(''); setBusy('check')
    try {
      const XLSX = await import('xlsx')
      const book = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: 'array' })
      // a column is found by its label or its key (a CSV written by hand)
      const columnsOf = (grid: unknown[][]) => {
        const head = (grid[0] ?? []).map((h) => str(h).replace(/\s*\*\s*$/, '').trim().toLowerCase())
        return cols.map((c) => { const i = head.indexOf(c.label.toLowerCase()); return i >= 0 ? i : head.indexOf(c.key.toLowerCase()) })
      }
      // 'Fill here' first, then the file's sheets in order (a 'How to fill' sheet in front has no known column)
      const names = ['Fill here', ...book.SheetNames.filter((n) => n !== 'Fill here')].filter((n) => book.Sheets[n])
      const sheets = names.map((n) => XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[n], { header: 1, raw: true, defval: '' }))
      // The sheet matching the most columns (a file may hold several masters, e.g. Lanes, Pincodes and Cities all have Rate city); ties = the first.
      const found = (g: unknown[][]) => columnsOf(g).filter((i) => i >= 0).length
      const grid = sheets.reduce<unknown[][] | undefined>((best, g) => (found(g) > (best ? found(best) : 0) ? g : best), undefined)
      if (!grid) throw new Error(T.BULK_NO_HEADER(cols.map((c) => c.label)))
      const at = columnsOf(grid)
      const fieldKeys = def.fields.map((f) => f.key)
      // a row with only its key and every field empty changes nothing: left out (an empty cell keeps the value)
      const rows = grid.slice(1).map((cells) => Object.fromEntries(cols.map((c, j) => [c.key, at[j] >= 0 ? str(cells[at[j]]).trim() : ''])))
        .filter((r) => fieldKeys.some((k) => r[k]))
      if (!rows.length) throw new Error(T.BULK_NO_ROWS)
      setFile({ name: f.name, rows })
      setPlan(await checkOpwBulk(def.type, rows, remark || undefined))
    } catch (e) { setError(e instanceof Error && !(e instanceof ApiError) ? e.message : errorText(e)) } finally { setBusy('') }
  }
  const save = async (close: () => void) => {
    if (!file) return
    setBusy('save'); setError('')
    try {
      const done = await applyOpwBulk(def.type, file.rows, remark || undefined)
      onSaved(T.BULK_DONE(done.counts.new + done.counts.update))
      close()
    } catch (e) {
      setError(errorText(e))
      if (e instanceof ApiError && Array.isArray(e.details) && plan) {
        const bad = new Map((e.details as OpwBulkResult['rows']).map((r) => [r.row, r]))
        setPlan({ ...plan, rows: plan.rows.map((r) => bad.get(r.row) ?? r) })
      }
    } finally { setBusy('') }
  }
  const toSave = plan ? plan.counts.new + plan.counts.update : 0
  const shown = plan?.rows.filter((r) => r.status !== 'unchanged') ?? []

  return (
    <Modal open wide onClose={onClose} title={`${T.BULK} · ${def.label}`} sub={T.BULK_SUB}
      footer={(close) => <><Button onClick={close}>Cancel</Button>
        {canEdit && <Button variant="primary" disabled={!plan || plan.counts.error > 0 || toSave === 0 || !!busy} onClick={() => void save(close)}>{busy === 'save' ? 'Saving…' : T.BULK_SAVE(toSave)}</Button>}</>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button icon={<Download className="size-3.5" />} onClick={() => void download(false)}>{T.BULK_DOWNLOAD_BLANK}</Button>
          <Button icon={<Download className="size-3.5" />} onClick={() => void download(true)}>{T.BULK_DOWNLOAD_CURRENT}</Button>
        </div>
        {canEdit && (
          <>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-line bg-canvas px-4 py-3 hover:border-primary"
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void pick(e.dataTransfer.files[0]) }}>
              <FileUp className="size-5 text-primary" />
              <span className="flex-1 truncate text-[13px] font-medium text-ink-900">{file ? file.name : T.BULK_DROP}</span>
              <input ref={input} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
            </label>
            <Field label={T.REMARK}><input value={remark} maxLength={1000} onChange={(e) => setRemark(e.target.value)} className={inputCls} /></Field>
          </>
        )}
        {busy === 'check' && <div className="text-[13px] text-ink-600">{T.BULK_CHECKING}</div>}
        {error && <div className="flex items-start gap-2 rounded-md border border-crit/30 bg-crit-soft px-3 py-2 text-[12.5px] text-crit"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{error}</div>}
        {plan && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
              <Badge tone="ok">{plan.counts.new} new</Badge><Badge tone="info">{plan.counts.update} to change</Badge>
              <Badge tone="neutral">{plan.counts.unchanged} no change</Badge><Badge tone={plan.counts.error ? 'crit' : 'neutral'}>{plan.counts.error} with problems</Badge>
            </div>
            {plan.counts.error > 0 && <div className="text-[12.5px] text-crit">{T.BULK_HAS_ERRORS}</div>}
            {plan.counts.error === 0 && toSave === 0 && <div className="flex items-center gap-2 text-[12.5px] text-ok"><CheckCircle2 className="size-4" />{T.BULK_NOTHING}</div>}
            {shown.length > 0 && (
              <div className="max-h-[340px] overflow-auto rounded-[var(--radius)] border border-line">
                <table className="w-full text-[12.5px]">
                  <thead className="sticky top-0 bg-alt text-left text-[10.5px] font-semibold uppercase tracking-wide text-ink-600">
                    <tr><th className="w-14 px-3 py-2">Row</th><th className="px-3 py-2"></th><th className="px-3 py-2">Item</th><th className="px-3 py-2">What happens</th></tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.row} className="border-t border-line align-top">
                        <td className="tnum px-3 py-2 text-ink-600">{r.row}</td>
                        <td className="px-3 py-2"><Badge tone={BULK_TONE[r.status]}>{BULK_LABEL[r.status]}</Badge></td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono">{r.key || '—'}</td>
                        <td className="space-y-0.5 px-3 py-2">
                          {r.problems.map((p, i) => <div key={`p${i}`} className="text-crit">{p.message}</div>)}
                          {r.changes.map((c, i) => <div key={`c${i}`}>{c}</div>)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

// ---- Settings ------------------------------------------------------------------------------------------------------
const SETTINGS_KEY = ['po-working', 'settings']
function SettingsView({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: SETTINGS_KEY, queryFn: ({ signal }) => getOpwSettings(signal) })
  const [draft, setDraft] = useState<Record<string, string> | null>(null)
  const [remark, setRemark] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState(false)
  if (q.error) return <div className="text-[12.5px] text-crit">{errorText(q.error)}</div>
  if (!q.data) return <OpwLoading />
  const { settings, labels, ranges } = q.data
  const keys = Object.keys(labels) as (keyof OpwSettings)[]
  const vals = draft ?? Object.fromEntries(keys.map((k) => [k, String(settings[k])]))
  const changed = keys.filter((k) => vals[k] !== String(settings[k]))
  const save = async () => {
    setBusy(true); setNote('')
    try {
      const changes = Object.fromEntries(changed.map((k) => [k, isTextSetting(k) ? vals[k] : Number(vals[k])])) as Partial<OpwSettings>
      await saveOpwSettings(changes, remark || undefined)
      setDraft(null); setRemark(''); setNote(T.SAVED)
      void qc.invalidateQueries({ queryKey: SETTINGS_KEY })
    } catch (e) { setNote(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <div className="max-w-xl space-y-3">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <div className="text-[14px] font-semibold text-ink-900">{T.SETTINGS_TITLE}</div>
          <div className="text-[12px] text-ink-600">{T.SETTINGS_SUB}</div>
        </div>
        <Button icon={<History className="size-3.5" />} onClick={() => setHistory(true)}>{T.HISTORY}</Button>
      </div>
      {keys.map((k) => {
        const r = isTextSetting(k) ? null : ranges[k]
        return (
          <Field key={k} label={labels[k]}>
            {(OPW_TIE_SETTINGS as readonly string[]).includes(k)
              ? <TieOrder value={vals[k]} disabled={!canEdit} onChange={(v) => setDraft({ ...vals, [k]: v })} />
              : k === 'overrideReasons'
              ? <OverrideReasons value={vals[k]} disabled={!canEdit} onChange={(v) => setDraft({ ...vals, [k]: v })} />
              : k === 'dailyRunTime'
              ? <input type="time" disabled={!canEdit} value={vals[k]} onChange={(e) => setDraft({ ...vals, [k]: e.target.value })} className={`${inputCls} w-40`} />
              : <input type="number" disabled={!canEdit} min={r?.min} max={r?.max} step={r?.int ? 1 : 'any'} value={vals[k]} onChange={(e) => setDraft({ ...vals, [k]: e.target.value })} className={`${inputCls} tnum w-40`} />}
            {r && <div className="mt-0.5 text-[11px] text-ink-400">{r.min} to {r.max}{r.int ? ', whole number' : ''}</div>}
          </Field>
        )
      })}
      {canEdit && (
        <>
          <Field label={T.REMARK}><input value={remark} maxLength={1000} onChange={(e) => setRemark(e.target.value)} className={inputCls} /></Field>
          <div className="flex items-center gap-2">
            <Button variant="primary" disabled={!changed.length || busy} onClick={() => void save()}>{busy ? 'Saving…' : T.SAVE}</Button>
            {changed.length > 0 && <Button onClick={() => setDraft(null)}>Undo changes</Button>}
          </div>
        </>
      )}
      {note && <div className="text-[12.5px] text-ink-600">{note}</div>}
      {history && <HistoryDrawer title={T.SETTINGS_TITLE} sub="Open PO Working" labelOf={(f) => labels[f as keyof OpwSettings] ?? f}
        load={(signal) => getOpwSettingsHistory(signal)} queryKey={['po-working', 'settings-history']} onClose={() => setHistory(false)} />}
    </div>
  )
}

const isTextSetting = (k: keyof OpwSettings): k is OpwTextSetting => k === 'dailyRunTime' || k === 'overrideReasons' || (OPW_TIE_SETTINGS as readonly string[]).includes(k)

/** Step 7: the override reasons, one per line on the screen (stored ';'-separated). */
function OverrideReasons({ value, disabled, onChange }: { value: string; disabled: boolean; onChange: (v: string) => void }) {
  return (
    <div>
      <textarea rows={5} disabled={disabled} value={value.split(';').join('\n')} onChange={(e) => onChange(e.target.value.split('\n').join(';'))} className={`${inputCls} h-auto py-2`} />
      <div className="mt-0.5 text-[11px] text-ink-400">{OPW_FINAL_TEXT.REASONS_HELP}</div>
    </div>
  )
}

/** Step 6: the order options win in when they lose the same; picking an option for a place swaps it with the one there. */
function TieOrder({ value, disabled, onChange }: { value: string; disabled: boolean; onChange: (v: string) => void }) {
  const list = value.split(',').map((x) => x.trim())
  const set = (i: number, opt: string) => {
    const next = [...list]
    const j = next.indexOf(opt)
    if (j >= 0) next[j] = next[i]
    next[i] = opt
    onChange(next.join(','))
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 text-[12px] text-ink-400"><span className="w-5 text-right tnum">1</span><span>{OPW_OPTION_LABEL.allocate} (always first)</span></div>
      {list.map((opt, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="w-5 text-right text-[12px] tnum text-ink-400">{i + 2}</span>
          <OpwSelect className="w-56" disabled={disabled} value={opt} onChange={(v) => set(i, v)} options={OPW_TIE_OPTIONS.map((o) => ({ value: o, label: OPW_OPTION_LABEL[o] ?? o }))} />
        </div>
      ))}
      <div className="text-[11px] text-ink-400">{OPW_RECO_TEXT.TIE_HELP}</div>
    </div>
  )
}
