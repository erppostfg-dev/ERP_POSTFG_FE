import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCheck, Inbox, Boxes, Info, Plane, RefreshCw, Sparkles, TrainFront, Truck } from 'lucide-react'
import { acceptOpwRecommended, getOpwEnginePo, getOpwEngineStatus, listOpwOpenPos, runOpwEngine, type OpwEngineStatus, type OpwOpenPo, type OpwOpenPos } from '../../api/poWorking'
import { Badge, Button, Card, Drawer, PageTitle, SubTabs } from '../../components/ui'
import { DataGrid, FilterPanel, SectionToolbar, exportRows, exportRowsExcel, useSection, type FilterDef } from '../../components/kit'
import { Reveal } from '../../components/shell'
import { OPW_DEADLINE_LABEL, OPW_FINAL_TEXT as F, OPW_OPTION_LABEL, OPW_PACK_STAGE, OPW_PACK_TEXT as PK, OPW_PO_TEXT as T, OPW_RECO_TEXT as RT, OPW_TAG, opwOptionText } from '../../constants/poWorking'
import { PATHS, PO_WORKING_TAB_LABEL, PO_WORKING_TAB_PARAM, PO_WORKING_TABS, type PoWorkingTab } from '../../constants/pages'
import { errorText } from '../../lib/friendlyError'
import { finalState, OPW_KEYS, useCanEditOpw } from '../../lib/opwFinal'
import { fmtDate, statusTone, type ColKind } from '../../lib/ops'
import { useUrlParam } from '../../lib/urlState'
import { AccuracyCard, ActivityLog, FinalCell, FinalFact, TakeActionModal } from './OpwFinalAction'
import OpwCapacity from './OpwCapacity'
import OpwMasters from './OpwMasters'
import { PackagesPanel, StageBadge } from './OpwPackages'
import OpwSkuShort from './OpwSkuShort'
import OpwStock from './OpwStock'

/*
 * Step 4 (2026-12-07): each row carries the engine's latest answer (tag, recommended option, what can go, loss); the
 * Recommendations card shows the run and runs it again (editors); the drawer shows the PO's day-by-day stock, every option
 * with its loss, the SKU split and the rules still missing in Masters & settings.
 *
 * Open PO Working (2026-12-07): the design's PO Working screen (PM's .make, figma-make-postfg-erp/src/pages/ops/POWorking.tsx)
 * on real data. PO level = open POs from PO Overview (GET /po-working/open-pos, read only): deadline in the agreed order
 * (appointment -> first appointment -> PO expiry -> PO date + closing TAT) and critical dispatch = deadline - lane days.
 * What needs the engine (fulfillable tags, recommendations, loss, final actions, packages) shows "—" / a locked button
 * with the step it comes in; nothing is invented. Our own tabs Daily stock + Masters & settings stay.
 */

type Row = OpwOpenPo & { stageText: string; poTypeText: string; deadlineText: string; laneText: string; tagText: string; recText: string; finalText: string; finalState: string; overrideReason: string }
/** Tags with nothing to decide (backend: no final action). */
const NO_ACTION_TAGS = ['done', 'not_mother']

const OPEN_KEY = OPW_KEYS.OPEN
const ENGINE_KEY = OPW_KEYS.ENGINE
const NOT_RUN = 'Not run'
/** ?po=<uid> opens that PO's drawer (from Table capacity). */
const PO_PARAM = 'po'
const DAY_MS = 86_400_000
const WORKING_STATUSES = ['Picking', 'Packed', 'RTS', 'Label Pending']
const fmtShort = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '—')
const num = (v: number) => v.toLocaleString('en-IN')
const inrShort = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : `₹${num(Math.round(v))}`)
const daysTo = (d: string, today: string) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS)

export default function POWorking() {
  const tabs = Object.values(PO_WORKING_TABS)
  const [tab, setTab] = useUrlParam<PoWorkingTab>(PATHS.PO_WORKING, PO_WORKING_TAB_PARAM, (v) => (tabs as string[]).includes(v), PO_WORKING_TABS.POS)
  const open = useQuery({ queryKey: OPEN_KEY, queryFn: ({ signal }) => listOpwOpenPos(signal) })
  // step 8: a PO picked on another tab (Table capacity) opens in the PO level drawer
  const [openUid, setOpenUid] = useUrlParam<string>(PATHS.PO_WORKING, PO_PARAM, (v) => /^\d{1,10}$/.test(v), '')
  const count = open.data?.rows.length

  return (
    <div className="space-y-5">
      <PageTitle title={T.TITLE} sub={T.SUB} />

      <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
        <RecoCard today={open.data?.today ?? null} />
        <AccuracyCard />
      </div>

      <SubTabs value={tab} onChange={setTab} tabs={tabs.map((k) => ({ key: k, label: PO_WORKING_TAB_LABEL[k], count: k === PO_WORKING_TABS.POS ? count : undefined }))} />

      {tab === PO_WORKING_TABS.MASTERS ? <OpwMasters />
        : tab === PO_WORKING_TABS.STOCK ? <OpwStock />
          : tab === PO_WORKING_TABS.SKUS_SHORT ? <OpwSkuShort />
            : tab === PO_WORKING_TABS.CAPACITY ? <OpwCapacity onOpenPo={(uid) => { setOpenUid(String(uid)); setTab(PO_WORKING_TABS.POS) }} />
              : open.error ? <div className="text-[12.5px] text-crit">{errorText(open.error)}</div>
                : !open.data ? <div className="text-[12.5px] text-ink-400">Loading open POs…</div>
                  : <POLevel data={open.data} openUid={openUid} onClosePo={() => setOpenUid('')} />}
    </div>
  )
}

