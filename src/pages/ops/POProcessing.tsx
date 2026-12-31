import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { OutsideFinding } from '../../api/uniwareOutside'
import { OutsideBadge, OutsideBulkBar, OutsideStrip } from './UniwareOutside'
import { useOutsideGuard } from './useOutsideGuard'
import { inUniwareOf, outsideFilterDef } from '../../lib/uniwareOutside'
import { useChannelOptions } from '../../lib/channels'
import { AlertTriangle, ArrowRight, FileUp, Webhook, Zap, Mail } from 'lucide-react'
import { Badge, PageTitle, PillToggle, SubTabs } from '../../components/ui'
import { DataGrid, DownloadMenu, FilterChips, FilterPanel, ColumnSort, SectionToolbar, exportRows, exportRowsExcel, useSection, type DownloadItem, type FilterDef } from '../../components/kit'
import { Reveal } from '../../components/shell'
import { ActionBar, BarWarn, FloatingNote } from '../../components/ActionBar'
import type { ColKind } from '../../lib/ops'
import { DATE_SORT_KEY, SORT_FILTER_KEY, orderRows } from '../../lib/listOrder'
import { istDateTime, istDay } from '../../lib/time'
import { InReview } from './POReview'
import { FileCell, SourceCell } from './SourceCells'
import { UniwareCell, ageTone, daysWaiting, downloadCombinedCsv, downloadOneCsv, stateOf, type Handoff } from './UniwareHandoff'
import { createInUniware, getLineItems, markUniwareUploaded, uniwareCreateStates, type UniwareCreateState } from '../../api/poReview'
import { LINE_ITEMS, LINE_ITEMS_TEXT, UNIWARE_CREATE_STATUS, UNIWARE_CREATE_TEXT, UNIWARE_STATE, UNIWARE_STATE_LABEL, UNIWARE_TEXT } from '../../constants/poReview'
import { downloadLineItemsCsv, downloadLineItemsExcel } from '../../lib/lineItemsExport'
import { useAuth } from '../../auth/AuthContext'
import { ACCESS } from '../../constants/auth'
import { PATHS, URL_PARAM } from '../../constants/pages'
import { oneOf, useUrlParam } from '../../lib/urlState'
import { Check, Download as DownloadIcon, Upload as UploadIcon } from 'lucide-react'
import { type PoReviewItem } from '../../api/poReview'
import { useReviewList } from '../../lib/useReviewList'
import { LIST_FILTER, LIST_PAGE_SIZE, LIST_SORT, PO_STATUS, PROCESSED_FILTER, PROCESSED_WINDOW, type ProcessedWindow, REVIEW_LIVE, SOURCE_LABELS } from '../../constants/poReview'
import { useLiveReview } from '../../lib/liveReview'
import { LiveDot } from '../../components/LiveDot'
import { ShieldCheck } from 'lucide-react'
import { rejectMany, verifyMany, type VerifyStateItem } from '../../api/poVerify'
import { CAPABILITY } from '../../constants/reviewEdit'
import { VERIFY_STATE, VERIFY_TEXT, VERIFY_UPLOAD, type VerifyState } from '../../constants/poVerify'
import { chunks, matchVerified, type VerifyMatch } from '../../lib/verifyUpload'
import { sheetTables } from '../../lib/fileTables'
import { VerifyPanel } from './VerifyPanel'
import { RepunchPanel } from './RepunchPanel'
import { PoPanel } from './PoPanel'
import { ManualUpload } from './ManualUpload'
import { PoIssues } from './PoIssues'
import { PO_ISSUES_TEXT } from '../../constants/poIssues'
import { PriceDifferences } from './PriceDifferences'
import { PRICE_DIFF_TEXT } from '../../constants/priceDifferences'
import { RejectedFailed } from './RejectedFailed'
import { ENDED_TEXT, PO_PANEL_TEXT, REPUNCH_TEXT, SO_TEXT } from '../../constants/poReview'
import { SO_CHIP, SO_CHIP_BTN, SO_TICK_BTN, SO_SETTINGS_KEY, canDecideSo, createOffOf, soButtonLabel, soWaiting, useSoSettings } from '../../lib/soActions'
import { soCancelledByHand, type SoRecord } from '../../api/poReview'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BulkOrdersTab } from './BulkOrdersTab'
import { listTeamBulkOrders } from '../../api/bulkOrders'
import { BULK_TEXT, BULK_TYPES } from '../../constants/bulkOrders'
import { errorText } from '../../lib/friendlyError'
import { CheckCheck, RotateCcw } from 'lucide-react'

// PO issues (2026-10-29): moved here from Users & Roles, for everyone who can open this page
// Price differences (2026-10-30): lines kept at our price, to tell the channel
// Rejected & Failed (2026-11-02): the POs that ended without a sale order, with who / why
// Bulk Orders (2026-11-11): Marketing / Institutional orders from the Bulk Orders portal, read only for now
const TABS = ['processed', 'review', 'bulk', 'manual', 'issues', 'prices', 'ended'] as const
/** How often the Bulk Orders tab count (approved, waiting for us) is read again while the page is open (ms). */
const BULK_COUNT_MS = 2 * 60_000
type Tab = (typeof TABS)[number]
const SRC_ICON = { API: Zap, Webhook: Webhook, Email: Mail, Manual: FileUp } as const

