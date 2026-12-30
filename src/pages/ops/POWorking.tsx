import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCheck, ClipboardList, Clock, Flag, PencilLine, RotateCcw, Inbox, Boxes, IndianRupee, Info, Plane, RefreshCw, Sparkles, TrainFront, Truck, Warehouse } from 'lucide-react'
import { acceptOpwRecommended, escalateOpwPo, getOpwEnginePo, getOpwEngineStatus, listOpwOpenPos, runOpwEngine, setOpwDate, type OpwDateField, type OpwEngineStatus, type OpwOpenPo, type OpwEngineLine, type OpwOpenPos, type OpwOutcome } from '../../api/poWorking'
import { Button, Card, Drawer, PageTitle } from '../../components/ui'
import { DataGrid, FilterPanel, SectionToolbar, applyFilters, exportRows, exportRowsExcel, inputCls, useSection, type FilterDef } from '../../components/kit'
import { Reveal } from '../../components/shell'
import { ActionBar, BarWarn, FloatingNote } from '../../components/ActionBar'
import { type OpwGroupAction, OPW_DECIDE, OPW_PARTIAL as PP, OPW_TODAY as TD, OPW_PARTIAL_TEXT as PT, OPW_GROUP_TEXT as GT, OPW_BLOCKERS, OPW_CARD_TEXT as CARD, OPW_CLASS, OPW_CLASS_TEXT as CT, OPW_DATE_TEXT as DT, OPW_DEADLINE_LABEL, OPW_OUTCOME_TEXT as OT, OPW_SCOPE_TEXT as ST, OPW_SKU_PIVOT_TEXT as PV, OPW_FINAL_TEXT as F, OPW_OPTION_LABEL, OPW_PACK_TEXT as PK, OPW_PO_STATUS, OPW_PO_STATUS_TEXT as PS, OPW_PICKLIST_TEXT, OPW_PO_TEXT as T, OPW_RECO_TEXT as RT, OPW_TAG, opwOptionText } from '../../constants/poWorking'
import { PATHS, PO_WORKING_TAB_LABEL, PO_WORKING_TAB_PARAM, PO_WORKING_TABS, type PoWorkingTab } from '../../constants/pages'
import { errorText } from '../../lib/friendlyError'
import { finalState, OPW_KEYS, useCanEditOpw } from '../../lib/opwFinal'
import { fmtDate, statusTone, type ColKind } from '../../lib/ops'
import { inScope, useOpwScope } from '../../lib/opwScope'
import { useUrlParam } from '../../lib/urlState'
import { AccuracyCard, ActivityLog, FinalCell, FinalFact, TakeActionModal } from './OpwFinalAction'
import OpwCapacity from './OpwCapacity'
import { GroupActionDialog } from './OpwGroupAction'
import { SkuDecide } from './OpwSkuDecide'
import OpwComplete from './OpwComplete'
import { OpwPartial, OpwTodayBoard, type PartialBy, type PartialLook } from './OpwPartial'
import OpwMasters from './OpwMasters'
import { PackagesPanel, PoStatusCell, ShipmentCell } from './OpwPackages'
import OpwSkuShort from './OpwSkuShort'
import OpwTransfers from './OpwTransfers'
import OpwPlanning from './OpwPlanning'
import OpwStock from './OpwStock'
import { PicklistDialog } from './OpwPicklist'
import { OpwAttention, OpwBadge as Badge, OpwChipRow, OpwEmpty, OpwHeading, OpwHelp, OpwLoading, OpwNote, OpwSummary, OpwFade, OpwSeg, OpwTabs, type OpwTone } from './OpwUi'

/** Days from the stock's data day to today (both YYYY-MM-DD). */
const stockAgeDays = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)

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

type Row = OpwOpenPo & { fullQty: number; fullValue: number; fullGmvValue: number; o: OpwOutcome | null; oPoQty: number | null; oPoValue: number | null; oGmv: number | null; oAvail: number | null; oShelfOnly: boolean; oAllocated: number | null; oLossPo: number | null; oLossGmv: number | null;
  oFillNow: number | null; oFillHold: number | null; oHoldDays: number | null; oWhyHold: string; oHoldQty: number | null; oCancelQty: number | null; oCancelLoss: number | null;
  workingDate: string | null; dispatchDate: string | null; modeText: string; classText: string; classRank: number; escalatedText: string; blockText: string; poStatusText: string; shipmentsText: string; ship1: string; ship2: string; ship3: string; poTypeText: string; deadlineText: string; laneText: string; tagText: string; recText: string; finalText: string; finalState: string; overrideReason: string }
/** Tags with nothing to decide (backend: no final action). */
const NO_ACTION_TAGS = ['done', 'not_mother']
/** Nothing to do on this row (done in Uniware, not a mother warehouse, or decided): it steps back in the table. */
/** Tester 2026-12-16: Uniware already has every unit allocated / in process / complete: nothing left to plan or decide. */
const inUniware = (r: { engine?: { tag: string } | null }) => r.engine?.tag === 'done'
/** 2026-12-22 (screenshot): POs on a store warehouse are not planned: no class, no Critical, out of the counts. */
const notMother = (r: { engine?: { tag: string } | null }) => r.engine?.tag === 'not_mother'
const unplanned = (r: { engine?: { tag: string } | null }) => inUniware(r) || notMother(r)
const isQuiet = (r: Row) => (!!r.engine && NO_ACTION_TAGS.includes(r.engine.tag)) || r.finalState === F.STATE.ACCEPTED || r.finalState === F.STATE.OVERRIDDEN

/** A shipment for Excel: 'Packed (SP/1)'; the third names the rest too. */
const shipText = (r: OpwOpenPo, i: number) => (i < 2 ? r.poStatus.shipments.slice(i, i + 1) : r.poStatus.shipments.slice(i))
  .map((x) => `${OPW_PO_STATUS[x.status]?.label ?? x.status} (${x.code})`).join(', ')
/** Fixed columns (px): working, dispatch, PO number, channel, PO status. */
const OPEN_WIDTHS = [132, 132, 184, 132, 148]
const OPEN_KEY = OPW_KEYS.OPEN
const ENGINE_KEY = OPW_KEYS.ENGINE
const NOT_RUN = 'Not run'
/** ?po=<uid> opens that PO's drawer (from Table capacity). */
const PO_PARAM = 'po'
const DAY_MS = 86_400_000
/** What the search box looks through. */
const SEARCH_KEYS: (keyof Row)[] = ['poNumber', 'channel', 'location', 'city', 'saleOrderCode']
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
    <div className="opw space-y-6">
      <PageTitle title={T.TITLE} sub={T.SUB} />

      <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
        <RecoCard today={open.data?.today ?? null} />
        <AccuracyCard />
      </div>

      <OpwTabs value={tab} onChange={setTab} tabs={tabs.map((k) => ({ key: k, label: PO_WORKING_TAB_LABEL[k], count: k === PO_WORKING_TABS.POS ? count : undefined }))} />

      <div key={tab} className="opw-enter">
        {tab === PO_WORKING_TABS.MASTERS ? <OpwMasters />
          : tab === PO_WORKING_TABS.COMPLETE ? <OpwComplete />
          : tab === PO_WORKING_TABS.STOCK ? <OpwStock />
            : tab === PO_WORKING_TABS.SKUS_SHORT ? <OpwSkuShort />
            : tab === PO_WORKING_TABS.PLANNING ? <OpwPlanning />
            : tab === PO_WORKING_TABS.TRANSFERS ? <OpwTransfers onOpenPo={(uid) => { setOpenUid(String(uid)); setTab(PO_WORKING_TABS.POS) }} />
              : tab === PO_WORKING_TABS.CAPACITY ? <OpwCapacity onOpenPo={(uid) => { setOpenUid(String(uid)); setTab(PO_WORKING_TABS.POS) }} />
                : open.error ? <OpwNote tone="crit" icon={<AlertTriangle />}>{errorText(open.error)}</OpwNote>
                  : !open.data ? <OpwLoading />
                    : <POLevel data={open.data} openUid={openUid} onClosePo={() => setOpenUid('')} />}
      </div>
    </div>
  )
}