// ---- PO level ---------------------------------------------------------------------------------------------------------
function POLevel({ data, openUid, onClosePo }: { data: OpwOpenPos; openUid: string; onClosePo: () => void }) {
  const today = data.today
  const qc = useQueryClient()
  const canEdit = useCanEditOpw()
  const [whF, setWhF] = useState('All')
  const [sel, setSel] = useState<Row | null>(null)
  const [acting, setActing] = useState<Row | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkNote, setBulkNote] = useState('')
  const mothers = data.warehouses.filter((w) => w.isMother && w.code).map((w) => w.code)
  const canAct = (r: Row) => canEdit && !!data.engineRunId && !!r.engine && !NO_ACTION_TAGS.includes(r.engine.tag)
  const acceptTicked = async () => {
    if (!data.engineRunId) return
    setBulkBusy(true); setBulkNote('')
    try {
      const res = await acceptOpwRecommended(data.engineRunId, [...ticked].map(Number))
      setBulkNote(F.ACCEPT_DONE(res.saved, res.skipped.length)); setTicked(new Set())
      void qc.invalidateQueries({ queryKey: OPEN_KEY }); void qc.invalidateQueries({ queryKey: OPW_KEYS.ACCURACY })
    } catch (e) { setBulkNote(errorText(e)) } finally { setBulkBusy(false) }
  }
  const all: Row[] = useMemo(() => data.rows.map((r) => ({
    ...r, poTypeText: r.poType ?? 'Not set', deadlineText: OPW_DEADLINE_LABEL[r.deadlineSource] ?? r.deadlineSource, laneText: r.laneMode ?? 'No lane',
    // a PO with no answer while a run exists came in after that run (step 6: awaiting recommendation)
    tagText: r.engine ? OPW_TAG[r.engine.tag]?.label ?? r.engine.tag : data.engineRunId ? RT.AWAITING : NOT_RUN,
    recText: r.engine?.recommended ? OPW_OPTION_LABEL[r.engine.recommended] ?? r.engine.recommended : r.engine ? 'None' : data.engineRunId ? RT.AWAITING : NOT_RUN,
    // step 7: the final action (a record only)
    finalText: r.final ? OPW_OPTION_LABEL[r.final.action] ?? r.final.action : F.NOT_DECIDED,
    finalState: finalState(r.final),
    overrideReason: r.final?.isOverride ? r.final.reason ?? '' : '',
    // step 9: stage from Uniware (read only)
    stageText: OPW_PACK_STAGE[r.pack.stage]?.label ?? r.pack.stage,
  })), [data])
  const rows = useMemo(() => (whF === 'All' ? all : all.filter((r) => (r.warehouse ?? '') === whF)), [all, whF])
  const shown = sel ?? (openUid ? all.find((x) => String(x.uid) === openUid) ?? null : null)
  const sec = useSection<Row>(rows, ['poNumber', 'channel', 'location', 'city', 'saleOrderCode'])
  const opts = (k: 'channel' | 'group' | 'poTypeText' | 'status' | 'laneText') => [...new Set(all.map((r) => r[k]).filter(Boolean))].sort()
  const defs: FilterDef[] = [
    { key: 'tagText', label: 'Tag', type: 'multi', options: [...new Set(all.map((r) => r.tagText))].sort() },
    { key: 'recText', label: 'Recommended', type: 'multi', options: [...new Set(all.map((r) => r.recText))].sort() },
    { key: 'finalText', label: F.FILTER_FINAL, type: 'multi', options: [...new Set(all.map((r) => r.finalText))].sort() },
    { key: 'finalState', label: F.FILTER_STATE, type: 'multi', options: Object.values(F.STATE) },
    { key: 'stageText', label: PK.FILTER, type: 'multi', options: Object.values(OPW_PACK_STAGE).map((x) => x.label) },
    { key: 'channel', label: 'Channel', type: 'multi', options: opts('channel') },
    { key: 'group', label: 'Group', type: 'multi', options: opts('group') },
    { key: 'poTypeText', label: 'PO type', type: 'multi', options: opts('poTypeText') },
    { key: 'status', label: 'Status', type: 'multi', options: opts('status') },
    { key: 'deadlineText', label: 'Date from', type: 'multi', options: Object.values(OPW_DEADLINE_LABEL) },
    { key: 'laneText', label: 'Lane mode', type: 'multi', options: opts('laneText') },
    { key: 'criticalDispatchFrom', label: 'Critical dispatch from', type: 'date' }, { key: 'criticalDispatchTo', label: 'Critical dispatch to', type: 'date' },
    { key: 'poDateFrom', label: 'PO date from', type: 'date' }, { key: 'poDateTo', label: 'PO date to', type: 'date' },
  ]
  const f = sec.filtered
  const due = f.filter((r) => r.criticalDispatch && r.criticalDispatch <= today).length
  const working = f.filter((r) => WORKING_STATUSES.includes(r.status)).length
  const ran = f.some((r) => r.engine)
  const ready = f.filter((r) => r.engine?.tag === 'ready')
  const partial = f.filter((r) => r.engine && ['hold', 'transfer', 'short'].includes(r.engine.tag))
  const lossSum = f.reduce((a, r) => a + (r.engine?.lossValue ?? 0), 0)
  const atRisk = f.filter((r) => r.engine && ['at_risk', 'late'].includes(r.engine.tag)).length

  const cols: [string, keyof Row, ColKind][] = [
    ['Critical dispatch', 'criticalDispatch', 'date'], ['PO number', 'poNumber', 'mono'], ['PO date', 'poDate', 'date'],
    ['Channel', 'channel', 'text'], ['Location', 'location', 'text'], ['Warehouse', 'warehouse', 'mono'],
  ]
  const exportCols: [string, keyof Row, ColKind][] = [
    ...cols, ['Status', 'status', 'text'], ['Group', 'group', 'text'], ['PO type', 'poTypeText', 'text'], ['City', 'city', 'text'], ['Rate city', 'rateCity', 'text'],
    ['Deadline', 'deadline', 'date'], ['Deadline from', 'deadlineText', 'text'], ['Current appointment', 'currentAppointment', 'date'],
    ['First appointment (COPT)', 'firstAppointment', 'date'], ['PO expiry', 'expiry', 'date'], ['Closing TAT (days)', 'closingTatDays', 'num'],
    ['Lane mode', 'laneText', 'text'], ['Lane days', 'laneDays', 'num'], ['Ordered qty', 'orderedQty', 'num'], ['Ordered value', 'orderedValue', 'money'],
    ['Lines', 'lines', 'num'], ['Sale order', 'saleOrderCode', 'mono'], ['Tag', 'tagText', 'text'], ['Recommended', 'recText', 'text'],
    ['Final action', 'finalText', 'text'], ['Decision', 'finalState', 'text'], ['Override reason', 'overrideReason', 'text'],
    ['Stage (Uniware)', 'stageText', 'text'], ['Pick list no', 'pickListNo', 'mono'],
  ]

  return (
    <div className="space-y-4">
      <Card className="grid grid-cols-2 divide-line sm:grid-cols-3 xl:grid-cols-6 xl:divide-x">
        <Stat label="Open POs" value={num(f.length)} dot="bg-primary" hint={`${num(working)} picking / packed`} />
        <Stat label="Due today / overdue" value={num(due)} dot="bg-crit" hint="critical dispatch" />
        <Stat label="Fulfillable" value={ran ? num(ready.length) : '—'} dot="bg-ok" hint={ran ? inrShort(ready.reduce((a, r) => a + (r.engine?.sendValue ?? 0), 0)) : T.RECO_BUTTON} />
        <Stat label="Hold / transfer / short" value={ran ? num(partial.length) : '—'} dot="bg-warn" hint={ran ? `${num(atRisk)} at risk / late` : T.RECO_BUTTON} />
        <Stat label="Open value" value={inrShort(f.reduce((a, r) => a + r.orderedValue, 0))} dot="bg-slate-400" hint={`${num(f.reduce((a, r) => a + r.orderedQty, 0))} units`} />
        <Stat label="Expected loss" value={ran ? inrShort(lossSum) : '—'} dot="bg-crit" hint={ran ? 'after the recommended actions' : T.RECO_BUTTON} />
      </Card>

      <SectionToolbar q={sec.q} setQ={sec.setQ} placeholder={T.SEARCH} filtersOpen={sec.open} onToggleFilters={() => sec.setOpen(!sec.open)} activeFilters={sec.active}
        entity="Open PO Working" hideUpload
        onExport={(e) => (e === 'xls' ? exportRowsExcel(`open_po_working_${today}`, exportCols, f) : exportRows(`open_po_working_${today}`, e, exportCols, f))}
        extra={<InfoTip label={T.RULES_LABEL}><Rules maxAge={data.maxAgeDays} /></InfoTip>} />
      <Reveal open={sec.open}><FilterPanel defs={defs} value={sec.filters} onApply={sec.setFilters} onClose={() => sec.setOpen(false)} /></Reveal>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-ink-400">Warehouse</span>
        {[{ code: 'All', count: all.length, isMother: true }, ...data.warehouses].map((w) => (
          <button key={w.code || '-'} type="button" onClick={() => setWhF(w.code)} title={w.isMother ? undefined : 'Not a mother warehouse'}
            className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold transition-colors ${whF === w.code ? 'border-primary bg-primary text-white' : 'border-line bg-surface text-ink-600 hover:text-ink-900'} ${w.isMother ? '' : 'border-dashed'}`}>
            {w.code || 'No warehouse'} <span className={`tnum text-[11px] ${whF === w.code ? 'text-white/80' : 'text-ink-400'}`}>{num(w.count)}</span>
          </button>
        ))}
        <span className="ml-auto text-[11.5px] text-ink-400">{data.stock?.dataDay ? T.STOCK_AS_OF(data.stock.dataDay) : T.NO_STOCK}</span>
      </div>
      {ran && <ActionPills rows={rows} value={sec.filters.recText} onPick={(v) => { const { recText: _old, ...rest } = sec.filters; sec.setFilters(v ? { ...rest, recText: v } : rest) }} />}
      {data.truncated && <div className="text-[12px] text-warn">{T.TRUNCATED(data.rows.length)}</div>}
      {canEdit && (ticked.size > 0 || bulkNote) && (
        <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-card)] border border-primary/30 bg-primary-soft/40 px-3 py-2 text-[12.5px]">
          {ticked.size > 0 && (
            <Button variant="primary" icon={<CheckCheck className="size-3.5" />} disabled={bulkBusy || !data.engineRunId} onClick={() => void acceptTicked()}>
              {bulkBusy ? F.ACCEPTING : F.ACCEPT(ticked.size)}
            </Button>
          )}
          {ticked.size > 0 && <Button onClick={() => setTicked(new Set())}>Clear</Button>}
          {!data.engineRunId && <span className="text-warn">{F.NO_RUN}</span>}
          {bulkNote && <span className="text-ink-600">{bulkNote}</span>}
        </div>
      )}

      {all.length === 0 ? <EmptyState icon={<Inbox className="size-5" />} title={T.EMPTY_TITLE} sub={T.EMPTY_SUB} /> : (
        <DataGrid<Row>
          pageSizeKey="opw-open-pos" cols={cols} rows={f} rowKey={(r) => String(r.uid)} sticky={2} onRowClick={setSel}
          selected={canEdit && data.engineRunId ? ticked : undefined} onSelectedChange={canEdit && data.engineRunId ? setTicked : undefined}
          renderCell={{
            criticalDispatch: (r) => <CriticalDate d={r.criticalDispatch} today={today} />,
            poDate: (r) => <span className="tnum text-[12.5px]">{fmtShort(r.poDate)}</span>,
          }}
          rowClass={(r) => (r.criticalDispatch && r.criticalDispatch <= today ? '[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-crit)]' : '')}
          trailing={[
            { label: 'Status', render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge>, sortValue: (r) => r.status },
            { label: 'Appt / expiry', render: (r) => <Deadline r={r} />, sortValue: (r) => r.deadline ?? '9999' },
            { label: 'Rec. mode', render: (r) => (r.laneMode ? <ModeChip m={r.laneMode} tat={r.laneDays} /> : <span className="text-[12px] text-ink-400" title="No lane for this warehouse x rate city (Masters & settings > Lanes)">No lane</span>) },
            { label: 'Ordered', render: (r) => <QV q={r.orderedQty} v={r.orderedValue} />, sortValue: (r) => r.orderedValue },
            { label: 'In Uniware', render: (r) => <UniwareCell r={r} /> },
            { label: 'Tag', render: (r) => <TagBadge r={r} />, sortValue: (r) => r.tagText },
            { label: 'Recommended action', render: (r) => <RecCell r={r} />, sortValue: (r) => r.recText },
            { label: 'Can send', render: (r) => (r.engine ? <QV q={r.engine.sendUnits} v={r.engine.sendValue} /> : <span className="text-ink-400">—</span>), sortValue: (r) => r.engine?.sendValue ?? -1 },
            { label: 'Loss', render: (r) => <LossCell r={r} />, sortValue: (r) => r.engine?.lossValue ?? -1 },
            { label: 'Final action', render: (r) => <FinalCell f={r.final} />, sortValue: (r) => `${r.finalState} ${r.finalText}` },
            { label: PK.FILTER, render: (r) => <StageBadge pack={r.pack} />, sortValue: (r) => r.stageText },
            {
              label: 'Actions', render: (r) => (
                <div className="flex items-center gap-1.5">
                  <PackBtn n={r.pack.packages} onClick={() => setSel(r)} />
                  {canAct(r) && <ActBtn onClick={() => setActing(r)} />}
                </div>
              ),
            },
          ]}
        />
      )}
      {shown && <PODrawer r={all.find((x) => x.uid === shown.uid) ?? shown} today={today} onClose={() => { setSel(null); onClosePo() }} onAct={canAct(shown) ? () => setActing(all.find((x) => x.uid === shown.uid) ?? shown) : undefined} />}
      {acting && data.engineRunId && <TakeActionModal r={acting} runId={data.engineRunId} mothers={mothers} onClose={() => setActing(null)} />}
    </div>
  )
}

// ---- PO drawer --------------------------------------------------------------------------------------------------------
function PODrawer({ r, today, onClose, onAct }: { r: Row; today: string; onClose: () => void; onAct?: () => void }) {
  const dates: [string, string, string | null][] = [
    ['appointment', 'Current appointment date', r.currentAppointment],
    ['first_appointment', 'First appointment date (COPT)', r.firstAppointment],
    ['expiry', 'PO expiry date', r.expiry],
    ['closing_tat', `PO date + closing TAT${r.closingTatDays !== null ? ` (${r.closingTatDays} d)` : ' (not set)'}`, r.deadlineSource === 'closing_tat' ? r.deadline : null],
  ]
  return (
    <Drawer open onClose={onClose} wide
      title={<span className="flex items-center gap-2"><span className="font-mono">{r.poNumber}</span><Badge tone={statusTone(r.status)}>{r.status}</Badge></span>}
      sub={<>{r.channel} · {r.group}{r.poType ? ` · ${r.poType}` : ''}{r.saleOrderCode && <> · Sale order <span className="font-mono">{r.saleOrderCode}</span></>}</>}
      footer={<>
        <Button onClick={onClose}>Close</Button>
        {onAct && <Button variant="primary" onClick={onAct}>{F.TAKE}</Button>}
      </>}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-[var(--radius-card)] bg-canvas p-4 sm:grid-cols-4">
        <Fact label="Location">{r.location ?? '—'} <span className="text-ink-400">← {r.warehouse ?? '—'}</span></Fact>
        <Fact label="City / rate city">{r.city ?? '—'} <span className="text-ink-400">· {r.rateCity ?? 'no rate city'}</span></Fact>
        <Fact label="Critical dispatch"><span className={r.criticalDispatch && r.criticalDispatch <= today ? 'font-semibold text-crit' : ''}>{fmtShort(r.criticalDispatch)}</span></Fact>
        <Fact label="Lane">{r.laneMode ? <ModeChip m={r.laneMode} tat={r.laneDays} /> : 'No lane'}</Fact>
        <Fact label="PO date">{fmtDate(r.poDate)}{r.ageDays !== null && <span className="ml-1 text-[11px] text-ink-400">({r.ageDays} d old)</span>}</Fact>
        <Fact label="Ordered">{num(r.orderedQty)} units · {inrShort(r.orderedValue)} <span className="text-ink-400">· {r.lines} lines</span></Fact>
        <Fact label="Tag"><TagBadge r={r} /></Fact>
        <Fact label="Recommended"><RecCell r={r} /></Fact>
        <Fact label={F.CURRENT}><FinalFact f={r.final} /></Fact>
        {r.final?.isOverride && <Fact label={F.OVERRIDDEN}>{r.final.reason}{r.final.remark && <span className="text-ink-400"> · {r.final.remark}</span>}</Fact>}
      </div>
      {(r.final?.stale || r.final?.holdPassed) && <div className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-warn"><AlertTriangle className="size-3.5" />{r.final.stale ? F.STALE : F.HOLD_PASSED}</div>}

      <section className="mt-6">
        <SectionTitle>Dates (the first one filled wins)</SectionTitle>
        <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line text-[12.5px]">
          {dates.map(([key, label, v]) => (
            <div key={key} className={`flex items-center gap-3 px-3 py-2 ${r.deadlineSource === key ? 'bg-primary-soft/40' : ''}`}>
              <span className="flex-1">{label}</span>
              <span className="tnum">{v ? fmtDate(v) : <span className="text-ink-400">—</span>}</span>
              {r.deadlineSource === key && <Badge tone="primary">Used</Badge>}
            </div>
          ))}
        </div>
        <div className="mt-2 text-[11.5px] text-ink-400">Critical dispatch = deadline − lane days ({r.laneMode ?? 'no lane'}{r.laneDays !== null ? `, ${r.laneDays} d` : ''}). The engine (step 4) picks the cheapest mode that meets the date.</div>
      </section>

      <section className="mt-6">
        <SectionTitle>Open sale order in Uniware</SectionTitle>
        {r.uniware ? (
          <div className="grid grid-cols-3 gap-3 rounded-[var(--radius-card)] border border-line p-3 text-[12.5px] sm:grid-cols-6">
            {([['Total', r.uniware.total], ['Allocated', r.uniware.allocated], ['Unallocated', r.uniware.unallocated], ['In process', r.uniware.inProcess], ['Complete', r.uniware.complete], ['Cancelled', r.uniware.cancelled]] as const).map(([l, v]) => (
              <Fact key={l} label={l}><span className="tnum">{num(v)}</span></Fact>
            ))}
          </div>
        ) : <div className="text-[12.5px] text-ink-400">Not in the open B2B sale orders of the daily file (not created yet, already done, or the daily stock is not loaded).</div>}
      </section>

      <section className="mt-6">
        <SectionTitle>{PK.TITLE}</SectionTitle>
        <PackagesPanel uid={r.uid} pack={r.pack} pickListNo={r.pickListNo} />
      </section>

      <EnginePanel r={r} />

      <section className="mt-6">
        <SectionTitle>{F.LOG_TITLE}</SectionTitle>
        <ActivityLog uid={r.uid} />
      </section>
    </Drawer>
  )
}

// ---- engine parts (step 4) --------------------------------------------------------------------------------------------
function RecoCard({ today }: { today: string | null }) {
  const canEdit = useCanEditOpw()
  const qc = useQueryClient()
  const st = useQuery({ queryKey: ENGINE_KEY, queryFn: ({ signal }) => getOpwEngineStatus(signal) })
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const run = async () => {
    setBusy(true); setNote('')
    try { await runOpwEngine() } catch (e) { setNote(errorText(e)) } finally {
      setBusy(false)
      void qc.invalidateQueries({ queryKey: ENGINE_KEY }); void qc.invalidateQueries({ queryKey: OPEN_KEY })
    }
  }
  const cur = st.data?.current ?? null
  const old = cur?.dataDay && today ? daysTo(cur.dataDay, today) : 0
  const missing = cur?.summary ? Object.entries(cur.summary.missing).sort((a, b) => b[1] - a[1]) : []
  return (
    <Card className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="flex size-9 items-center justify-center rounded-full bg-primary-soft text-primary"><Sparkles className="size-4" /></div>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold text-ink-900">{T.RECO_TITLE}</div>
        <div className="text-[12px] text-ink-600">{cur?.runDay ? T.RECO_RUN(fmtShort(cur.runDay), cur.dataDay ? fmtShort(cur.dataDay) : null, cur.summary?.pos ?? 0) : T.RECO_NONE}</div>
        <EngineWarnings st={st.data} old={old} missing={missing} note={note} />
      </div>
      {canEdit && <Button icon={<RefreshCw className={`size-4 ${busy ? 'animate-spin' : ''}`} />} disabled={busy} onClick={() => void run()}>{busy ? T.RECO_RUNNING : T.RECO_BUTTON}</Button>}
    </Card>
  )
}

function EngineWarnings({ st, old, missing, note }: { st?: OpwEngineStatus; old: number; missing: [string, number][]; note: string }) {
  const lines: ReactNode[] = []
  if (note) lines.push(<span className="text-crit">{note}</span>)
  if (st?.lastAttempt?.status === 'failed') lines.push(<span className="text-crit">{T.RECO_FAILED(st.lastAttempt.error ?? '')}</span>)
  if (st?.stale) lines.push(<span className="text-warn">{T.RECO_STALE}</span>)
  if (old > 2) lines.push(<span className="text-warn">{T.RECO_OLD_DATA(old)}</span>)
  if (missing.length) lines.push(<span className="text-ink-600" title={missing.map(([k, n]) => `${k}: ${n} POs`).join('\n')}>{T.RECO_MISSING(missing.length)} ({missing.map(([k]) => k).join(', ')})</span>)
  if (!lines.length) return null
  return <div className="mt-1 flex flex-col gap-0.5 text-[11.5px]">{lines.map((l, i) => <div key={i} className="flex items-start gap-1"><AlertTriangle className="mt-0.5 size-3 shrink-0" />{l}</div>)}</div>
}

function TagBadge({ r }: { r: Row }) {
  if (!r.engine) return <span className="text-[12px] text-ink-400" title={T.RECO_NONE}>—</span>
  const t = OPW_TAG[r.engine.tag]
  return <span title={`${t?.help ?? ''}${r.engine.missing ? `\n${r.engine.missing} rule(s) not set` : ''}`}><Badge tone={t?.tone ?? 'neutral'}>{t?.label ?? r.engine.tag}</Badge></span>
}

/** Step 6: one pill per recommended action with its count (in this warehouse); click = filter, click again = all. */
function ActionPills({ rows, value, onPick }: { rows: Row[]; value: string | string[] | undefined; onPick: (v: string[] | undefined) => void }) {
  const counts = new Map<string, number>()
  for (const r of rows) counts.set(r.recText, (counts.get(r.recText) ?? 0) + 1)
  const order = [...Object.values(OPW_OPTION_LABEL), 'None', RT.AWAITING, NOT_RUN]
  const list = [...counts].sort(([a], [b]) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b)))
  const on = Array.isArray(value) && value.length === 1 ? value[0] : null
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-ink-400">{RT.BY_ACTION}</span>
      {list.map(([label, n]) => (
        <button key={label} type="button" onClick={() => onPick(on === label ? undefined : [label])} title={label === RT.AWAITING ? RT.AWAITING_HELP : undefined}
          className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold transition-colors ${on === label ? 'border-primary bg-primary text-white' : 'border-line bg-surface text-ink-600 hover:text-ink-900'}`}>
          {label} <span className={`tnum text-[11px] ${on === label ? 'text-white/80' : 'text-ink-400'}`}>{num(n)}</span>
        </button>
      ))}
    </div>
  )
}