export default function POProcessing() {
  // the tab is in the address (?tab=), so a refresh stays on it
  const [tab, setTab] = useUrlParam<Tab>(PATHS.PO_REVIEW, URL_PARAM.TAB, oneOf(TABS), 'processed')
  const [processedCount, setProcessedCount] = useState<number | undefined>()
  const [reviewCount, setReviewCount] = useState<number | undefined>()
  // Live (2026-10-15): when anyone submits, approves, rejects, or a new PO arrives, both lists reload quietly.
  const [liveTick, setLiveTick] = useState(0)
  const qcLive = useQueryClient()
  const live = useLiveReview(REVIEW_LIVE.PO_REVIEW_BASE, useCallback(() => {
    setLiveTick((n) => n + 1)
    // the Create in Uniware switch reaches open screens this way
    void qcLive.invalidateQueries({ queryKey: SO_SETTINGS_KEY })
  }, [qcLive]))
  const canEditRoot = useAuth().accessFor(PATHS.PO_REVIEW) === ACCESS.EDITOR
  // the Bulk Orders count on the tab even before it is opened: one small request (1 row + the waiting counts)
  const [bulkCount, setBulkCount] = useState<number | undefined>()
  const bulkWaiting = useQuery({
    queryKey: ['bulk', 'team-count'],
    queryFn: () => listTeamBulkOrders({ pageSize: 1 }).then((r) => BULK_TYPES.reduce((n, t) => n + (r.meta.waiting[t] ?? 0), 0)),
    refetchInterval: BULK_COUNT_MS,
  })
  const bulkShown = bulkCount ?? bulkWaiting.data
  return (
    <div className="space-y-5">
      <PageTitle title="PO Processing & Review" sub="Ingest from channel APIs, webhooks and email · resolve parser errors · upload what can't be automated" right={<LiveDot mode={live} />} />
      <SubTabs value={tab} onChange={setTab} tabs={[
        { key: 'processed', label: 'Processed', count: processedCount },
        { key: 'review', label: 'In Review', count: reviewCount, danger: !!reviewCount },
        { key: 'bulk', label: BULK_TEXT.TEAM_TAB, count: bulkShown },
        { key: 'manual', label: 'Manual Upload' },
        { key: 'issues', label: PO_ISSUES_TEXT.TAB },
        { key: 'prices', label: PRICE_DIFF_TEXT.TAB },
        { key: 'ended', label: ENDED_TEXT.TAB },
      ]} />
      {tab === 'processed' && <Processed onCount={setProcessedCount} liveTick={liveTick} />}
      {tab === 'review' && <InReview srcIcon={SRC_ICON} onCount={setReviewCount} liveTick={liveTick} />}
      {tab === 'bulk' && <BulkOrdersTab onCount={setBulkCount} canEdit={canEditRoot} />}
      {tab === 'manual' && <ManualUpload canEdit={canEditRoot} liveTick={liveTick} />}
      {tab === 'issues' && <PoIssues />}
      {tab === 'prices' && <PriceDifferences canEdit={canEditRoot} />}
      {tab === 'ended' && <RejectedFailed liveTick={liveTick} canEdit={canEditRoot} />}
    </div>
  )
}

// ---- Processed: completed POs from GET /po-review?status=completed ------------------------------

type ProcessedRow = {
  id: string; poNumber: string; channel: string; brand: string; poDate: string; processedAt: string
  lines: number | null; units: number | null; value: number | null; saleOrder: string; source: string; file: string
  /** Raw source value (api / email / manual) for the icon, and the subject the Source cell copies. */
  sourceKey: string; subject: string | null
  /** When it was processed (ISO): the Processed At header's Newest / Oldest sorts by this. */
  processedIso: string
  /** Uniware hand-off: the raw dates / names, its state label (filter + export) and days waiting. */
  handoff: Handoff; uniware: string; waitingDays: number
  /** Verification before Uniware (2026-10-22): state from GET /po-verify and its label (filter + export). */
  verify?: VerifyStateItem; check: string
  /** 2026-11-25: already in Uniware under another code (punched outside POST_FG); inUniware Yes / No for the filter. */
  outside: OutsideFinding | null; inUniware: string
  /** A re-punch of the sale order waiting for approval (submission id), else null (2026-11-03). */
  repunchPending: string | null
  /** 2026-12-16: cancel / re-punch record + Uniware says the current code is CANCELLED. */
  soAction: SoRecord | null
  uniwareCancelled: { code: string; seenAt: string | null } | null
  /** 2026-12-24: the warehouse the saved PO ships from. */
  facility: string
}

const PCOLS: [string, keyof ProcessedRow, ColKind][] = [
  // Ingest ID left out of the screen and the download (user, 2026-10-16); rows still use it as their key.
  ['PO Number', 'poNumber', 'mono'], ['Channel', 'channel', 'text'], ['Brand', 'brand', 'text'],
  // PO Date next to Processed At (user, 2026-10-29)
  ['PO Date', 'poDate', 'date'], ['Processed At', 'processedAt', 'mono'], ['Lines', 'lines', 'num'], ['Units', 'units', 'num'], ['Value', 'value', 'money'], ['Sale order', 'saleOrder', 'mono'],
  // facility selection (2026-12-24): the warehouse it ships from; double-click a row = its side panel
  [PO_PANEL_TEXT.COLUMN_FACILITY, 'facility', 'mono'],
]
/** The download (CSV / Excel of the table) also says where each PO stands with Uniware. */
const PEXPORT: [string, keyof ProcessedRow, ColKind][] = [...PCOLS, ['Check', 'check', 'text'], ['Uniware', 'uniware', 'text']]

const CHECK_LABEL: Record<VerifyState, string> = {
  [VERIFY_STATE.VERIFIED]: VERIFY_TEXT.VERIFIED, [VERIFY_STATE.TO_VERIFY]: VERIFY_TEXT.TO_VERIFY, [VERIFY_STATE.NOT_NEEDED]: VERIFY_TEXT.NOT_NEEDED,
  [VERIFY_STATE.NOT_REQUIRED]: VERIFY_TEXT.OPTIONAL,
}

const handoffOf = (r: PoReviewItem): Handoff => ({
  id: r.uploadId, completedAt: r.completedAt, csvDownloadedAt: r.csvDownloadedAt, csvDownloadedBy: r.csvDownloadedBy,
  uniwareUploadedAt: r.uniwareUploadedAt, uniwareUploadedBy: r.uniwareUploadedBy,
})

const toRow = (r: PoReviewItem): ProcessedRow => ({
  handoff: handoffOf(r), uniware: UNIWARE_STATE_LABEL[stateOf(handoffOf(r))], waitingDays: daysWaiting(handoffOf(r)),
  id: r.uploadId, poNumber: r.poNumber ?? '', channel: r.channel ?? '', brand: r.brand ?? '', poDate: r.poDate ?? '', processedAt: istDateTime(r.completedAt), processedIso: r.completedAt ?? '',
  lines: r.lines, units: r.units, value: r.poValue, saleOrder: r.saleOrderCode ?? '', source: SOURCE_LABELS[r.source] ?? r.source, file: r.fileName, sourceKey: r.source, subject: r.subject,
  check: '', repunchPending: r.repunchPending ?? null, soAction: r.soAction ?? null, uniwareCancelled: r.uniwareCancelled ?? null, facility: r.facility ?? '',
  outside: r.uniwareOutside ?? null, inUniware: inUniwareOf(r.uniwareOutside),
})