// ---- PO level ---------------------------------------------------------------------------------------------------------
function POLevel({ data, openUid, onClosePo }: { data: OpwOpenPos; openUid: string; onClosePo: () => void }) {
  const today = data.today
  const qc = useQueryClient()
  const canEdit = useCanEditOpw()
  const scope = useOpwScope()
  const [sel, setSel] = useState<Row | null>(null)
  const [acting, setActing] = useState<Row | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [picking, setPicking] = useState<number[] | null>(null)
  const [grouping, setGrouping] = useState<{ action: OpwGroupAction; label: string; uids: number[] } | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  // PM design 2026-12-29: Partial POs by PO or by SKU, as a board, a list or the full table (kept in the address)
  const [by, setBy] = useUrlParam<PartialBy>(PATHS.PO_WORKING, PP.PARAM.BY, (v) => (Object.values(PP.BY) as string[]).includes(v), PP.BY.PO)
  const [look, setLook] = useUrlParam<PartialLook>(PATHS.PO_WORKING, PP.PARAM.LOOK, (v) => (Object.values(PP.LOOK) as string[]).includes(v), PP.LOOK.BOARD)
  const [bulkNote, setBulkNote] = useState('')
  const [todayLook, setTodayLook] = useUrlParam<'table' | 'board'>(PATHS.PO_WORKING, TD.PARAM, (v) => (Object.values(TD.LOOK) as string[]).includes(v), TD.LOOK.TABLE)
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
    // PM 2026-12-28: the PO's status in Uniware = the lowest of its shipments, each shipment on its own (read only)
    poStatusText: OPW_PO_STATUS[r.poStatus.status]?.label ?? r.poStatus.status,
    shipmentsText: r.poStatus.shipments.length > 1 ? PS.MULTI : r.poStatus.shipments.length ? PS.SINGLE : PS.NONE,
    ship1: shipText(r, 0), ship2: shipText(r, 1), ship3: shipText(r, 2),
    // board 2026-12-15: Critical / Priority / Normal from the engine run
    // rollout step A: class, dates and mode worked out live by the backend (an edit / new appointment shows at once)
    classText: inUniware(r) ? CT.IN_UNIWARE : notMother(r) ? CT.NOT_PLANNED : OPW_CLASS[r.dates.poClass]?.label ?? r.dates.poClass,
    classRank: unplanned(r) ? 8 : OPW_CLASS[r.dates.poClass]?.rank ?? 9,
    workingDate: r.dates.workingDate, dispatchDate: r.dates.dispatchDate,
    // rollout step C: the ten outcome numbers of the engine run (flat, so the export and the filters can use them)
    ...outcomeFields(r.engine?.outcome ?? null, r.uniware),
    // PM 2026-12-28: PO qty / value / GMV = the PO's own on every row, never what is left to send (0 on a finished PO);
    // the balance moved to another PO (latest qty 0) = as the PO came
    ...(r.orderedQty ? { fullQty: r.orderedQty, fullValue: r.orderedValue, fullGmvValue: r.orderedGmv ?? 0 }
      : { fullQty: r.originalQty ?? 0, fullValue: r.originalValue ?? 0, fullGmvValue: r.originalGmv ?? 0 }),
    modeText: r.dates.pickup ? 'Pickup' : r.dates.mode ?? (r.dates.noMode ? DT.NO_MODE : DT.NO_LANE),
    escalatedText: r.escalation ? r.escalation.note : '',
    blockText: blockTextOf(r),
  })), [data])
  // rollout step B: warehouse + channel picks (in the address, shared with the other tabs); several per row, rows AND
  const whKey = scope.warehouses.join('~')
  const chKey = scope.channels.join('~')
  const rows = useMemo(() => all.filter((r) => inScope(scope.warehouses, r.warehouse) && inScope(scope.channels, r.channel)), [all, whKey, chKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = sel ?? (openUid ? all.find((x) => String(x.uid) === openUid) ?? null : null)
  const sec = useSection<Row>(rows, SEARCH_KEYS)
  // counts on each chip row = the rows the OTHER rows, the search and the filter panel leave
  const recPick = Array.isArray(sec.filters.recText) ? sec.filters.recText : []
  const chipCounts = useMemo(() => {
    const needle = sec.q.trim().toLowerCase()
    const others = Object.fromEntries(Object.entries(sec.filters).filter(([k]) => k !== 'recText'))
    const base = applyFilters(needle ? all.filter((r) => SEARCH_KEYS.some((k) => String((r[k] as string | number | null) ?? '').toLowerCase().includes(needle))) : all, others)
    const recOk = (r: Row) => !recPick.length || recPick.includes(r.recText)
    const tally = (list: Row[], key: (r: Row) => string) => { const m = new Map<string, number>(); for (const r of list) m.set(key(r), (m.get(key(r)) ?? 0) + 1); return m }
    const byWh = base.filter((r) => inScope(scope.channels, r.channel) && recOk(r))
    const byCh = base.filter((r) => inScope(scope.warehouses, r.warehouse) && recOk(r))
    const byRec = base.filter((r) => inScope(scope.warehouses, r.warehouse) && inScope(scope.channels, r.channel))
    return { wh: tally(byWh, (r) => r.warehouse ?? ''), whAll: byWh.length, ch: tally(byCh, (r) => r.channel ?? ''), chAll: byCh.length, rec: tally(byRec, (r) => r.recText), recAll: byRec.length }
  }, [all, sec.q, sec.filters, whKey, chKey]) // eslint-disable-line react-hooks/exhaustive-deps
  // chip order = open POs overall, highest first (stays put while picking); live counts beside them
  const whItems = useMemo(() => [...data.warehouses].sort((a, b) => b.count - a.count).map((w) => ({
    key: w.code, label: w.code || ST.NO_WAREHOUSE, count: chipCounts.wh.get(w.code) ?? 0, dashed: !w.isMother, title: w.isMother ? undefined : ST.NOT_MOTHER,
  })).filter((w) => w.count > 0 || scope.warehouses.includes(w.key)), [data.warehouses, chipCounts, whKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const chItems = useMemo(() => {
    const overall = new Map<string, number>()
    for (const r of all) overall.set(r.channel ?? '', (overall.get(r.channel ?? '') ?? 0) + 1)
    return [...overall].sort((a, b) => b[1] - a[1]).map(([c]) => ({ key: c, label: c || ST.NO_CHANNEL, count: chipCounts.ch.get(c) ?? 0, dashed: !c }))
      .filter((c) => c.count > 0 || scope.channels.includes(c.key))
  }, [all, chipCounts, chKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const recItems = useMemo(() => {
    const order = [...Object.values(OPW_OPTION_LABEL), 'None', RT.AWAITING, NOT_RUN]
    const rank = (x: string) => (order.indexOf(x) < 0 ? 99 : order.indexOf(x))
    return [...chipCounts.rec].sort(([a], [b]) => rank(a) - rank(b)).map(([label, n]) => ({ key: label, label, count: n, title: label === RT.AWAITING ? RT.AWAITING_HELP : undefined }))
  }, [chipCounts])
  const opts = (k: 'group' | 'poTypeText' | 'status' | 'laneText' | 'modeText') => [...new Set(all.map((r) => r[k]).filter(Boolean))].sort()
  const defs: FilterDef[] = [
    { key: 'classText', label: CT.COLUMN, type: 'multi', options: [...Object.values(OPW_CLASS).map((c) => c.label), CT.IN_UNIWARE, CT.NONE] },
    { key: 'blockText', label: CARD.COLUMN, type: 'multi', options: [CARD.FULL, ...Object.values(OPW_BLOCKERS).map((b) => b.label), CARD.UNKNOWN] },
    { key: 'tagText', label: 'Tag', type: 'multi', options: [...new Set(all.map((r) => r.tagText))].sort() },
    { key: 'recText', label: 'Recommended', type: 'multi', options: [...new Set(all.map((r) => r.recText))].sort() },
    { key: 'finalText', label: F.FILTER_FINAL, type: 'multi', options: [...new Set(all.map((r) => r.finalText))].sort() },
    { key: 'finalState', label: F.FILTER_STATE, type: 'multi', options: Object.values(F.STATE) },
    { key: 'poStatusText', label: PS.COLUMN, type: 'multi', options: Object.values(OPW_PO_STATUS).map((x) => x.label) },
    { key: 'shipmentsText', label: PS.SHIPMENTS_FILTER, type: 'multi', options: [PS.MULTI, PS.SINGLE, PS.NONE] },
    { key: 'group', label: 'Group', type: 'multi', options: opts('group') },
    { key: 'poTypeText', label: 'PO type', type: 'multi', options: opts('poTypeText') },
    { key: 'status', label: PS.WORK_STATUS, type: 'multi', options: opts('status') },
    { key: 'deadlineText', label: ST.DEADLINE_FROM, type: 'multi', options: Object.values(OPW_DEADLINE_LABEL) },
    { key: 'modeText', label: 'Recommended mode', type: 'multi', options: opts('modeText') },
    // rollout step B: one from - to field per date (two clicks, quick picks)
    { key: 'workingDate', label: DT.WORKING, type: 'dateRange', fromKey: 'workingDateFrom', toKey: 'workingDateTo', presets: true },
    { key: 'dispatchDate', label: DT.DISPATCH, type: 'dateRange', fromKey: 'dispatchDateFrom', toKey: 'dispatchDateTo', presets: true },
    { key: 'poDate', label: DT.PO_DATE, type: 'dateRange', fromKey: 'poDateFrom', toKey: 'poDateTo', presets: true },
    { key: 'currentAppointment', label: DT.APPOINTMENT, type: 'dateRange', fromKey: 'currentAppointmentFrom', toKey: 'currentAppointmentTo', presets: true },
  ]
  // POSTFG-64: a tile filters the list; pressed again = those filters off
  const isOn = (patch: Record<string, unknown>) => Object.entries(patch).every(([k, v]) => JSON.stringify(sec.filters[k]) === JSON.stringify(v))
  const toggle = (patch: Record<string, unknown>) => {
    const rest = Object.fromEntries(Object.entries(sec.filters).filter(([k]) => !(k in patch)))
    sec.setFilters((isOn(patch) ? rest : { ...rest, ...patch }) as typeof sec.filters)
  }
  const until = new Date(Date.parse(`${today}T00:00:00Z`) + CARD.PARTIAL_DAYS * DAY_MS).toISOString().slice(0, 10)
  const TODAY = { workingDateTo: today, blockText: [CARD.FULL] }
  const PARTIAL_TEXTS = [...Object.values(OPW_BLOCKERS).map((b) => b.label), CARD.UNKNOWN]
  const PARTIAL = { workingDateTo: until, blockText: PARTIAL_TEXTS }
  const CRITICAL = { classText: [OPW_CLASS.critical.label] }
  const picked = Array.isArray(sec.filters.blockText) ? sec.filters.blockText : []
  const partialOn = sec.filters.workingDateTo === until && picked.length > 0 && !picked.includes(CARD.FULL)
  // partial POs: the group with the most value at risk first, inside it the biggest value, then criticality
  const f = useMemo(() => {
    if (!partialOn) return sec.filtered
    const total = new Map<string, number>()
    for (const r of sec.filtered) total.set(r.blockText, (total.get(r.blockText) ?? 0) + (r.oLossPo ?? 0))
    return [...sec.filtered].sort((a, b) => (total.get(b.blockText) ?? 0) - (total.get(a.blockText) ?? 0) || a.blockText.localeCompare(b.blockText) || (b.oLossPo ?? 0) - (a.oLossPo ?? 0) || a.classRank - b.classRank)
  }, [sec.filtered, partialOn])
  // the tiles count what the warehouse / channel picks and the search leave, whatever tile is on
  const needleNow = sec.q.trim().toLowerCase()
  const inView = needleNow ? rows.filter((r) => SEARCH_KEYS.some((k) => String((r[k] as string | number | null) ?? '').toLowerCase().includes(needleNow))) : rows
  const todayRows = inView.filter((r) => r.blockText === CARD.FULL && !!r.workingDate && r.workingDate <= today)
  const partialRows = inView.filter((r) => PARTIAL_TEXTS.includes(r.blockText) && !!r.workingDate && r.workingDate <= until)
  const criticalRows = inView.filter((r) => r.classText === OPW_CLASS.critical.label)
  const groups = [...Object.entries(OPW_BLOCKERS).map(([key, b]) => ({ key, ...b })), { key: 'unknown', label: CARD.UNKNOWN, help: CARD.OLD_RUN, actions: null }]
    .map((b) => { const list = partialRows.filter((r) => r.blockText === b.label); return { ...b, list, loss: list.reduce((a, r) => a + (r.oLossPo ?? 0), 0) } })
    .filter((g) => g.list.length).sort((a, b) => b.loss - a.loss)
  // the board and the list group exactly the POs the table would show (warehouse, channel, search, every filter)
  const partialView = partialOn && look !== PP.LOOK.TABLE
  const shownGroups = useMemo(() => [...Object.entries(OPW_BLOCKERS).map(([key, b]) => ({ key, ...b })), { key: 'unknown', label: CARD.UNKNOWN, help: CARD.OLD_RUN, actions: null }]
    .map((b) => { const list = partialView ? f.filter((r) => r.blockText === b.label) : []; return { ...b, list, loss: list.reduce((a, r) => a + (r.oLossPo ?? 0), 0) } })
    .filter((g) => g.list.length).sort((a, b) => b.loss - a.loss), [f, partialView])
  const working = f.filter((r) => WORKING_STATUSES.includes(r.status)).length
  const ran = f.some((r) => r.engine)
  const ready = f.filter((r) => r.engine?.tag === 'ready')
  const partial = f.filter((r) => r.engine && ['hold', 'transfer', 'short'].includes(r.engine.tag))
  // POSTFG-64: the card = the total of the Loss column (nothing more arrives); after the recommended actions = the small line
  const lossSum = f.reduce((a, r) => a + (r.oLossPo ?? 0), 0)
  const lossAfter = f.reduce((a, r) => a + (r.engine?.lossValue ?? 0), 0)
  const lossPos = f.filter((r) => (r.oLossPo ?? 0) > 0).length
  const critical = f.filter((r) => !unplanned(r) && r.dates.poClass === 'critical').length
  const priority = f.filter((r) => !unplanned(r) && r.dates.poClass === 'priority').length
  const notRun = { value: 'Not run yet', count: 1, hint: T.RECO_BUTTON }

  const cols: [string, keyof Row, ColKind][] = [
    [DT.WORKING, 'workingDate', 'date'], [DT.DISPATCH, 'dispatchDate', 'date'], ['PO number', 'poNumber', 'mono'], ['Channel', 'channel', 'text'], [PS.COLUMN, 'poStatusText', 'text'],
  ]
  const exportCols: [string, keyof Row, ColKind][] = [
    ...cols,
    [OT.PO_QTY, 'fullQty', 'num'], [OT.PO_VALUE, 'fullValue', 'money'], [OT.GMV, 'fullGmvValue', 'money'],
    [OT.EXPORT_LEFT, 'oPoQty', 'num'], [OT.EXPORT_LEFT_VALUE, 'oPoValue', 'money'], [OT.EXPORT_LEFT_GMV, 'oGmv', 'money'], [OT.AVAILABLE, 'oAvail', 'num'], [OT.ALLOCATED, 'oAllocated', 'num'],
    [OT.LOSS, 'oLossPo', 'money'], [OT.EXPORT_LOSS_GMV, 'oLossGmv', 'money'], [OT.FILL_NOW, 'oFillNow', 'num'], [OT.FILL_HOLD, 'oFillHold', 'num'],
    [OT.HOLD_DAYS, 'oHoldDays', 'num'], [OT.WHY_HOLD, 'oWhyHold', 'text'], [OT.EXPORT_HOLD_QTY, 'oHoldQty', 'num'], [OT.CANCEL, 'oCancelQty', 'num'], [OT.EXPORT_CANCEL_LOSS, 'oCancelLoss', 'money'],
    [CARD.COLUMN, 'blockText', 'text'], ['PO date', 'poDate', 'date'], ['Location', 'location', 'text'], ['Warehouse', 'warehouse', 'mono'],
    ['Recommended mode', 'modeText', 'text'], ['Critical dispatch (fastest mode)', 'criticalDispatch', 'date'], ['Class', 'classText', 'text'], [PS.WORK_STATUS, 'status', 'text'], ['Group', 'group', 'text'], ['PO type', 'poTypeText', 'text'], ['City', 'city', 'text'], ['Rate city', 'rateCity', 'text'], ['Rate city from', 'rateCityFrom', 'text'],
    ['Deadline', 'deadline', 'date'], ['Deadline from', 'deadlineText', 'text'], ['Why projected', 'projectedNote', 'text'], ['Escalated (note)', 'escalatedText', 'text'], ['Current appointment', 'currentAppointment', 'date'],
    ['First appointment (COPT)', 'firstAppointment', 'date'], ['PO expiry', 'expiry', 'date'], ['Closing TAT (days)', 'closingTatDays', 'num'],
    ['Lane mode', 'laneText', 'text'], ['Lane days', 'laneDays', 'num'], ['Ordered qty', 'orderedQty', 'num'], ['Ordered value', 'orderedValue', 'money'],
    ['Lines', 'lines', 'num'], ['Sale order', 'saleOrderCode', 'mono'], ['Tag', 'tagText', 'text'], ['Recommended', 'recText', 'text'],
    ['Final action', 'finalText', 'text'], ['Decision', 'finalState', 'text'], ['Override reason', 'overrideReason', 'text'],
    [PS.SHIPMENT(1), 'ship1', 'text'], [PS.SHIPMENT(2), 'ship2', 'text'], [PS.SHIPMENT(3), 'ship3', 'text'], ['Pick list no', 'pickListNo', 'mono'],
  ]

  return (
    <div className="space-y-5">
      <OpwAttention items={[
        { key: 'today', tone: 'primary', icon: <Clock />, ...(ran ? { value: num(todayRows.length), count: todayRows.length, hint: CARD.TODAY_HINT(todayRows.filter((r) => (r.workingDate ?? today) < today).length), onClick: () => toggle(TODAY), active: isOn(TODAY) } : notRun), label: CARD.TODAY },
        { key: 'partial', tone: ran ? 'warn' : 'neutral', icon: <Boxes />, ...(ran ? { value: num(partialRows.length), count: partialRows.length, hint: CARD.PARTIAL_HINT, onClick: () => toggle(PARTIAL), active: isOn(PARTIAL) } : notRun), label: CARD.PARTIAL },
        { key: 'critical', tone: 'crit', icon: <AlertTriangle />, value: num(criticalRows.length), count: criticalRows.length, label: CARD.CRITICAL, hint: CARD.CRITICAL_HINT, onClick: () => toggle(CRITICAL), active: isOn(CRITICAL) },
        { key: 'loss', tone: ran ? 'crit' : 'neutral', icon: <IndianRupee />, label: OT.HELP.LOSS_CARD, ...(ran ? { value: inrShort(lossSum), count: lossSum > 0 ? 1 : 0, hint: OT.HELP.LOSS_CARD_HINT(num(lossPos), inrShort(lossAfter)) } : notRun) },
      ]} />
      {partialOn && look === PP.LOOK.TABLE && groups.length > 0 && (
        <section className="opw-box opw-list text-[12.5px]" aria-label={CARD.GROUPS}>
          <div className="flex items-center justify-between px-3 py-2 font-semibold"><span>{CARD.GROUPS}</span>
            {!isOn(PARTIAL) && <Button onClick={() => sec.setFilters({ ...sec.filters, ...PARTIAL })}>{CARD.GROUP_ALL}</Button>}
          </div>
          {groups.map((g) => {
            const only = picked.length === 1 && picked[0] === g.label
            return (
              <div key={g.key} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5 ${only ? 'opw-hl' : ''}`}>
                <button type="button" className="min-w-0 flex-1 text-left" aria-pressed={only} onClick={() => sec.setFilters({ ...sec.filters, blockText: only ? PARTIAL_TEXTS : [g.label] })}>
                  <span className="font-medium">{g.label}</span> <span className="text-ink-600">{g.help}</span>
                </button>
                <span className="tnum">{CARD.POS(g.list.length)}</span>
                <span className="tnum w-32 text-right font-semibold text-crit">{CARD.AT_RISK(inrShort(g.loss))}</span>
                {canEdit && !!data.engineRunId && g.actions?.map((a) => <Button key={a} onClick={() => setGrouping({ action: a, label: g.label, uids: g.list.map((r) => r.uid) })}>{GT.LABEL[a]}</Button>)}
              </div>
            )
          })}
        </section>
      )}
      <OpwSummary items={[
        { label: 'open POs', value: num(f.length) },
        { label: CT.SUMMARY, value: ran ? `${num(critical)} critical · ${num(priority)}` : '—' },
        { label: OT.FILL_SUMMARY, value: fillOf(f), title: OT.HELP.FILL_NOW },
        { label: 'open value', value: inrShort(f.reduce((a, r) => a + r.orderedValue, 0)), title: `${num(f.reduce((a, r) => a + r.orderedQty, 0))} units` },
        { label: 'ready to send', value: ran ? `${num(ready.length)} · ${inrShort(ready.reduce((a, r) => a + (r.engine?.sendValue ?? 0), 0))}` : '—' },
        { label: 'hold / transfer / short', value: ran ? num(partial.length) : '—' },
        { label: 'picking / packed', value: num(working) },
      ]} />

      <SectionToolbar q={sec.q} setQ={sec.setQ} placeholder={T.SEARCH} filtersOpen={sec.open} onToggleFilters={() => sec.setOpen(!sec.open)} activeFilters={sec.active}
        entity="Open PO Working" hideUpload
        onExport={(e) => (e === 'xls' ? exportRowsExcel(`open_po_working_${today}`, exportCols, f) : exportRows(`open_po_working_${today}`, e, exportCols, f))}
        extra={<InfoTip label={T.RULES_LABEL}><Rules maxAge={data.maxAgeDays} /></InfoTip>} />
      <Reveal open={sec.open}><FilterPanel defs={defs} value={sec.filters} onApply={sec.setFilters} onClose={() => sec.setOpen(false)} /></Reveal>

      <div className="space-y-2">
        <OpwChipRow label={ST.WAREHOUSE} items={whItems} value={scope.warehouses} onChange={scope.setWarehouses} allCount={chipCounts.whAll} />
        <OpwChipRow label={ST.CHANNEL} items={chItems} value={scope.channels} onChange={scope.setChannels} allCount={chipCounts.chAll} />
        {ran && <OpwChipRow label={RT.BY_ACTION} items={recItems} value={recPick} allCount={chipCounts.recAll}
          onChange={(v) => { const { recText: _old, ...rest } = sec.filters; sec.setFilters(v.length ? { ...rest, recText: v } : rest) }} />}
      </div>
      <div className="text-[12px] text-ink-600">{data.stock?.dataDay ? T.STOCK_AS_OF(data.stock.dataDay) : T.NO_STOCK}</div>
      {data.stock?.dataDay && stockAgeDays(data.stock.dataDay, today) > 1 && <OpwNote tone="crit" icon={<AlertTriangle />}>{T.STOCK_STALE(data.stock.dataDay, stockAgeDays(data.stock.dataDay, today))}</OpwNote>}
      {data.truncated && <OpwNote tone="warn" icon={<AlertTriangle />}>{T.TRUNCATED(data.rows.length)}</OpwNote>}
      {!!(data.doneInUniware || data.complete) && <OpwNote icon={<Info />}>{T.DONE_IN_UNIWARE((data.doneInUniware ?? 0) + (data.complete ?? 0))}</OpwNote>}
      <FloatingNote text={bulkNote} onClose={() => setBulkNote('')} />
      {canEdit && (
        <ActionBar count={ticked.size} onClear={() => setTicked(new Set())}>
          <Button variant="primary" icon={<CheckCheck className="size-3.5" />} disabled={bulkBusy || !data.engineRunId} onClick={() => void acceptTicked()}>
            {bulkBusy ? F.ACCEPTING : F.ACCEPT(ticked.size)}
          </Button>
          {ticked.size > 0 && <Button icon={<ClipboardList className="size-3.5" />} onClick={() => setPicking([...ticked].map(Number))}>{OPW_PICKLIST_TEXT.BUTTON(ticked.size)}</Button>}
          {!data.engineRunId && <BarWarn>{F.NO_RUN}</BarWarn>}
        </ActionBar>
      )}

      {grouping && !!data.engineRunId && <GroupActionDialog {...grouping} runId={data.engineRunId} today={today} onClose={() => setGrouping(null)} />}
      {picking && <PicklistDialog uids={picking} onClose={() => setPicking(null)} onDone={() => setTicked(new Set())} />}
      {partialOn && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {partialView && <OpwSeg value={by} onChange={setBy} options={[{ key: PP.BY.PO, label: PT.PO }, { key: PP.BY.SKU, label: PT.SKU }]} />}
          <OpwSeg value={look} onChange={setLook} options={[{ key: PP.LOOK.BOARD, label: PT.BOARD }, { key: PP.LOOK.LIST, label: PT.LIST }, { key: PP.LOOK.TABLE, label: PT.TABLE }]} />
        </div>
      )}
      {isOn(TODAY) && (
        <div className="flex justify-end"><OpwSeg value={todayLook} onChange={setTodayLook} options={[{ key: TD.LOOK.TABLE, label: PT.TABLE }, { key: TD.LOOK.BOARD, label: PT.BOARD }]} /></div>
      )}
      {isOn(TODAY) && todayLook === TD.LOOK.BOARD ? (
        <OpwTodayBoard<Row> rows={f} ticked={ticked} onOpen={setSel}
          onTick={canEdit && data.engineRunId ? (uid) => setTicked((t) => { const n = new Set(t); if (!n.delete(uid)) n.add(uid); return n }) : undefined} />
      ) : partialView ? (
        <OpwPartial<Row> groups={shownGroups} by={by} look={look} runId={data.engineRunId} canEdit={canEdit} onOpen={setSel}
          onAction={(action, g) => setGrouping({ action, label: g.label, uids: g.list.map((r) => r.uid) })} />
      ) : all.length === 0 ? <OpwEmpty icon={<Inbox className="size-5" />} title={T.EMPTY_TITLE} sub={T.EMPTY_SUB} /> : (
        <OpwFade dep={`${whKey}|${chKey}|${JSON.stringify(sec.filters)}`}><DataGrid<Row>
          pageSizeKey="opw-open-pos" cols={cols} rows={f} rowKey={(r) => String(r.uid)} sticky={5} stickyWidths={OPEN_WIDTHS} onRowClick={setSel}
          selected={canEdit && data.engineRunId ? ticked : undefined} onSelectedChange={canEdit && data.engineRunId ? setTicked : undefined}
          renderCell={{
            workingDate: (r) => <DateCell r={r} field="working" today={today} />,
            dispatchDate: (r) => <DateCell r={r} field="dispatch" today={today} />,
            poNumber: (r) => <PoNumber v={r.poNumber} />,
            poStatusText: (r) => <PoStatusCell s={r.poStatus} />,
          }}
          rowClass={(r) => [r.dates.poClass === 'critical' && !isQuiet(r) && !unplanned(r) ? '[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-crit)]' : '', isQuiet(r) ? 'opw-row-quiet' : ''].join(' ')}
          trailing={[
            // rollout step C: the outcome, left to right (each sorts by its top line)
            ...outcomeColumns(),
            { label: CARD.COLUMN, render: (r) => (r.blockText ? <span className="whitespace-nowrap text-[12.5px]" title={OPW_BLOCKERS[r.o?.blocker ?? '']?.help}>{r.blockText}</span> : dash), sortValue: (r) => r.blockText },
            { label: 'PO date', render: (r) => <span className="tnum text-[12.5px]">{fmtShort(r.poDate)}</span>, sortValue: (r) => r.poDate ?? '' },
            { label: 'Location', render: (r) => <span className="text-[12.5px]">{r.location ?? '—'}</span>, sortValue: (r) => r.location ?? '' },
            { label: 'Warehouse', render: (r) => <span className="font-mono text-[12px]">{r.warehouse ?? '—'}</span>, sortValue: (r) => r.warehouse ?? '' },
            { label: CT.COLUMN, render: (r) => <ClassBadge r={r} />, sortValue: (r) => r.classRank },
            { label: PS.WORK_STATUS, render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge>, sortValue: (r) => r.status },
            { label: 'Appt / expiry', render: (r) => <Deadline r={r} />, sortValue: (r) => r.deadline ?? '9999' },
            { label: 'Rec. mode', render: (r) => <ModeCell r={r} />, sortValue: (r) => r.modeText },
            { label: 'In Uniware', render: (r) => <UniwareCell r={r} /> },
            { label: 'Tag', render: (r) => <TagBadge r={r} />, sortValue: (r) => r.tagText },
            { label: 'Recommended action', render: (r) => <RecCell r={r} />, sortValue: (r) => r.recText },
            { label: 'Final action', render: (r) => <FinalCell f={r.final} />, sortValue: (r) => `${r.finalState} ${r.finalText}` },
            ...[1, 2, 3].map((n) => ({ label: PS.SHIPMENT(n), render: (r: Row) => <ShipmentCell s={r.poStatus} n={n} />, sortValue: (r: Row) => OPW_PO_STATUS[r.poStatus.shipments[n - 1]?.status ?? '']?.rank ?? -1 })),
            {
              label: 'Actions', render: (r) => (
                <div className="flex items-center gap-1.5">
                  <PackBtn n={r.pack.packages} onClick={() => setSel(r)} />
                  {canAct(r) && <ActBtn onClick={() => setActing(r)} />}
                </div>
              ),
            },
          ]}
        /></OpwFade>
      )}
      {shown && <PODrawer r={all.find((x) => x.uid === shown.uid) ?? shown} today={today} onClose={() => { setSel(null); onClosePo() }} onAct={canAct(shown) ? () => setActing(all.find((x) => x.uid === shown.uid) ?? shown) : undefined} />}
      {acting && data.engineRunId && <TakeActionModal r={acting} runId={data.engineRunId} mothers={mothers} onClose={() => setActing(null)} />}
    </div>
  )
}

const DECIDE_TITLE = OPW_DECIDE.TITLE
// ---- PO drawer --------------------------------------------------------------------------------------------------------
function PODrawer({ r, today, onClose, onAct }: { r: Row; today: string; onClose: () => void; onAct?: () => void }) {
  const dates: [string, string, string | null][] = [
    ['appointment', 'Current appointment date', r.currentAppointment],
    ['first_appointment', 'First appointment date (COPT)', r.firstAppointment],
    ['needed_by', 'Needed by (bulk order, from the portal)', r.deadlineSource === 'needed_by' ? r.deadline : null],
    ['projected', `Projected: PO date + ${r.assumeDays ?? '?'} days (no appointment)`, r.deadlineSource === 'projected' ? r.deadline : null],
    ['expiry', 'PO expiry date', r.expiry],
    ['closing_tat', `PO date + closing TAT${r.closingTatDays !== null ? ` (${r.closingTatDays} d)` : ' (not set)'}`, r.deadlineSource === 'closing_tat' ? r.deadline : null],
  ]
  return (
    <Drawer open onClose={onClose} wide
      title={<span className="flex items-center gap-2"><span className="font-mono">{r.poNumber}</span><Badge tone={statusTone(r.status)}>{r.status}</Badge></span>}
      sub={<>{r.channel} · {r.group}{r.poType ? ` · ${r.poType}` : ''}{r.saleOrderCode && <> · Sale order <span className="font-mono">{r.saleOrderCode}</span></>}</>}
      footer={(close) => <>
        <Button onClick={close}>Close</Button>
        {onAct && <Button variant="primary" onClick={onAct}>{F.TAKE}</Button>}
      </>}>
      <div className="opw-stagger">
      <DecisionHero r={r} today={today} />
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 rounded-[var(--radius-card)] border border-line p-4 sm:grid-cols-4">
        <Fact label="Location">{r.location ?? '—'} <span className="text-ink-400">← {r.warehouse ?? '—'}</span></Fact>
        <Fact label="City / rate city">{r.city ?? '—'} <span className="text-ink-400">· {r.rateCity ?? 'no rate city'}{r.rateCity && r.rateCityFrom ? ` (from ${r.rateCityFrom.toLowerCase()})` : ''}</span></Fact>
        <Fact label={DT.WORKING}><DateCell r={r} field="working" today={today} /></Fact>
        <Fact label={r.dates.pickup ? DT.READY : DT.DISPATCH}><DateCell r={r} field="dispatch" today={today} /></Fact>
        <Fact label="Recommended mode"><ModeCell r={r} /></Fact>
        <Fact label="PO date">{fmtDate(r.poDate)}{r.ageDays !== null && <span className="ml-1 text-[11px] text-ink-400">({r.ageDays} d old)</span>}</Fact>
        <Fact label="Ordered">{num(r.orderedQty)} units · {inrShort(r.orderedValue)} <span className="text-ink-400">· {r.lines} lines</span></Fact>
        <Fact label={CT.FACT}><ClassBadge r={r} /><div className="mt-0.5 text-[11.5px] font-normal text-ink-600">{r.dates.classReason}</div></Fact>
        <Fact label={F.CURRENT}><FinalFact f={r.final} /></Fact>
        {r.final?.isOverride && <Fact label={F.OVERRIDDEN}>{r.final.reason}{r.final.remark && <span className="text-ink-400"> · {r.final.remark}</span>}</Fact>}
      </div>
      {r.projectedNote && <div className="mt-3"><OpwNote tone="warn" icon={<Clock />}>{r.projectedNote}</OpwNote></div>}
      <EscalateBox r={r} />
      {(r.final?.stale || r.final?.holdPassed) && <div className="mt-3"><OpwNote tone="warn" icon={<AlertTriangle />}>{r.final.stale ? F.STALE : F.HOLD_PASSED}</OpwNote></div>}

      {!!r.engine && !NO_ACTION_TAGS.includes(r.engine.tag) && (
        <section className="mt-7"><SectionTitle>{DECIDE_TITLE}</SectionTitle><SkuDecide key={r.uid} uid={r.uid} canEdit={!!onAct} /></section>
      )}

      <EnginePanel r={r} />

      <section className="mt-7">
        <SectionTitle>Dates (the first one filled wins)</SectionTitle>
        <div className="opw-box opw-list text-[12.5px]">
          {dates.map(([key, label, v]) => (
            <div key={key} className={`flex items-center gap-3 px-3 py-2.5 ${r.deadlineSource === key ? 'opw-hl font-medium' : ''}`}>
              <span className="flex-1">{label}</span>
              <span className="tnum">{v ? fmtDate(v) : <span className="text-ink-400">—</span>}</span>
              {r.deadlineSource === key && <Badge tone="primary">Used</Badge>}
            </div>
          ))}
        </div>
        <OpwHelp className="mt-2">{r.delivery === 'Pickup' ? CT.PICKUP_HELP : <>Critical dispatch = deadline − lane days ({r.laneMode ?? 'no lane'}{r.laneDays !== null ? `, ${r.laneDays} d` : ''}). The engine picks the cheapest mode that meets the date.</>}</OpwHelp>
      </section>

      <section className="mt-7">
        <SectionTitle>Open sale order in Uniware</SectionTitle>
        {r.uniware ? (
          <div className="grid grid-cols-3 gap-4 rounded-[var(--radius-card)] border border-line bg-canvas p-4 text-[12.5px] sm:grid-cols-6">
            {([['Total', r.uniware.total], ['Allocated', r.uniware.allocated], ['Unallocated', r.uniware.unallocated], ['In process', r.uniware.inProcess], ['Complete', r.uniware.complete], ['Cancelled', r.uniware.cancelled]] as const).map(([l, v]) => (
              <Fact key={l} label={l}><span className="tnum">{num(v)}</span></Fact>
            ))}
          </div>
        ) : <div className="text-[12.5px] text-ink-400">Not in the open B2B sale orders of the daily file (not created yet, already done, or the daily stock is not loaded).</div>}
      </section>

      <section className="mt-7">
        <SectionTitle>{PK.TITLE}</SectionTitle>
        <PackagesPanel uid={r.uid} pack={r.pack} pickListNo={r.pickListNo} />
      </section>

      <section className="mt-7">
        <SectionTitle>{F.LOG_TITLE}</SectionTitle>
        <ActivityLog uid={r.uid} />
      </section>
      </div>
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
  if (missing.length) lines.push(<span className="text-ink-600" title={missing.map(([k, n]) => `${k}: ${n} POs`).join('\n')}>{T.RECO_MISSING}: {missing.map(([k, n]) => `${k} (${num(n)} PO${n === 1 ? '' : 's'})`).join(', ')}</span>)
  if (!lines.length) return null
  return <div className="mt-1 flex flex-col gap-0.5 text-[11.5px]">{lines.map((l, i) => <div key={i} className="flex items-start gap-1"><AlertTriangle className="mt-0.5 size-3 shrink-0" />{l}</div>)}</div>
}

function TagBadge({ r }: { r: Row }) {
  if (!r.engine) return <span className="text-[12px] text-ink-400" title={T.RECO_NONE}>—</span>
  const t = OPW_TAG[r.engine.tag]
  return <span title={`${t?.help ?? ''}${r.engine.missing ? `\n${r.engine.missing} rule(s) not set` : ''}`}><Badge tone={t?.tone ?? 'neutral'}>{t?.label ?? r.engine.tag}</Badge></span>
}

/** Step 6: one pill per recommended action with its count (in this warehouse); click = filter, click again = all. */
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

function EnginePanel({ r }: { r: Row }) {
  const q = useQuery({ queryKey: ['po-working', 'engine-po', r.uid, r.engine ? 1 : 0], queryFn: ({ signal }) => getOpwEnginePo(r.uid, signal), enabled: !!r.engine })
  if (!r.engine) return <section className="mt-7"><SectionTitle>Plan</SectionTitle><div className="text-[12.5px] text-ink-400">{r.recText === RT.AWAITING ? RT.AWAITING_HELP : T.RECO_NONE}</div></section>
  if (q.error) return <div className="mt-7"><OpwNote tone="crit" icon={<AlertTriangle />}>{errorText(q.error)}</OpwNote></div>
  const d = q.data
  if (!d) return <div className="mt-7"><OpwLoading rows={3} /></div>
  return (
    <>
      {(d.reasons?.length || d.missing?.length) ? (
        <section className="mt-7">
          <SectionTitle>Why</SectionTitle>
          <ul className="list-disc space-y-1.5 pl-5 text-[12.5px] leading-relaxed text-ink-900 marker:text-ink-400">{(d.reasons ?? []).map((x) => <li key={x}>{x}</li>)}</ul>
          {!!d.missing?.length && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11.5px]"><span className="text-ink-600">Missing on this PO:</span>
              {d.missing.map((m) => <Badge key={m} tone="warn">{m}</Badge>)}</div>
          )}
        </section>
      ) : null}

      <section className="mt-7">
        <SectionTitle>{RT.HOW_TITLE}</SectionTitle>
        {d.decision && <div className="opw-hl-box mb-2.5 rounded-[var(--radius-card)] px-3.5 py-2.5 text-[12.5px] font-medium leading-relaxed text-ink-900">{d.decision}</div>}
        <div className="opw-box">
          <table className="opw-table">
            <thead><tr><th>Option</th><th>Dispatch</th><th className="text-right">Units</th><th className="text-right">Loss</th><th>How the loss is worked out</th><th>Why not</th></tr></thead>
            <tbody className="divide-y divide-line">
              {(d.options ?? []).map((o) => (
                <tr key={o.option} className={o.option === d.recommended ? 'opw-hl' : o.feasible ? '' : 'text-ink-400'}>
                  <td className="font-medium">
                    {opwOptionText(o)}{o.option === d.recommended && <span className="ml-1.5"><Badge tone="primary">Recommended</Badge></span>}
                    <div className="text-[11px] font-normal text-ink-400">{o.note}</div>
                  </td>
                  <td className="tnum">{fmtShort(o.dispatchDay)}{o.mode && <span className="ml-1"><ModeChip m={o.mode} tat={null} /></span>}</td>
                  <td className="text-right tnum">{num(o.units)}</td>
                  <td className={`text-right tnum ${o.loss ? 'text-crit' : ''}`}>{o.loss === null ? 'depends on channel' : inrShort(o.loss)}</td>
                  <td className="text-[11.5px] text-ink-600">{o.basis ?? '—'}</td>
                  <td className="text-[11.5px] text-ink-600">{o.option === d.recommended ? '—' : o.whyNot ?? (o.feasible ? '—' : 'Not in time')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px]">
          <span className="text-ink-600">Last dispatch day <b className="tnum text-ink-900">{fmtShort(d.lastDispatch ?? null)}</b></span>
          {d.packDay && <span className="text-ink-600">Pack on <b className="tnum text-ink-900">{fmtShort(d.packDay)}</b></span>}
          {d.capacityShort && <Badge tone="warn">Packing capacity full</Badge>}
        </div>
        <OpwHelp className="mt-1.5">{RT.HOW_SUB} Loss = value not sent; below the channel&apos;s minimum fill the whole PO counts.</OpwHelp>
      </section>

      {!!d.timeline?.length && (
        <section className="mt-7">
          <SectionTitle>Day by day: what can go</SectionTitle>
          <div className="opw-box opw-list text-[12.5px]">
            {d.timeline.map((t) => (
              <div key={`${t.day}-${t.note}`} className="flex items-center gap-3 px-3 py-2.5">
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
        <section className="mt-7">
          <SectionTitle>SKUs: still to send vs stock</SectionTitle>
          <div className="opw-box">
            <table className="opw-table">
              <SkuLines lines={d.lines} />
            </table>
          </div>
        </section>
      )}
      <div className="mt-4 text-[11.5px] text-ink-400">Plan from the run of {fmtShort(d.runDay)} on Uniware data of {fmtShort(d.dataDay)}.</div>
    </>
  )
}

// ---- small parts (as the design's working-ui) ------------------------------------------------------------------------
function Deadline({ r }: { r: Row }) {
  const projected = r.deadlineSource === 'projected'
  return (
    <div className="leading-tight" title={r.projectedNote ?? undefined}>
      <div className="tnum text-[12.5px]">{fmtShort(r.deadline)}</div>
      <div className={`text-[11px] ${projected ? 'text-warn' : 'text-ink-400'}`}>{projected ? CT.PROJECTED_CELL(r.assumeDays ?? null) : r.deadlineText}</div>
    </div>
  )
}

/** Board 2026-12-15: Critical / Priority / Normal (+ a flag when a planner escalated it). */
function ClassBadge({ r }: { r: Row }) {
  if (inUniware(r)) return <span title={OPW_TAG.done.help}><Badge tone="neutral">{CT.IN_UNIWARE}</Badge></span>
  if (notMother(r)) return <span title={OPW_TAG.not_mother.help}><Badge tone="neutral">{CT.NOT_PLANNED}</Badge></span>
  const c = OPW_CLASS[r.dates.poClass]
  if (!c) return <span className="text-[12px] text-ink-400">{CT.NONE}</span>
  return (
    <span className="inline-flex items-center gap-1" title={r.dates.classReason || c.help}>
      <Badge tone={c.tone}>{c.label}</Badge>
      {r.escalation && <Flag className="size-3 text-warn" aria-label={CT.ESCALATED} />}
    </span>
  )
}

/** Board 2026-12-15: escalate a PO (= Priority on the next run) or take it back; a note both ways (editors). */
function EscalateBox({ r }: { r: Row }) {
  const canEdit = useCanEditOpw()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const esc = r.escalation ?? null
  const worked = !!r.engine && !NO_ACTION_TAGS.includes(r.engine.tag)
  if (!esc && !(canEdit && worked)) return null
  const save = async () => {
    setBusy(true); setErr('')
    try {
      await escalateOpwPo({ uid: r.uid, escalated: !esc, note: note.trim() })
      setOpen(false); setNote('')
      const refresh = () => { void qc.invalidateQueries({ queryKey: OPEN_KEY }); void qc.invalidateQueries({ queryKey: ENGINE_KEY }) }
      refresh(); window.setTimeout(refresh, 5000) // the plan runs again in the background
    } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <div className="mt-3 space-y-2">
      {esc && <OpwNote tone="warn" icon={<Flag />}><b>{CT.ESCALATED}:</b> {esc.note} <span className="text-ink-600">· {CT.BY(esc.by, esc.at)}</span></OpwNote>}
      {canEdit && worked && !open && <Button icon={<Flag className="size-3.5" />} onClick={() => setOpen(true)}>{esc ? CT.TAKE_BACK : CT.ESCALATE}</Button>}
      {open && (
        <div className="space-y-2 rounded-[var(--radius-card)] border border-line p-3">
          <OpwHelp>{CT.HELP}</OpwHelp>
          <label className="block text-[12px] text-ink-600">{CT.NOTE_LABEL}</label>
          <textarea rows={2} maxLength={CT.NOTE_MAX} placeholder={esc ? CT.NOTE_HINT_OFF : CT.NOTE_HINT_ON} value={note} onChange={(e) => setNote(e.target.value)} className={`${inputCls} h-auto py-2`} />
          {err && <OpwNote tone="crit" icon={<AlertTriangle />}>{err}</OpwNote>}
          <div className="flex gap-2">
            <Button variant="primary" disabled={busy || !note.trim()} onClick={() => void save()}>{busy ? CT.SAVING : esc ? CT.SAVE_OFF : CT.SAVE_ON}</Button>
            <Button onClick={() => { setOpen(false); setErr('') }}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  )
}

const MODE_TONE: Record<string, OpwTone> = { PTL: 'neutral', FTL: 'info', Train: 'primary', Air: 'warn' }
/**
 * Rollout step A (2026-12-16): working / dispatch date cell. Editors click to pick another day (today or later); an edited
 * date shows an Edited mark, its hover says the calculated date and who changed it, and Reset goes back. The dispatch cell
 * says why a PO is Critical in red underneath. Saved as a record only; the plan runs again.
 */
function DateCell({ r, field, today }: { r: Row; field: OpwDateField; today: string }) {
  const canEdit = useCanEditOpw()
  const qc = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [draft, setDraft] = useState('')
  const d = field === 'working' ? r.dates.workingDate : r.dates.dispatchDate
  const edit = field === 'working' ? r.dates.workingEdit : r.dates.dispatchEdit
  const calc = field === 'working' ? r.dates.calcWorking : r.dates.calcDispatch
  const save = async (date: string | null) => {
    setBusy(true); setErr('')
    try { await setOpwDate({ uid: r.uid, field, date }); setEditing(false); void qc.invalidateQueries({ queryKey: OPEN_KEY }) } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }
  const crit = field === 'dispatch' && !unplanned(r) && r.dates.critical.length ? r.dates.critical.map((c) => DT.CRITICAL[c] ?? c).join(' · ') : ''
  const n = d ? daysTo(d, today) : null
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()
  // tester 2026-12-16: a date typed digit by digit passes through partial dates (year 0002, 0020 ...): never save on
  // change. Enter or leaving the box saves a whole date from today on; Escape cancels; a problem shows under the box.
  const commit = () => {
    if (busy) return
    if (!draft || draft === d) { setEditing(false); setErr(''); return }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft) || draft < today) { setErr(DT.PICK_TODAY_OR_LATER); return }
    void save(draft)
  }
  if (editing) {
    return (
      <div className="leading-tight" onClick={stop} onDoubleClick={stop}>
        <input type="date" autoFocus min={today} value={draft} readOnly={busy} className={`${inputCls} h-7 w-[8.5rem] px-1.5 text-[12px]`}
          onKeyDown={(e) => { if (e.key === 'Escape') { setEditing(false); setErr('') } else if (e.key === 'Enter') commit() }}
          onChange={(e) => { setDraft(e.target.value); setErr('') }}
          onBlur={commit} />
        {busy && <div className="mt-0.5 text-[11px] text-ink-400">{DT.SAVING}</div>}
        {err && <div className="mt-0.5 max-w-[10rem] whitespace-normal text-[11px] text-crit">{err}</div>}
      </div>
    )
  }
  return (
    <div className="group/date leading-tight" title={edit && calc ? DT.CALC(fmtShort(calc), edit.by, edit.at) : canEdit ? DT.EDIT_HINT : undefined}
      onClick={canEdit ? (e) => { stop(e); setDraft(d ?? ''); setErr(''); setEditing(true) } : undefined} onDoubleClick={canEdit ? stop : undefined}>
      <div className={`flex items-center gap-1 ${canEdit ? 'cursor-pointer' : ''}`}>
        <span className={`tnum text-[12.5px] font-semibold ${n !== null && n <= 0 && !unplanned(r) ? 'text-crit' : 'text-ink-900'}`}>{d ? fmtShort(d) : '—'}</span>
        {edit && <span className="inline-flex items-center gap-0.5 rounded bg-primary-soft px-1 text-[10.5px] font-medium text-primary"><PencilLine className="size-2.5" />{DT.EDITED}</span>}
        {edit && canEdit && (
          <button type="button" title={DT.RESET} disabled={busy} onClick={(e) => { stop(e); void save(null) }}
            className="rounded p-0.5 text-ink-400 opacity-0 transition-opacity hover:bg-alt hover:text-ink-900 group-hover/date:opacity-100">
            <RotateCcw className="size-3" />
          </button>
        )}
      </div>
      {busy && <div className="text-[11px] text-ink-400">{DT.SAVING}</div>}
      {field === 'dispatch' && inUniware(r) ? <div className="text-[11px] text-ink-400" title={CT.SHIP_BY_HELP}>{CT.SHIP_BY}</div>
        : field === 'dispatch' && notMother(r) ? <div className="text-[11px] text-ink-400" title={OPW_TAG.not_mother.help}>{CT.NOT_PLANNED}</div>
        : crit ? <div className="max-w-[11rem] whitespace-normal text-[11px] font-medium leading-snug text-crit" title={`${DT.CRITICAL_PREFIX}${crit}`}>{DT.CRITICAL_PREFIX}{crit}</div>
        : n !== null && <div className="text-[11px] text-ink-400">{n < 0 ? `Overdue ${-n}d` : n === 0 ? 'Today' : `in ${n}d`}</div>}
      {err && <div className="max-w-[12rem] text-[11px] text-crit">{err}</div>}
    </div>
  )
}

/** Rollout step A: the recommended mode, picked again on every change (PTL -> Train -> Air); why it changed underneath. */
function ModeCell({ r }: { r: Row }) {
  const p = r.dates
  if (p.pickup) return <span title={DT.PICKUP_HELP}><ModeChip m="Pickup" tat={null} /></span>
  if (p.noLane) return <span className="text-[12px] text-ink-400" title={DT.NO_LANE_HELP}>{DT.NO_LANE}</span>
  if (p.noMode) return <span className="text-[12px] font-medium text-crit" title={DT.NO_MODE_HELP}>{DT.NO_MODE}</span>
  if (!p.mode) return <span className="text-[12px] text-ink-400">—</span>
  return (
    <div className="leading-tight">
      <div className="flex items-center gap-1"><ModeChip m={p.mode} tat={p.modeDays} />{p.needsApproval && <span className="text-[10.5px] font-medium text-warn" title={DT.APPROVAL_HELP}>{DT.APPROVAL}</span>}</div>
      {r.modeChange && <div className="mt-0.5 text-[11px] text-ink-400">{DT.WAS(r.modeChange.from, r.modeChange.why)}</div>}
    </div>
  )
}

function ModeChip({ m, tat }: { m: string; tat: number | null }) {
  const Icon = m === 'Air' ? Plane : m === 'Train' ? TrainFront : m === 'Pickup' ? Warehouse : Truck
  return (
    <span className="opw-pill opw-mode no-dot" data-tone={MODE_TONE[m] ?? 'neutral'}>
      <Icon className="size-3" /> {m}{tat !== null && <span className="tnum font-medium opacity-75">· {tat}d</span>}
    </span>
  )
}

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
      <span className="invisible absolute left-0 top-full z-40 mt-1.5 w-[420px] max-w-[90vw] rounded-[var(--radius-card)] border border-line bg-surface p-4 text-[12.5px] leading-relaxed text-ink-600 translate-y-1 opacity-0 shadow-xl transition-[opacity,transform,visibility] duration-300 ease-out group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100">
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
        <li>Deadline = Current appointment date, else First appointment date (COPT), else PO expiry date, else PO date + the channel&apos;s closing TAT (PO Working Masters).</li>
        <li>Critical dispatch = deadline − lane days (warehouse → rate city of the location&apos;s pincode / city). Red = due today or overdue.</li>
        <li>Engine: POs in order of last dispatch day, partial picklist first, channel priority, bigger value. Stock on the shelf first (B2B only fresh stock), then stock coming in time (purchase orders, putaway), then a transfer from another mother warehouse.</li>
        <li>A PO that cannot reach its channel&apos;s minimum fill in time gives its stock to POs it can save; it is saved again only when the total loss goes down. Loss = value not sent (the whole PO below the minimum fill).</li>
      </ol>
    </>
  )
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0"><div className="text-[11.5px] text-ink-600">{label}</div><div className="mt-1 text-[13px] font-medium text-ink-900">{children}</div></div>
)
const SectionTitle = ({ children }: { children: ReactNode }) => <OpwHeading title={children} />

/** Top of the PO drawer: what to do, by when, what can go and what is lost; read first, the rest is detail. */
function DecisionHero({ r, today }: { r: Row; today: string }) {
  const e = r.engine
  const tag = e ? OPW_TAG[e.tag] : undefined
  const n = r.dispatchDate ? daysTo(r.dispatchDate, today) : null
  const when = n === null ? 'No date' : n < 0 ? `Overdue ${-n} d` : n === 0 ? 'Today' : `In ${n} d`
  const main = !e ? (r.recText === RT.AWAITING ? RT.AWAITING : 'Recommendations not run') : e.recommended ? OPW_OPTION_LABEL[e.recommended] ?? e.recommended : tag?.label ?? e.tag
  return (
    <div className="opw-hero" data-tone={tag?.tone ?? 'neutral'}>
      <div className="opw-hero-main">
        <div className="opw-hero-k">{e?.recommended ? 'Recommended action' : 'Status'}</div>
        <div className="opw-hero-v">{main}</div>
        <div className="opw-hero-s flex flex-wrap items-center gap-1.5">{tag && <Badge tone={tag.tone}>{tag.label}</Badge>}{e?.dispatchDay && <span>dispatch {fmtShort(e.dispatchDay)}</span>}{e?.mode && <ModeChip m={e.mode} tat={null} />}</div>
      </div>
      <div>
        <div className="opw-hero-k">{r.dates.pickup ? DT.READY : DT.DISPATCH}</div>
        <div className={`opw-hero-v tnum ${n !== null && n <= 0 ? 'text-crit' : ''}`}>{when}</div>
        <div className="opw-hero-s tnum">{fmtShort(r.dispatchDate)}</div>
      </div>
      <div>
        <div className="opw-hero-k">Can send</div>
        <div className="opw-hero-v tnum">{e ? num(e.sendUnits) : '—'}</div>
        <div className="opw-hero-s tnum">{e ? `${inrShort(e.sendValue)} of ${inrShort(r.orderedValue)}` : `${num(r.orderedQty)} ordered`}</div>
      </div>
      <div>
        <div className="opw-hero-k">Loss</div>
        <div className={`opw-hero-v tnum ${e && e.lossValue > 0 ? 'text-crit' : 'text-ok'}`}>{e ? (e.lossValue > 0 ? inrShort(e.lossValue) : '₹0') : '—'}</div>
        <div className="opw-hero-s tnum">{r.o?.fillNow != null ? `${r.o.fillNow}% filled (GMV)` : ''}</div>
      </div>
    </div>
  )
}

// ---- rollout step C: outcome columns ----------------------------------------------------------------------------------
function outcomeFields(o0: OpwOutcome | null, u: { allocated: number; inProcess: number } | null) {
  // 2026-12-22: a PO the engine does not plan shows only its PO qty / value / GMV (planning numbers '-')
  const facts = o0?.notWorked ? o0 : null
  const o = o0?.notWorked ? null : o0
  return {
    o, oPoQty: o?.poQty ?? facts?.poQty ?? null, oPoValue: o?.poValue ?? facts?.poValue ?? null, oGmv: o?.gmvValue ?? facts?.gmvValue ?? null,
    // 2026-12-24 (PM): every PO shows available + allocated; not planned = shelf stock at its warehouse (oShelfOnly)
    oAvail: o?.availableQty ?? facts?.availableQty ?? null, oShelfOnly: !o && !!facts,
    oAllocated: u ? u.allocated + u.inProcess : null,
    oLossPo: o?.lossPo ?? null, oLossGmv: o?.lossGmv ?? null, oFillNow: o?.fillNow ?? null, oFillHold: o?.fillIfHold ?? null,
    oHoldDays: o?.holdDays ?? null, oWhyHold: o?.holdSources.map((h) => h.label).join(' + ') ?? '', oHoldQty: o && o.holdQty ? o.holdQty : null,
    oCancelQty: o?.cancelQty ?? null, oCancelLoss: o?.cancelLoss ?? null,
  }
}
/** Channel (or any filtered set) fill rate = the GMV-weighted sum of its POs: sum of filled GMV / sum of full GMV. */
function fillOf(rows: Row[]) {
  let filled = 0, full = 0
  // || 0: a run before step C has no GMV totals
  for (const r of rows) if (r.o) { filled += r.o.filledGmv || 0; full += r.o.fullGmv || 0 }
  return full > 0 ? `${(Math.round((filled / full) * 1000) / 10).toFixed(1)}%` : '—'
}
const dash = <span className="text-ink-400">—</span>
const n0 = (v: number | null) => (v === null ? -1 : v)
const Num = ({ v, title }: { v: number | null; title?: string }) => (v === null ? dash : <span className="tnum text-[12.5px]" title={title}>{num(v)}</span>)
const leftTitle = (v: number | null) => (v === null ? undefined : OT.VALUE_LEFT(inrShort(v)))
const Inr = ({ v, title }: { v: number | null; title?: string }) => (v === null ? dash : <span className="tnum text-[12.5px]" title={title}>{inrShort(v)}</span>)
const Pct = ({ v }: { v: number | null }) => (v === null ? dash : <span className={`tnum text-[12.5px] font-medium ${v >= 99 ? 'text-ok' : v >= 90 ? 'text-ink-900' : 'text-warn'}`}>{v.toFixed(1)}%</span>)
/** Under the PO qty: the tag of a PO that is not planned, else what is left to send when part of it has gone. */
const qtyNote = (r: Row) => (r.engine && unplanned(r) ? OPW_TAG[r.engine.tag]?.label ?? r.engine.tag
  : r.oPoQty !== null && r.oPoQty < r.fullQty ? OT.LEFT_TO_SEND(r.oPoQty) : null)
/** 2026-12-28: a PO number too long for its column loses its middle, never its end (/1, /2, /3 = different POs). */
const PO_TAIL = 8
/** POSTFG-64: 'Full stock', what blocks the PO, or '' for a PO the engine does not plan. */
const blockTextOf = (r: OpwOpenPo): string => {
  const o = r.engine?.outcome
  if (!o || o.notWorked || unplanned(r)) return ''
  if (o.blocker) return OPW_BLOCKERS[o.blocker]?.label ?? o.blocker
  if (o.poQty > 0 && o.availableQty >= o.poQty) return CARD.FULL
  return CARD.UNKNOWN
}
const PoNumber = ({ v }: { v: string }) => (
  <span className="flex min-w-0 font-mono text-[12.5px]" title={v}>
    <span className="min-w-0 truncate">{v.slice(0, -PO_TAIL)}</span><span className="shrink-0">{v.slice(-PO_TAIL)}</span>
  </span>
)
function outcomeColumns(): { label: string; render: (r: Row) => ReactNode; sortValue: (r: Row) => number | string; sortHint: string }[] {
  const H = OT.HELP
  return [
    { label: OT.PO_QTY, sortHint: H.PO_QTY, render: (r) => (
      <div className="leading-tight" title={r.engine && unplanned(r) ? OPW_TAG[r.engine.tag]?.help : undefined}>
        <Num v={r.fullQty} />
        {qtyNote(r) && <div className="whitespace-nowrap text-[11px] text-ink-400">{qtyNote(r)}</div>}
      </div>
    ), sortValue: (r) => r.fullQty },
    { label: OT.PO_VALUE, sortHint: H.PO_VALUE, render: (r) => <Inr v={r.fullValue} title={leftTitle(r.oPoValue)} />, sortValue: (r) => r.fullValue },
    { label: OT.GMV, sortHint: H.GMV, render: (r) => (r.o?.missingMrp ? <span title={OT.NO_MRP(r.o.missingMrp)} className="inline-flex items-center gap-1"><Inr v={r.fullGmvValue} /><AlertTriangle className="size-3 text-warn" /></span> : <Inr v={r.fullGmvValue} title={leftTitle(r.oGmv)} />), sortValue: (r) => r.fullGmvValue },
    { label: OT.AVAILABLE, sortHint: H.AVAILABLE, render: (r) => (r.oShelfOnly && r.oAvail !== null ? <span className="text-ink-400"><Num v={r.oAvail} title={OT.SHELF_ONLY} /></span> : <Num v={r.oAvail} />), sortValue: (r) => n0(r.oAvail) },
    { label: OT.ALLOCATED, sortHint: H.ALLOCATED, render: (r) => <Num v={r.oAllocated} />, sortValue: (r) => n0(r.oAllocated) },
    {
      label: OT.LOSS, sortHint: H.LOSS, sortValue: (r) => n0(r.oLossPo), render: (r) => (r.oLossPo === null ? dash : (
        <div className="leading-tight">
          <div className={`tnum text-[12.5px] font-semibold ${r.oLossPo > 0 ? 'text-crit' : 'text-ink-400'}`}>{r.oLossPo > 0 ? inrShort(r.oLossPo) : '₹0'}</div>
          {(r.oLossGmv ?? 0) > 0 && <div className="tnum text-[11px] text-ink-400">{inrShort(r.oLossGmv ?? 0)} GMV</div>}
        </div>
      )),
    },
    { label: OT.FILL_NOW, sortHint: H.FILL_NOW, render: (r) => <Pct v={r.oFillNow} />, sortValue: (r) => n0(r.oFillNow) },
    { label: OT.FILL_HOLD, sortHint: H.FILL_HOLD, render: (r) => <Pct v={r.oFillHold} />, sortValue: (r) => n0(r.oFillHold) },
    { label: OT.HOLD_DAYS, sortHint: H.HOLD_DAYS, render: (r) => <Num v={r.oHoldDays} />, sortValue: (r) => n0(r.oHoldDays) },
    {
      label: OT.WHY_HOLD, sortHint: H.WHY_HOLD, sortValue: (r) => r.oWhyHold, render: (r) => (!r.o?.holdSources.length ? dash : (
        <div className="leading-tight" title={r.o.holdSources.map((h) => `${h.label}: ${num(h.qty)}${h.day ? ` by ${h.day}` : ''}`).join('\n')}>
          <div className="max-w-[12rem] truncate text-[12.5px] text-ink-900">{r.oWhyHold}</div>
          <div className="tnum text-[11px] text-ink-400">{num(r.o.holdQty)} units</div>
        </div>
      )),
    },
    {
      label: OT.CANCEL, sortHint: H.CANCEL, sortValue: (r) => n0(r.oCancelQty), render: (r) => (r.oCancelQty === null ? dash : (
        <div className="leading-tight">
          <div className={`tnum text-[12.5px] ${r.oCancelQty > 0 ? 'font-semibold text-ink-900' : 'text-ink-400'}`}>{num(r.oCancelQty)}</div>
          <div className="tnum text-[11px] text-ink-400">{inrShort(r.oCancelLoss ?? 0)}</div>
        </div>
      )),
    },
  ]
}

/** The PO drawer's SKU table; rollout step D: '% of PO' = the SKU's share of the PO GMV at MRP, opened sorted by it. */
function SkuLines({ lines }: { lines: OpwEngineLine[] }) {
  const [desc, setDesc] = useState(true)
  const full = lines.reduce((a, l) => a + l.ordered * (l.mrp ?? 0), 0)
  const share = (l: OpwEngineLine) => (full > 0 && l.mrp ? (l.ordered * l.mrp) / full * 100 : null)
  const sorted = [...lines].sort((x, y) => ((share(y) ?? -1) - (share(x) ?? -1)) * (desc ? 1 : -1))
  return (<>
    <thead><tr>
      <th>SKU</th><th className="text-right">To send</th>
      <th className="text-right"><button type="button" onClick={() => setDesc(!desc)} title={PV.SHARE_HELP} className="inline-flex items-center gap-1 hover:text-ink-900">{PV.SHARE}<span className="text-[10px]">{desc ? '▼' : '▲'}</span></button></th>
      <th className="text-right">On shelf</th><th>Coming</th><th>Transfer</th><th className="text-right">Short</th>
    </tr></thead>
    <tbody className="divide-y divide-line">
      {sorted.map((l) => {
        const sh = share(l)
        return (
          <tr key={l.sku}>
            <td className="font-mono">{l.sku}<div className="text-[11px] font-sans text-ink-400">{num(l.ordered)} ordered{l.done ? ` · ${num(l.done)} done` : ''} · ₹{l.unitPrice.toFixed(2)}{l.mrp ? ` · MRP ₹${l.mrp.toFixed(2)}` : ''}</div></td>
            <td className="text-right tnum">{num(l.remaining)}</td>
            <td className="text-right tnum">{sh === null ? <span className="text-ink-400">—</span> : (
              <span className="inline-flex items-center justify-end gap-1.5"><span className="h-1.5 w-10 overflow-hidden rounded-full bg-alt"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, sh)}%` }} /></span>{sh.toFixed(1)}%</span>
            )}</td>
            <td className="text-right tnum">{num(l.now)}</td>
            <td className="text-[11.5px]">{l.coming.length ? l.coming.map((c) => `${num(c.qty)} on ${fmtShort(c.day)}${c.what === 'virtual' ? ' (virtual)' : ''}`).join(', ') : '—'}</td>
            <td className="text-[11.5px]">{l.transfers.length ? l.transfers.map((t) => `${num(t.qty)} from ${t.from}`).join(', ') : '—'}</td>
            <td className={`text-right tnum ${l.short > 0 ? 'font-semibold text-crit' : 'text-ink-400'}`}>{num(Math.max(0, l.short))}</td>
          </tr>
        )
      })}
    </tbody>
  </>)
}