function RecCell({ r }: { r: Row }) {
  const e = r.engine
  if (!e && r.recText === RT.AWAITING) return <span className="text-[12px] text-warn" title={RT.AWAITING_HELP}>{RT.AWAITING}</span>
  if (!e) return <span className="text-ink-400">—</span>
  if (!e.recommended) return <span className="text-[12px] text-ink-400">None</span>
  return (
    <div className="leading-tight">
      <div className="text-[12.5px] font-medium text-ink-900">{OPW_OPTION_LABEL[e.recommended] ?? e.recommended}</div>
      <div className="flex items-center gap-1 text-[11px] text-ink-400">{e.dispatchDay ? `dispatch ${fmtShort(e.dispatchDay)}` : ''}{e.mode && <ModeChip m={e.mode} tat={null} />}</div>
    </div>
  )
}

function LossCell({ r }: { r: Row }) {
  const e = r.engine
  if (!e) return <span className="text-ink-400">—</span>
  return (
    <div className="leading-tight">
      <div className={`tnum text-[12.5px] font-semibold ${e.lossValue > 0 ? 'text-crit' : 'text-ink-400'}`}>{e.lossValue > 0 ? inrShort(e.lossValue) : '₹0'}</div>
      {e.fillPct !== null && <div className="tnum text-[11px] text-ink-400">{e.fillPct}% filled</div>}
    </div>
  )
}