const distinct = (rows: ProcessedRow[], k: keyof ProcessedRow) => [...new Set(rows.map((r) => String(r[k] ?? '')).filter(Boolean))].sort()

const PROCESSED_ALL = { status: PO_STATUS.COMPLETED }
/** Filters that keep the window: sorting and the PO Date range (that one widens the window to its own first day). */
const WINDOW_KEEPS = new Set<string>([SORT_FILTER_KEY, DATE_SORT_KEY, 'poDateFrom', 'poDateTo'])
/** The window's first day (IST, yyyy-mm-dd); '' = all dates. */
const windowFrom = (win: ProcessedWindow) => {
  const days = PROCESSED_WINDOW.OPTIONS.find((o) => o.key === win)?.days ?? 0
  return days ? istDay(new Date(Date.now() - (days - 1) * 86_400_000)) : ''
}

function Processed({ onCount, liveTick }: { onCount: (n: number) => void; liveTick: number }) {
  // Verification (2026-10-22): states of the loaded POs; `required` false = the check is switched off on the server.
  // 2026-11-03: they come with the Processed list itself (item.verify), no separate GET /po-verify?uploadIds=<all>.
  const [verifyOpen, setVerifyOpen] = useState<string | null>(null)
  const [repunchOpen, setRepunchOpen] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  // 2026-12-09: a window of days from the server (PROCESSED_WINDOW; ?window=), widened to an older PO Date filter;
  // whole list once, then a live change fetches only the POs that changed (useReviewList, newest first)
  const [win, setWin] = useUrlParam<ProcessedWindow>(PATHS.PO_REVIEW, URL_PARAM.WINDOW, oneOf(PROCESSED_WINDOW.OPTIONS.map((o) => o.key)), PROCESSED_WINDOW.DEFAULT)
  const [widenTo, setWidenTo] = useState('')
  // a search (server, all dates) and any other filter (all dates) set from the toolbar below
  const [serverQ, setServerQ] = useState('')
  const [filtersOn, setFiltersOn] = useState(false)
  const params = useMemo(() => {
    if (serverQ) return { status: PO_STATUS.COMPLETED, q: serverQ }
    const from = filtersOn ? '' : windowFrom(win)
    const wider = from && widenTo && widenTo < from ? widenTo : from
    return wider ? { status: PO_STATUS.COMPLETED, from: wider } : PROCESSED_ALL
  }, [win, widenTo, serverQ, filtersOn])
  const state = useReviewList(params, reload, liveTick, true)
  const baseRows = useMemo(() => (state.items ?? []).map(toRow), [state.items])
  const verify = useMemo(() => {
    const states = (state.items ?? []).flatMap((i): VerifyStateItem[] => (i.verify ? [{ uploadId: i.uploadId, ...i.verify, state: i.verify.state as VerifyState }] : []))
    return { required: states.some((v) => v.required), items: new Map(states.map((v) => [v.uploadId, v])) }
  }, [state.items])
  useEffect(() => { if (state.items) onCount(state.items.length) }, [state.items, onCount])
  const { accessFor } = useAuth()
  const canEdit = accessFor(PATHS.PO_REVIEW) === ACCESS.EDITOR
  const [note, setNote] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const done = (text: string) => { setNote({ tone: 'ok', text }); setReload((n) => n + 1) }
  const auth = useAuth()
  const mayDecideSo = canDecideSo('user' in auth ? auth.user : undefined)
  // 2026-12-22 (PM): verify / reject = Finance (special permission po-verify:verify; admin / developer always)
  const canVerify = auth.status === 'signedIn' && auth.can(CAPABILITY.PO_VERIFY)
  const fail = (text: string) => setNote({ tone: 'err', text })
  const rows = useMemo(() => baseRows.map((r) => {
    const v = verify.items.get(r.id)
    return { ...r, verify: v, check: v && verify.required ? CHECK_LABEL[v.state] : '' }
  }), [baseRows, verify])
  const toVerify = (r: ProcessedRow) => verify.required && r.verify?.state === VERIFY_STATE.TO_VERIFY

  // Bulk verify from a file (2026-11-02): the Processed download with Verified typed in its Check column, uploaded back;
  // read here, only the matching ids go to the server, BULK_MAX per call, one call after another.
  const fileInput = useRef<HTMLInputElement>(null)
  const [upload, setUpload] = useState<{ file: string; match: VerifyMatch } | null>(null)
  const [verifying, setVerifying] = useState<string | null>(null)
  const readVerified = async (file: File) => {
    setNote(null)
    setVerifying(VERIFY_UPLOAD.READING)
    try {
      const [table] = await sheetTables(await file.arrayBuffer())
      const match = matchVerified(table?.rows ?? [], rows.map((r) => ({
        id: r.id, saleOrder: r.saleOrder, poNumber: r.poNumber, channel: r.channel, toVerify: toVerify(r), verified: r.verify?.state === VERIFY_STATE.VERIFIED,
      })))
      if (!match) fail(VERIFY_UPLOAD.NO_CHECK_COLUMN)
      else if (!match.marked && !match.reject.length) fail(match.unclear.length ? `${VERIFY_UPLOAD.NONE_MARKED} ${VERIFY_UPLOAD.UNCLEAR(match.unclear)}` : VERIFY_UPLOAD.NONE_MARKED)
      else setUpload({ file: file.name, match })
    } catch (e) {
      fail(errorText(e))
    } finally {
      setVerifying(null)
    }
  }
  // The Excel download's Check column gets a dropdown (Verified / To verify), so nobody has to type it (no spelling slips).
  const checkList = verify.required ? [{ col: 'check' as const, values: [...VERIFY_UPLOAD.DROPDOWN], prompt: VERIFY_UPLOAD.DROPDOWN_PROMPT }] : undefined
  const verifyUploaded = async () => {
    if (!upload || upload.match.noRemark.length) return
    const ids = upload.match.ids
    const rej = upload.match.reject
    let verified = 0
    let skipped = 0
    let rejected = 0
    let failed = 0
    try {
      for (const part of chunks(ids, VERIFY_UPLOAD.BULK_MAX)) {
        setVerifying(VERIFY_UPLOAD.VERIFYING(verified + skipped, ids.length))
        const r = await verifyMany(part, VERIFY_UPLOAD.REMARK(upload.file))
        verified += r.verified.length
        skipped += r.skipped.length
      }
      for (const part of chunks(rej, VERIFY_UPLOAD.REJECT_MAX)) {
        setVerifying(VERIFY_UPLOAD.REJECTING(rejected + failed, rej.length))
        const r = await rejectMany(part.map((x) => ({ uploadId: x.id, remark: x.remark })))
        rejected += r.rejected
        failed += r.failed.length
      }
      setUpload(null)
      done([ids.length ? VERIFY_UPLOAD.DONE(verified, skipped) : '', rej.length ? VERIFY_UPLOAD.REJECT_DONE(rejected, failed) : ''].filter(Boolean).join(' '))
    } catch (e) {
      fail(errorText(e))
      if (verified) setReload((n) => n + 1)
    } finally {
      setVerifying(null)
    }
  }

  const s = useSection<ProcessedRow>(rows, ['poNumber', 'id', 'file', 'saleOrder', 'channel'])
  // a PO Date filter older than the window: the server brings from that day too (POs are processed on / after their PO date)
  const poDateFrom = typeof s.filters.poDateFrom === 'string' ? s.filters.poDateFrom : ''
  useEffect(() => { setWidenTo(poDateFrom) }, [poDateFrom])
  const windowStart = windowFrom(win)
  const widened = !!(windowStart && poDateFrom && poDateFrom < windowStart)
  // search: the server looks through every processed PO (after a short pause in typing); the screen keeps its own match too
  const typed = s.q.trim()
  useEffect(() => {
    const t = setTimeout(() => setServerQ(typed), typed ? PROCESSED_WINDOW.SEARCH_DEBOUNCE_MS : 0)
    return () => clearTimeout(t)
  }, [typed])
  // any filter other than the PO Date range / sorting = all dates (a Channel or Check count must cover every PO)
  const anyFilter = Object.entries(s.filters).some(([k, v]) => !WINDOW_KEEPS.has(k) && (Array.isArray(v) ? v.length > 0 : !!v))
  useEffect(() => { setFiltersOn(anyFilter) }, [anyFilter])
  const allDatesWhy = serverQ ? PROCESSED_WINDOW.SEARCHING_ALL : filtersOn ? PROCESSED_WINDOW.FILTERS_ALL : ''
  // Ticked rows (by id): CSV / Excel download only these; none ticked = every row shown. Rows that left the list drop out.
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const picked = rows.filter((r) => selected.has(r.id))
  const channelOptions = useChannelOptions(distinct(rows, 'channel'))
  const defs: FilterDef[] = [
    { key: SORT_FILTER_KEY, label: LIST_FILTER.SORT, type: 'sort', options: [{ value: LIST_SORT.CHANNEL, label: LIST_FILTER.SORT_CHANNEL }], placeholder: LIST_FILTER.SORT_DEFAULT_PROCESSED },
    // the PO Date / Processed At header sort: only its chip here
    { key: DATE_SORT_KEY, label: LIST_FILTER.DATE_SORT, type: 'sort', options: LIST_FILTER.DATE_SORT_OPTIONS, inPanel: false },
    { key: 'channel', label: 'Channel', type: 'multi', options: channelOptions },
    // PO Date range (user, 2026-11-02; next to the Newest / Oldest header sort)
    // one from - to field (user, 2026-11-03); values stay poDateFrom / poDateTo
    { key: 'poDate', label: LIST_FILTER.PO_DATE, type: 'dateRange', fromKey: 'poDateFrom', toKey: 'poDateTo' },
    { key: 'brand', label: 'Brand', type: 'multi', options: distinct(rows, 'brand') },
    { key: 'source', label: 'Source', type: 'multi', options: distinct(rows, 'source') },
    { key: 'uniware', label: 'Uniware', type: 'multi', options: Object.values(UNIWARE_STATE_LABEL) },
    ...(verify.required ? [{ key: 'check', label: VERIFY_TEXT.COLUMN, type: 'multi' as const, options: Object.values(CHECK_LABEL) }] : []),
    outsideFilterDef,
  ]
  const unverifiedPicked = picked.filter(toVerify).length
  const toVerifyCount = rows.filter(toVerify).length
  const pending = rows.filter((r) => stateOf(r.handoff) === UNIWARE_STATE.PENDING).length
  const waiting = rows.filter((r) => stateOf(r.handoff) === UNIWARE_STATE.DOWNLOADED).length
  // Bulk: the ticked POs as ONE combined CSV, or marked uploaded (only the downloaded, not-yet-uploaded ones).
  const markable = picked.filter((r) => stateOf(r.handoff) === UNIWARE_STATE.DOWNLOADED)
  // Create in Uniware (2026-11-09): the latest request of every PO not in Uniware yet; checked again while some are working.
  const [creates, setCreates] = useState<{ enabled: boolean; csvLoses: Set<string>; byId: Map<string, UniwareCreateState> }>({ enabled: false, csvLoses: new Set(), byId: new Map() })
  // 2026-12-31: switched off in Settings > Sale orders = the button stays, greyed, and says to use the CSV upload
  const soSettings = useSoSettings().data
  const createOff = createOffOf(soSettings)
  const canCreate = soSettings ? soSettings.createOnServer && soSettings.createEnabled : creates.enabled
  const [confirmCreate, setConfirmCreate] = useState(false)
  const notInUniware = useMemo(() => rows.filter((r) => stateOf(r.handoff) !== UNIWARE_STATE.UPLOADED).map((r) => r.id).slice(0, 500).join(','), [rows])
  const loadCreates = useCallback(async () => {
    try {
      const r = await uniwareCreateStates(notInUniware ? notInUniware.split(',') : [])
      setCreates({ enabled: r.enabled, csvLoses: new Set(r.csvLoses), byId: new Map(r.items.map((i) => [i.uploadId, i])) })
    } catch {
      // the button stays as it was; the list itself shows its own errors
    }
  }, [notInUniware])
  useEffect(() => { void loadCreates() }, [loadCreates])
  const working = [...creates.byId.values()].some((i) => i.status === UNIWARE_CREATE_STATUS.QUEUED || i.status === UNIWARE_CREATE_STATUS.CREATING)
  useEffect(() => {
    if (!working) return
    const t = setInterval(() => { void loadCreates() }, UNIWARE_CREATE_TEXT.POLL_MS)
    return () => clearInterval(t)
  }, [working, loadCreates])
  const isWorking = (r: ProcessedRow) => {
    const c = creates.byId.get(r.id)
    return !!c && (c.status === UNIWARE_CREATE_STATUS.QUEUED || c.status === UNIWARE_CREATE_STATUS.CREATING)
  }
  const creatable = picked.filter((r) => stateOf(r.handoff) !== UNIWARE_STATE.UPLOADED && !toVerify(r) && !isWorking(r))
  const mustWait = creatable.filter((r) => creates.csvLoses.has(r.id)).length
  const offText = createOff === null ? '' : [mustWait < creatable.length || !mustWait ? UNIWARE_CREATE_TEXT.OFF(createOff) : '', mustWait ? UNIWARE_CREATE_TEXT.OFF_WAIT(mustWait) : ''].filter(Boolean).join(' ')
  const runCreate = async () => {
    setConfirmCreate(false)
    setBulkBusy(true)
    try {
      const r = await createInUniware(creatable.map((x) => x.id))
      const name = (id: string) => rows.find((x) => x.id === id)?.poNumber ?? id
      done(UNIWARE_CREATE_TEXT.QUEUED(r.queued.length, r.refused.map((x) => `${name(x.uploadId)}: ${x.reason}`)))
      await loadCreates()
    } catch (e) {
      fail(errorText(e))
    } finally {
      setBulkBusy(false)
    }
  }
  // 2026-11-25: download / mark first check Uniware (already punched outside POST_FG? warn: skip them or go ahead)
  const outsideGuard = useOutsideGuard()
  const bulk = async (what: 'csv' | 'mark') => {
    const ids = (what === 'csv' ? picked : markable).map((r) => r.id)
    await outsideGuard.guard(ids, what === 'csv' ? 'download' : 'mark', async (use) => {
      if (!use.length) return
      setBulkBusy(true)
      try {
        // One PO: its own file named after the sale order; several: one combined CSV.
        if (what === 'csv') { await (use.length === 1 ? downloadOneCsv(use[0]) : downloadCombinedCsv(use)); done(UNIWARE_TEXT.DOWNLOADED(use.length)) }
        else { await markUniwareUploaded(use); done(UNIWARE_TEXT.MARKED(use.length)) }
      } catch (e) {
        fail(errorText(e))
      } finally {
        setBulkBusy(false)
      }
    })
  }
  // One Download button (user, 2026-10-26): the main click is the POs (this table) as Excel, the ticked ones or, with
  // none ticked, every PO shown (search + filters); the arrow gives CSV and the POs' line items. Read only.
  const T = LINE_ITEMS_TEXT
  // Header Newest / Oldest + Sort by channel (Filters panel): the table, the downloads and the line items follow this order.
  const ordered = useMemo(() => orderRows(s.filtered, s.filters, { poDate: (r) => r.poDate, processedAt: (r) => r.processedIso }), [s.filtered, s.filters])
  const linePos = picked.length ? picked : ordered
  const tooManyLines = linePos.length > LINE_ITEMS.ALL_MAX
  const downloadLines = async (kind: 'csv' | 'excel') => {
    setBulkBusy(true)
    try {
      const lines = await getLineItems(linePos.map((r) => r.id))
      await (kind === 'csv' ? downloadLineItemsCsv(lines) : downloadLineItemsExcel(lines))
      const missing = new Set(lines.filter((l) => l.s3Missing).map((l) => l.uploadId)).size
      setNote({ tone: 'ok', text: T.DONE(linePos.length, lines.length) + (missing ? T.S3_MISSING(missing) : '') })
    } catch (e) {
      fail(errorText(e))
    } finally {
      setBulkBusy(false)
    }
  }
  const linesHint = tooManyLines ? T.TOO_MANY(LINE_ITEMS.ALL_MAX, linePos.length, picked.length > 0) : T.HINT
  const linesGroup = T.GROUP_LINES(linePos.length, picked.length > 0)
  const tableRows = linePos
  const downloadItems: DownloadItem[] = [
    { group: T.GROUP_TABLE(tableRows.length, picked.length > 0), label: T.EXCEL, onClick: () => void exportRowsExcel('processed_pos', PEXPORT, tableRows, checkList), disabled: !tableRows.length },
    { group: T.GROUP_TABLE(tableRows.length, picked.length > 0), label: T.CSV, onClick: () => exportRows('processed_pos', 'csv', PEXPORT, tableRows), disabled: !tableRows.length },
    { group: linesGroup, label: T.EXCEL, onClick: () => void downloadLines('excel'), disabled: !linePos.length || tooManyLines, hint: linesHint },
    { group: linesGroup, label: T.CSV, onClick: () => void downloadLines('csv'), disabled: !linePos.length || tooManyLines, hint: linesHint },
  ]
  const box = 'rounded-[var(--radius)] border border-line bg-surface px-4 py-10 text-center text-[13px] text-ink-600'
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-600">
        <span>{PROCESSED_WINDOW.LABEL}</span>
        <PillToggle value={win} onChange={setWin} options={PROCESSED_WINDOW.OPTIONS.map((o) => ({ key: o.key, label: o.label }))} />
        {allDatesWhy ? <span className="font-medium text-primary">{allDatesWhy}</span>
          : win !== PROCESSED_WINDOW.ALL && <span className="text-ink-400">{widened ? PROCESSED_WINDOW.WIDENED(poDateFrom) : PROCESSED_WINDOW.NOTE}</span>}
      </div>
      <SectionToolbar q={s.q} setQ={s.setQ} placeholder="Search PO number, sale order, channel, file, ingest ID (all dates)…" filtersOpen={s.open} onToggleFilters={() => s.setOpen(!s.open)} activeFilters={s.active}
        entity="Processed POs" onExport={(e) => exportRows('processed_pos', e, PEXPORT, tableRows)}
        exportMenu={
          <DownloadMenu busy={bulkBusy}
            label={T.POS_BUTTON(tableRows.length)} title={T.POS_HINT} items={downloadItems} />
        }
        selectedCount={picked.length} onClearSelection={() => { setSelected(new Set()); setConfirmCreate(false) }} selectionAt="left"
        primary={canVerify && verify.required ? (
          <span className="inline-flex flex-wrap gap-2">
            {verify.required && (
              <>
                <input ref={fileInput} type="file" accept={VERIFY_UPLOAD.ACCEPT} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void readVerified(f) }} />
                <button onClick={() => fileInput.current?.click()} disabled={!!verifying || bulkBusy} title={VERIFY_UPLOAD.BUTTON_HINT}
                  className="pf-press inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] border border-ok/50 px-3 text-[13px] font-semibold text-ok hover:bg-ok-soft disabled:opacity-60">
                  <ShieldCheck className="size-4" />{VERIFY_UPLOAD.BUTTON}
                </button>
              </>
            )}
          </span>
        ) : undefined}
      />
      <Reveal open={s.open}><FilterPanel defs={defs} value={s.filters} onApply={s.setFilters} onClose={() => s.setOpen(false)} /></Reveal>
      {outsideGuard.dialog}
      {!s.open && <FilterChips defs={defs} value={s.filters} onChange={s.setFilters} />}
      {/* What still has to go to Uniware: click to show only those. */}
      {(
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          {toVerifyCount > 0 && <button onClick={() => s.setFilters({ ...s.filters, check: [VERIFY_TEXT.TO_VERIFY] })} className="pf-press rounded-full bg-crit-soft px-3 py-1 font-semibold text-crit hover:opacity-90">{VERIFY_TEXT.TO_VERIFY_CHIP(toVerifyCount)}</button>}
          {pending > 0 && <button onClick={() => s.setFilters({ ...s.filters, uniware: [UNIWARE_STATE_LABEL.pending] })} className="pf-press rounded-full bg-warn-soft px-3 py-1 font-semibold text-warn hover:opacity-90">{pending} not downloaded</button>}
          {waiting > 0 && <button onClick={() => s.setFilters({ ...s.filters, uniware: [UNIWARE_STATE_LABEL.downloaded] })} className="pf-press rounded-full bg-info-soft px-3 py-1 font-semibold text-info hover:opacity-90">{waiting} downloaded, not in Uniware</button>}
          <OutsideStrip compact kind="processed" filters={s.filters} setFilters={s.setFilters} canEdit={canEdit} liveTick={liveTick} />
          <span className="text-ink-400">These stay here until they are marked uploaded; then they show in PO Overview.</span>
        </div>
      )}
      {verifying && <div className="pf-tab-in rounded-[var(--radius)] bg-alt px-3 py-2 text-[12.5px] text-ink-600">{verifying}</div>}
      {upload && !verifying && (
        <div className="pf-tab-in space-y-2 rounded-[var(--radius)] border border-ok/40 bg-ok-soft/40 px-3 py-2.5 text-[12.5px] text-ink-900">
          <div className="font-semibold">{VERIFY_UPLOAD.SUMMARY(upload.file, upload.match.marked)}</div>
          <ul className="list-disc space-y-0.5 pl-5 text-ink-600">
            <li className="font-semibold text-ok">{VERIFY_UPLOAD.WILL(upload.match.ids.length)}</li>
            {upload.match.reject.length > 0 && <li className="font-semibold text-crit">{VERIFY_UPLOAD.WILL_REJECT(upload.match.reject.length)}</li>}
            {upload.match.noRemark.length > 0 && <li className="font-semibold text-crit">{VERIFY_UPLOAD.NO_REMARK(upload.match.noRemark)}</li>}
            {upload.match.partly.length > 0 && <li className="text-warn">{VERIFY_UPLOAD.PARTLY(upload.match.partly)}</li>}
            {upload.match.alreadyVerified > 0 && <li>{VERIFY_UPLOAD.ALREADY(upload.match.alreadyVerified)}</li>}
            {upload.match.notNeeded > 0 && <li>{VERIFY_UPLOAD.NOT_NEEDED(upload.match.notNeeded)}</li>}
            {upload.match.notFound.length > 0 && <li className="text-warn">{VERIFY_UPLOAD.NOT_FOUND(upload.match.notFound)}</li>}
            {upload.match.unclear.length > 0 && <li className="text-warn">{VERIFY_UPLOAD.UNCLEAR(upload.match.unclear)}</li>}
          </ul>
          <div className="flex gap-2">
            <button onClick={() => void verifyUploaded()} disabled={(!upload.match.ids.length && !upload.match.reject.length) || upload.match.noRemark.length > 0} className="pf-press inline-flex h-8 items-center gap-1.5 rounded-[var(--radius)] bg-ok px-3 text-[12.5px] font-semibold text-white hover:opacity-90 disabled:opacity-50"><Check className="size-4" />{VERIFY_UPLOAD.CONFIRM(upload.match.ids.length, upload.match.reject.length)}</button>
            <button onClick={() => setUpload(null)} className="rounded-[var(--radius)] px-3 text-[12.5px] text-ink-600 hover:bg-alt">{VERIFY_UPLOAD.CANCEL}</button>
          </div>
        </div>
      )}
      <FloatingNote text={note?.text} tone={note?.tone === 'ok' ? 'ok' : 'crit'} onClose={() => setNote(null)} />
      {canEdit && createOff !== null && (
        <div className="rounded-[var(--radius)] bg-warn-soft px-3 py-2 text-[12.5px] text-warn">{UNIWARE_CREATE_TEXT.OFF(createOff)}{mustWait > 0 && <span className="font-semibold"> {UNIWARE_CREATE_TEXT.OFF_WAIT(mustWait)}</span>}</div>
      )}
      {canEdit && (
        <ActionBar count={picked.length} showCount={false} onClear={() => { setSelected(new Set()); setConfirmCreate(false) }}>
          {confirmCreate && canCreate && creatable.length > 0 ? (
            <>
              <span className="font-semibold text-ink-900">{UNIWARE_CREATE_TEXT.CONFIRM_TITLE(creatable.length)}</span>
              <span className="max-w-[460px] truncate text-ink-600" title={UNIWARE_CREATE_TEXT.CONFIRM_BODY}>{UNIWARE_CREATE_TEXT.CONFIRM_BODY}</span>
              <button onClick={() => void runCreate()} disabled={bulkBusy} className="pf-press inline-flex h-8 items-center gap-1.5 rounded-[var(--radius)] bg-primary px-3 text-[12.5px] font-semibold text-white hover:opacity-90 disabled:opacity-50"><UploadIcon className="size-4" />{UNIWARE_CREATE_TEXT.CONFIRM}</button>
            <button onClick={() => setConfirmCreate(false)} className="rounded-[var(--radius)] px-3 text-[12.5px] text-ink-600 hover:bg-alt">{UNIWARE_CREATE_TEXT.CANCEL}</button>
            </>
          ) : (
            <>
            {<button onClick={() => void bulk('csv')} disabled={bulkBusy || unverifiedPicked > 0} title={unverifiedPicked ? VERIFY_TEXT.BLOCKED(unverifiedPicked) : undefined} className="pf-press inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] bg-primary px-3 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-60">
              <DownloadIcon className="size-4" />{UNIWARE_TEXT.BULK_DOWNLOAD(picked.length)}
            </button>}
            {createOff !== null && creatable.length > 0 && (
              <span title={offText}>
                <button type="button" disabled className="pointer-events-none inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] border border-line px-3 text-[13px] font-semibold text-ink-400 opacity-70">
                  <UploadIcon className="size-4" />{UNIWARE_CREATE_TEXT.BUTTON(creatable.length)}
                </button>
              </span>
            )}
            {canCreate && creatable.length > 0 && (
              <button onClick={() => setConfirmCreate(true)} disabled={bulkBusy || creatable.length > UNIWARE_CREATE_TEXT.MAX}
                title={creatable.length > UNIWARE_CREATE_TEXT.MAX ? UNIWARE_CREATE_TEXT.TOO_MANY(UNIWARE_CREATE_TEXT.MAX) : UNIWARE_CREATE_TEXT.BUTTON_HINT}
                className="pf-press inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] border border-primary px-3 text-[13px] font-semibold text-primary hover:bg-primary/10 disabled:opacity-60">
                <UploadIcon className="size-4" />{UNIWARE_CREATE_TEXT.BUTTON(creatable.length)}
              </button>
            )}
            {markable.length > 0 && (
              <button onClick={() => void bulk('mark')} disabled={bulkBusy} className="pf-press inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] bg-ok px-3 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-60">
                <UploadIcon className="size-4" />{UNIWARE_TEXT.BULK_MARK(markable.length)}
              </button>
            )}
              {unverifiedPicked > 0 && <BarWarn>{VERIFY_TEXT.BLOCKED(unverifiedPicked)}</BarWarn>}
              <OutsideBulkBar compact findings={picked.flatMap((r) => (r.outside ? [r.outside] : []))} canEdit={canEdit} onDone={(m) => { setSelected(new Set()); done(m) }} />
            </>
          )}
        </ActionBar>
      )}
      {state.error ? (
        <div className="flex items-center gap-3 rounded-[var(--radius)] border border-crit/30 bg-crit-soft px-4 py-3 text-[13px] text-crit">
          <AlertTriangle className="size-4" /> Could not load processed POs: {state.error}
          <button onClick={() => setReload((n) => n + 1)} className="ml-auto font-semibold">Retry</button>
        </div>
      ) : state.loading ? (
        <div className={box}>Loading processed POs…</div>
      ) : !rows.length ? (
        <div className={box}>{PROCESSED_FILTER.NONE}</div>
      ) : (
        <DataGrid cols={PCOLS} rows={ordered} rowKey={(r) => r.id} pageSize={LIST_PAGE_SIZE} pageSizeKey="processed" selected={selected} onSelectedChange={setSelected} onRowClick={(r) => setPanelOpen(r.id)}
          // Newest / Oldest first from the PO Date and Processed At headers
          headFilter={(k) => (k === 'poDate' ? <ColumnSort filters={s.filters} setFilters={s.setFilters} field="poDate" title={LIST_FILTER.PO_DATE} />
            : k === 'processedAt' ? <ColumnSort filters={s.filters} setFilters={s.setFilters} field="processedAt" title={LIST_FILTER.PROCESSED_AT} /> : null)}
          // As PO Working's critical rows: a thin stripe on the row's left edge while it is not in Uniware (red 10+ days, yellow 5+).
          rowClass={(r) => {
            if (stateOf(r.handoff) === UNIWARE_STATE.UPLOADED) return ''
            const tone = ageTone(r.waitingDays)
            return tone === 'crit' ? '[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-crit)]' : tone === 'warn' ? '[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-warn)]' : ''
          }}
          trailing={[
            { label: 'Source', render: (r) => <SourceCell source={r.source} subject={r.subject} fallback={r.poNumber} icon={SRC_ICON[r.source as keyof typeof SRC_ICON] ?? Mail} /> },
            { label: 'Original file', render: (r) => <FileCell uploadId={r.id} name={r.file} /> },
            ...(verify.required ? [{
              label: VERIFY_TEXT.COLUMN,
              render: (r: ProcessedRow) => <CheckCell row={r} canEdit={canEdit} onOpen={() => setVerifyOpen(r.id)} />,
              // ↓ = still to verify first.
              sortValue: (r: ProcessedRow) => (r.verify?.state === VERIFY_STATE.TO_VERIFY ? 1 : 0),
            }] : []),
            {
              label: UNIWARE_TEXT.COLUMN, render: (r) => (
                <span className="flex flex-col items-start gap-1">
                  <UniwareCell h={r.handoff} canEdit={canEdit} onDone={done} onError={fail} create={creates.byId.get(r.id)} />
                  {r.outside && <OutsideBadge f={r.outside} poNumber={r.poNumber} canEdit={canEdit} onDone={done} />}
                </span>
              ),
              // ↓ = waiting longest first (not downloaded before downloaded on the same day), POs already in Uniware last.
              sortValue: (r) => (stateOf(r.handoff) === UNIWARE_STATE.UPLOADED ? -1 : r.waitingDays * 2 + (stateOf(r.handoff) === UNIWARE_STATE.PENDING ? 1 : 0)),
              sortHint: UNIWARE_TEXT.SORT_HINT,
            },
            // Re-punch (2026-11-03): Uniware refused the sale order -> new code (+ edits) through Approvals
            { label: SO_TEXT.COLUMN, render: (r: ProcessedRow) => <RepunchCell row={r} canEdit={canEdit} canDecide={mayDecideSo} onOpen={() => setRepunchOpen(r.id)} onDone={done} onFail={fail} /> },
          ]} />
      )}
      {verifyOpen && <VerifyPanel uploadId={verifyOpen} canEdit={canVerify} onClose={() => setVerifyOpen(null)} onDone={done} />}
      {panelOpen && <PoPanel uploadId={panelOpen} canEdit={canEdit} onClose={() => setPanelOpen(null)} onDone={done} onRepunch={(id) => { setPanelOpen(null); setRepunchOpen(id) }} />}
      {repunchOpen && <RepunchPanel uploadId={repunchOpen} canEdit={canEdit} onClose={() => setRepunchOpen(null)} onDone={done} />}
    </div>
  )
}

/** One clickable chip per state, all the same height (2026-11-10): Verified (green, who / when on hover), Optional (grey,
 * channel switch OFF), To verify (amber); click = open the check. In Uniware (marked before the check existed) = plain badge. */
const CHIP = 'pf-press inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold leading-none transition-[filter,box-shadow] duration-150 hover:brightness-95 hover:shadow-[0_0_0_1px_currentColor]'
function CheckCell({ row, canEdit, onOpen }: { row: ProcessedRow; canEdit: boolean; onOpen: () => void }) {
  const v = row.verify
  if (!v) return <span className="text-ink-400">—</span>
  if (v.state === VERIFY_STATE.NOT_NEEDED) return <Badge tone="neutral">{VERIFY_TEXT.NOT_NEEDED}</Badge>
  const action = canEdit ? VERIFY_TEXT.VERIFY : VERIFY_TEXT.VIEW
  if (v.state === VERIFY_STATE.VERIFIED) {
    return (
      <button type="button" onClick={onOpen} title={`${VERIFY_TEXT.BY(v.by, istDateTime(v.at))} · ${VERIFY_TEXT.CLICK_VIEW}`} className={`${CHIP} bg-ok-soft text-ok`}>
        <ShieldCheck className="size-3" />{VERIFY_TEXT.VERIFIED}
      </button>
    )
  }
  // Channel switched OFF (Users & Roles -> Settings): not locked; verifying is optional.
  if (v.state === VERIFY_STATE.NOT_REQUIRED) {
    return (
      <button type="button" onClick={onOpen} title={`${VERIFY_TEXT.OPTIONAL_HINT} · ${VERIFY_TEXT.CLICK_TO(action)}`} className={`${CHIP} bg-slate-100 text-slate-600`}>
        {VERIFY_TEXT.OPTIONAL}
      </button>
    )
  }
  return (
    <button type="button" onClick={onOpen} title={VERIFY_TEXT.CLICK_TO(action)} className={`${CHIP} bg-warn-soft text-warn`}>
      <AlertTriangle className="size-3" />{VERIFY_TEXT.TO_VERIFY}<ArrowRight className="size-3" />
    </button>
  )
}