function EnginePanel({ r }: { r: Row }) {
  const q = useQuery({ queryKey: ['po-working', 'engine-po', r.uid, r.engine ? 1 : 0], queryFn: ({ signal }) => getOpwEnginePo(r.uid, signal), enabled: !!r.engine })
  if (!r.engine) return <section className="mt-6"><SectionTitle>Plan</SectionTitle><div className="text-[12.5px] text-ink-400">{r.recText === RT.AWAITING ? RT.AWAITING_HELP : T.RECO_NONE}</div></section>
  if (q.error) return <div className="mt-6 text-[12.5px] text-crit">{errorText(q.error)}</div>
  const d = q.data
  if (!d) return <div className="mt-6 text-[12.5px] text-ink-400">Loading the plan…</div>
  return (
    <>
      {(d.reasons?.length || d.missing?.length) ? (
        <section className="mt-6">
          <SectionTitle>Why</SectionTitle>
          <ul className="list-disc space-y-1 pl-5 text-[12.5px] text-ink-600">{(d.reasons ?? []).map((x) => <li key={x}>{x}</li>)}</ul>
          {!!d.missing?.length && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px]"><span className="text-ink-400">Not set in Masters & settings:</span>
              {d.missing.map((m) => <Badge key={m} tone="warn">{m}</Badge>)}</div>
          )}
        </section>
      ) : null}

      <section className="mt-6">
        <SectionTitle>{RT.HOW_TITLE}</SectionTitle>
        {d.decision && <div className="mb-2 rounded-[var(--radius-card)] border border-primary/30 bg-primary-soft/40 px-3 py-2 text-[12.5px] font-medium text-ink-900">{d.decision}</div>}
        <div className="mb-2 text-[11.5px] text-ink-400">{RT.HOW_SUB}</div>
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
          <table className="w-full text-[12.5px]">
            <thead className="bg-canvas text-left text-[11px] uppercase tracking-wide text-ink-400"><tr><th className="px-3 py-2">Option</th><th className="px-3 py-2">Dispatch</th><th className="px-3 py-2 text-right">Units</th><th className="px-3 py-2 text-right">Loss</th><th className="px-3 py-2">How the loss is worked out</th><th className="px-3 py-2">Why not</th></tr></thead>
            <tbody className="divide-y divide-line">
              {(d.options ?? []).map((o) => (
                <tr key={o.option} className={o.option === d.recommended ? 'bg-primary-soft/40' : o.feasible ? '' : 'text-ink-400'}>
                  <td className="px-3 py-2 font-medium">
                    {opwOptionText(o)}{o.option === d.recommended && <span className="ml-1.5"><Badge tone="primary">Recommended</Badge></span>}
                    <div className="text-[11px] font-normal text-ink-400">{o.note}</div>
                  </td>
                  <td className="px-3 py-2 tnum">{fmtShort(o.dispatchDay)}{o.mode && <span className="ml-1"><ModeChip m={o.mode} tat={null} /></span>}</td>
                  <td className="px-3 py-2 text-right tnum">{num(o.units)}</td>
                  <td className={`px-3 py-2 text-right tnum ${o.loss ? 'text-crit' : ''}`}>{o.loss === null ? 'depends on channel' : inrShort(o.loss)}</td>
                  <td className="px-3 py-2 text-[11.5px] text-ink-600">{o.basis ?? '—'}</td>
                  <td className="px-3 py-2 text-[11.5px] text-ink-600">{o.option === d.recommended ? '—' : o.whyNot ?? (o.feasible ? '—' : 'Not in time')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-1.5 text-[11.5px] text-ink-400">Last dispatch day {fmtShort(d.lastDispatch ?? null)}{d.packDay ? ` · pack on ${fmtShort(d.packDay)}` : ''}{d.capacityShort ? ' · packing capacity full' : ''}. Loss = value not sent; below the channel's minimum fill the whole PO counts.</div>
      </section>

      {!!d.timeline?.length && (
        <section className="mt-6">
          <SectionTitle>Day by day: what can go</SectionTitle>
          <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line text-[12.5px]">
            {d.timeline.map((t) => (
              <div key={`${t.day}-${t.note}`} className="flex items-center gap-3 px-3 py-2">
                <span className="w-16 tnum font-medium">{fmtShort(t.day)}</span>
                <span className="flex-1 text-ink-600">{t.note}</span>
                <span className="tnum">{num(t.units)} units · {inrShort(t.value)}</span>
                <span className={`w-24 text-right tnum ${t.loss ? 'text-crit' : 'text-ink-400'}`}>loss {inrShort(t.loss)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {!!d.lines?.length && (
        <section className="mt-6">
          <SectionTitle>SKUs: still to send vs stock</SectionTitle>
          <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
            <table className="w-full text-[12.5px]">
              <thead className="bg-canvas text-left text-[11px] uppercase tracking-wide text-ink-400"><tr><th className="px-3 py-2">SKU</th><th className="px-3 py-2 text-right">To send</th><th className="px-3 py-2 text-right">On shelf</th><th className="px-3 py-2">Coming</th><th className="px-3 py-2">Transfer</th><th className="px-3 py-2 text-right">Short</th></tr></thead>
              <tbody className="divide-y divide-line">
                {d.lines.map((l) => (
                  <tr key={l.sku}>
                    <td className="px-3 py-2 font-mono">{l.sku}<div className="text-[11px] font-sans text-ink-400">{num(l.ordered)} ordered{l.done ? ` · ${num(l.done)} done` : ''} · ₹{l.unitPrice.toFixed(2)}</div></td>
                    <td className="px-3 py-2 text-right tnum">{num(l.remaining)}</td>
                    <td className="px-3 py-2 text-right tnum">{num(l.now)}</td>
                    <td className="px-3 py-2 text-[11.5px]">{l.coming.length ? l.coming.map((c) => `${num(c.qty)} on ${fmtShort(c.day)}${c.what === 'virtual' ? ' (virtual)' : ''}`).join(', ') : '—'}</td>
                    <td className="px-3 py-2 text-[11.5px]">{l.transfers.length ? l.transfers.map((t) => `${num(t.qty)} from ${t.from}`).join(', ') : '—'}</td>
                    <td className={`px-3 py-2 text-right tnum ${l.short > 0 ? 'font-semibold text-crit' : 'text-ink-400'}`}>{num(Math.max(0, l.short))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <div className="mt-6 text-[11.5px] text-ink-400">Packages (step 9) come later. Plan from the run of {fmtShort(d.runDay)} on Uniware data of {fmtShort(d.dataDay)}.</div>
    </>
  )
}

// ---- small parts (as the design's working-ui) ------------------------------------------------------------------------
function CriticalDate({ d, today }: { d: string | null; today: string }) {
  if (!d) return <span className="text-[12px] text-ink-400" title="No appointment, expiry or closing TAT">No date</span>
  const n = daysTo(d, today)
  const late = n <= 0
  return (
    <div className="leading-tight">
      <div className={`tnum text-[12.5px] font-semibold ${late ? 'text-crit' : 'text-ink-900'}`}>{fmtShort(d)}</div>
      <div className={`text-[11px] ${late ? 'text-crit' : 'text-ink-400'}`}>{n < 0 ? `Overdue ${-n}d` : n === 0 ? 'Today' : `in ${n}d`}</div>
    </div>
  )
}

function Deadline({ r }: { r: Row }) {
  return (
    <div className="leading-tight">
      <div className="tnum text-[12.5px]">{fmtShort(r.deadline)}</div>
      <div className="text-[11px] text-ink-400">{r.deadlineText}</div>
    </div>
  )
}

const MODE_STYLE: Record<string, string> = {
  PTL: 'border-slate-200 bg-white text-slate-700', FTL: 'border-sky-200 bg-sky-50 text-sky-700',
  Train: 'border-violet-200 bg-violet-50 text-violet-700', Air: 'border-rose-200 bg-rose-50 text-rose-700',
}
function ModeChip({ m, tat }: { m: string; tat: number | null }) {
  const Icon = m === 'Air' ? Plane : m === 'Train' ? TrainFront : Truck
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${MODE_STYLE[m] ?? MODE_STYLE.PTL}`}>
      <Icon className="size-3" /> {m}{tat !== null && <span className="tnum font-medium opacity-70">· {tat}d</span>}
    </span>
  )
}

const QV = ({ q, v }: { q: number; v: number }) => (
  <div className="leading-tight">
    <div className={`tnum text-[12.5px] font-medium ${q ? 'text-ink-900' : 'text-ink-400'}`}>{num(q)}</div>
    <div className="tnum text-[11px] text-ink-400">{inrShort(v)}</div>
  </div>
)

function UniwareCell({ r }: { r: Row }) {
  if (!r.uniware) return <span className="text-[12px] text-ink-400">—</span>
  const u = r.uniware
  return (
    <div className="leading-tight" title={`Total ${u.total} · allocated ${u.allocated} · unallocated ${u.unallocated} · in process ${u.inProcess} · complete ${u.complete} · cancelled ${u.cancelled}`}>
      <div className="tnum text-[12.5px] font-medium text-ink-900">{num(u.allocated)} <span className="text-[11px] font-normal text-ink-400">allocated</span></div>
      <div className="tnum text-[11px] text-ink-400">{num(u.unallocated)} unallocated</div>
    </div>
  )
}

/** Take action (step 7): opens the dialog; a click never opens the row too. */
const ActBtn = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={(e) => { e.stopPropagation(); onClick() }}
    className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius)] border border-transparent bg-primary px-2.5 text-[12px] font-semibold text-white hover:opacity-90">
    {F.TAKE}
  </button>
)

/** Step 9: opens the PO drawer at its Packages section (packages are made in Uniware; read only here). */
const PackBtn = ({ n, onClick }: { n: number; onClick: () => void }) => (
  <button type="button" onClick={(e) => { e.stopPropagation(); onClick() }}
    className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius)] border border-line bg-surface px-2.5 text-[12px] font-semibold text-ink-900 hover:border-primary hover:text-primary">
    <Boxes className="size-3.5" />{PK.BUTTON(n)}
  </button>
)

function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="group relative inline-flex">
      <button type="button" className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] px-2 text-[13px] font-medium text-primary hover:bg-primary-soft/60">
        <Info className="size-4" /> {label}
      </button>
      <span className="invisible absolute left-0 top-full z-40 mt-1 w-[400px] rounded-[var(--radius-card)] border border-line bg-surface p-4 text-[12.5px] leading-relaxed text-ink-600 opacity-0 shadow-xl transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
        {children}
      </span>
    </span>
  )
}

function Rules({ maxAge }: { maxAge: number }) {
  return (
    <>
      <span className="mb-2 block text-[13px] font-semibold text-ink-900">{T.RULES_LABEL}</span>
      <ol className="list-decimal space-y-1.5 pl-4">
        <li>Open PO = active in PO Overview, no dispatch date, not cancelled / dispatched / delivered, PO date in the last {maxAge} days.</li>
        <li>Deadline = Current appointment date, else First appointment date (COPT), else PO expiry date, else PO date + the channel&apos;s closing TAT (Masters & settings).</li>
        <li>Critical dispatch = deadline − lane days (warehouse → rate city of the location&apos;s pincode / city). Red = due today or overdue.</li>
        <li>Engine: POs in order of last dispatch day, partial picklist first, channel priority, bigger value. Stock on the shelf first (B2B only fresh stock), then stock coming in time (purchase orders, putaway), then a transfer from another mother warehouse.</li>
        <li>A PO that cannot reach its channel&apos;s minimum fill in time gives its stock to POs it can save; it is saved again only when the total loss goes down. Loss = value not sent (the whole PO below the minimum fill).</li>
      </ol>
    </>
  )
}

function EmptyState({ icon, title, sub }: { icon: ReactNode; title: string; sub: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[var(--radius-card)] border border-dashed border-line bg-surface px-6 py-14 text-center">
      <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-alt text-ink-400">{icon}</div>
      <div className="text-[14px] font-semibold text-ink-900">{title}</div>
      <div className="mt-1 max-w-md text-[12.5px] text-ink-600">{sub}</div>
    </div>
  )
}

const Stat = ({ label, value, dot, hint }: { label: string; value: string; dot: string; hint?: string }) => (
  <div className="px-4 py-2.5">
    <div className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-wide text-ink-400"><span className={`size-1.5 rounded-full ${dot}`} />{label}</div>
    <div className="mt-0.5 flex items-baseline gap-1.5"><span className="tnum text-[17px] font-semibold text-ink-900">{value}</span>{hint && <span className="truncate text-[11px] text-ink-400">{hint}</span>}</div>
  </div>
)
const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0"><div className="text-[11px] text-ink-400">{label}</div><div className="mt-0.5 text-[13px] text-ink-900">{children}</div></div>
)
const SectionTitle = ({ children }: { children: ReactNode }) => <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-600">{children}</h3>