/**
 * Sale order actions (2026-12-16): waiting for approval (amber); cancelled from POST FG (closed); re-punched with the old
 * code waiting for its Uniware cancel (COPT ticks "Cancelled in Uniware"); else Cancel / Re-punch for editors, with a
 * red "Cancelled in Uniware" when Uniware says so.
 */
function RepunchCell({ row, canEdit, canDecide, onOpen, onDone, onFail }: {
  row: ProcessedRow; canEdit: boolean; canDecide: boolean; onOpen: () => void; onDone: (text: string) => void; onFail: (text: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const label = soButtonLabel(useSoSettings().data)
  const so = row.soAction
  // One chip per state, the same height as the Check column's (2026-12-16 polish: blend with the table).
  if (row.repunchPending) {
    return (
      <button type="button" onClick={onOpen} title={`${REPUNCH_TEXT.WAITING_HINT} · ${VERIFY_TEXT.VIEW}`} className={`${SO_CHIP_BTN} bg-warn-soft text-warn`}>
        <RotateCcw className="size-3" />{REPUNCH_TEXT.WAITING}
      </button>
    )
  }
  if (so?.action === 'cancel') return <span title={SO_TEXT.CLOSED_HINT(so.code)} className={`${SO_CHIP} bg-slate-100 text-slate-600`}>{SO_TEXT.CLOSED}</span>
  if (soWaiting(so)) {
    const handDone = () => {
      if (!window.confirm(SO_TEXT.HAND_DONE_CONFIRM(so.code))) return
      setBusy(true)
      soCancelledByHand(so.id).then(() => onDone(SO_TEXT.HAND_DONE_OK(so.code)), (e: unknown) => onFail(e instanceof Error ? e.message : String(e))).finally(() => setBusy(false))
    }
    return (
      <span className="inline-flex items-center gap-1.5">
        <span title={so.error ?? SO_TEXT.WAITING_CANCEL_HINT(so.code, so.newCode)} className={`${SO_CHIP} bg-warn-soft text-warn`}>{SO_TEXT.WAITING_CANCEL}</span>
        {canDecide && (
          <button type="button" onClick={handDone} disabled={busy} title={SO_TEXT.HAND_DONE} aria-label={SO_TEXT.HAND_DONE} className={SO_TICK_BTN}><CheckCheck className="size-3.5" /></button>
        )}
      </span>
    )
  }
  // Settings > Sale orders: both switched off = no button (the states above still show)
  const may = canEdit && !!row.saleOrder && !!label
  if (row.uniwareCancelled) {
    const hint = SO_TEXT.UNIWARE_CANCELLED_HINT(row.uniwareCancelled.code)
    return may
      ? <button type="button" onClick={onOpen} title={hint} className={`${SO_CHIP_BTN} bg-crit-soft text-crit`}>{SO_TEXT.UNIWARE_CANCELLED}<ArrowRight className="size-3" /></button>
      : <span title={hint} className={`${SO_CHIP} bg-crit-soft text-crit`}>{SO_TEXT.UNIWARE_CANCELLED}</span>
  }
  if (!may) return <span className="text-ink-400">—</span>
  return (
    <button type="button" onClick={onOpen} title={SO_TEXT.BUTTON_HINT} className={`${SO_CHIP_BTN} bg-alt text-ink-600 hover:text-primary`}>
      <RotateCcw className="size-3" />{label}
    </button>
  )
}
