import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle, ArrowRight, Check, Download, ExternalLink, MessageSquareText, Search, X } from 'lucide-react'
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge, Button, Drawer, Modal, PageTitle, SubTabs } from '../components/ui'
import { DataGrid, FilterChips, FilterPanel, countActive, inputCls, type FilterDef, type FilterValues } from '../components/kit'
import { Reveal } from '../components/shell'
import { FloatingNote } from '../components/ActionBar'
import { ApiError } from '../api/client'
import { approveSubmission, putbackDone, bulkApprove, bulkReject, getApproval, listApprovals, listMarginRequests, listTransferRequests, rejectSubmission, type ApprovalDetail, type ApprovalItem, type BulkItemResult, type SoApproval } from '../api/approvals'
import type { Num } from '../api/poReview'
import {
  APPROVAL_BULK, APPROVAL_BULK_RESULT, APPROVAL_ERROR, APPROVAL_FILTER, APPROVAL_KIND, APPROVAL_KIND_LABEL, APPROVAL_STATUS, APPROVAL_TABS, APPROVAL_TEXT, TRANSFER_APPROVAL_TEXT,
  APPROVAL_REOPENED_LABEL, APPROVALS_VIEW, FIX_FIELD_LABEL, ISSUE_LABELS, MARGIN_TEXT, PO_REVIEW_REMARK_MAX, type ApprovalKind, type ApprovalsView, type ApprovalStatus,
} from '../constants/poReview'
import { SEARCH_DELAY_MS } from '../constants/poOverview'
import { APPROVAL_PRICE_TEXT, PRICE_CHECK_TEXT, PRICE_CHOICE } from '../constants/priceDifferences'
import { REVIEW_LIVE } from '../constants/poReview'
import { useLiveReview } from '../lib/liveReview'
import { LiveDot } from '../components/LiveDot'
import { istDateTime } from '../lib/time'
import { PATHS, URL_PARAM } from '../constants/pages'
import { oneOf, useUrlParam } from '../lib/urlState'
import { fmtDate, type ColKind } from '../lib/ops'
import { useOutsideGuard } from './ops/useOutsideGuard'
import MarginApprovals from './MarginApprovals'
import TransferApprovals from './TransferApprovals'
import { SO_PART_LABEL, SO_STAGE_TEXT, SO_TEXT, type SoPart } from '../constants/poReview'
import { SoStageLine } from '../components/SoStageLine'
import { errorText } from '../lib/friendlyError'

/*
 * Approvals (2026-10-15, user): PO reviews the reviewers submitted. Pending (oldest first) / Approved / Rejected tabs
 * with counts; a row opens everything about it: who submitted and when, what the reviewer fixed (old -> new), how each
 * issue was resolved, the PO header and its lines as they will be saved, the PO file. Approvers (admin, developer)
 * Approve (creates the PO, sale order, Uniware CSV) or Reject with a reason.
 * 2026-11-02 (user): "Approval type" (From review / Master update; more kinds later) and "Errors fixed" columns,
 * Submitted at last; Filters (channel, type, errors fixed, submitted by, submitted from / to) run on the server;
 * approvers tick rows on Pending and Approve / Reject them together, each exactly like the single action, with a
 * warning (and a box to tick) when one updates the master.
 */

type Row = {
  id: string; poNumber: string; channel: string; kind: string; fixed: string; submittedBy: string; submittedAt: string
  decidedBy: string; decidedAt: string; saleOrder: string; reason: string; item: ApprovalItem
}

/** "Location not mapped · Price mismatch ×2 · Other (accepted)" */
const fixedText = (a: ApprovalItem) =>
  a.fixedIssues.map((i) => {
    const n = i.fixed + i.accepted
    return `${ISSUE_LABELS[i.type] ?? i.type}${n > 1 ? ` ×${n}` : ''}${i.accepted && !i.fixed ? ' (accepted)' : ''}`
  }).join(' · ') || '—'

const who = (p: { name: string | null; email: string | null } | null) => p?.name || p?.email || '—'
const toRow = (a: ApprovalItem): Row => ({
  id: a.id, poNumber: a.poNumber ?? '—', channel: a.channel ?? '—',
  // "From review · Reopened (was: <reason>)" when it was submitted after a reopen from Rejected (2026-11-03)
  kind: `${APPROVAL_KIND_LABEL[a.kind] ?? a.kind}${a.repunch ? ` ${a.repunch.fromCode} → ${a.repunch.toCode} (${a.repunch.reason})` : ''}${a.cancel ? ` ${a.cancel.fromCode} (${a.cancel.status})` : ''}${a.status === 'pending' && a.soApproval?.parts.some((p) => p.status === 'pending') ? ` · waiting: ${a.soApproval.parts.filter((p) => p.status === 'pending').map((p) => SO_PART_LABEL[p.part]).join(' + ')}` : ''}${a.reopened ? ` · Reopened${a.reopened.rejectedReason ? ` (was: ${a.reopened.rejectedReason})` : ''}` : ''}`,
  fixed: fixedText(a),
  submittedBy: who(a.submittedBy), submittedAt: istDateTime(a.submittedAt), decidedBy: who(a.decidedBy), decidedAt: istDateTime(a.decidedAt),
  saleOrder: a.saleOrderCode ?? '—', reason: a.decisionRemark ?? '—', item: a,
})

const BASE: [string, keyof Row, ColKind][] = [['PO Number', 'poNumber', 'mono'], ['Channel', 'channel', 'text'], ['Approval type', 'kind', 'text'], ['Errors fixed', 'fixed', 'text'], ['Submitted by', 'submittedBy', 'text']]
const SUBMITTED_AT: [string, keyof Row, ColKind] = ['Submitted at', 'submittedAt', 'mono']
// Submitted at is the last column on every tab (user, 2026-11-02).
const COLS: Record<ApprovalStatus, [string, keyof Row, ColKind][]> = {
  [APPROVAL_STATUS.PENDING]: [...BASE, SUBMITTED_AT],
  [APPROVAL_STATUS.APPROVED]: [...BASE, ['Approved by', 'decidedBy', 'text'], ['Approved at', 'decidedAt', 'mono'], ['Sale order', 'saleOrder', 'mono'], SUBMITTED_AT],
  [APPROVAL_STATUS.REJECTED]: [...BASE, ['Rejected by', 'decidedBy', 'text'], ['Rejected at', 'decidedAt', 'mono'], ['Reason', 'reason', 'text'], SUBMITTED_AT],
}

/** The panel's labels -> the values the list API takes. */
const KIND_BY_LABEL = Object.fromEntries(Object.entries(APPROVAL_KIND_LABEL).map(([k, l]) => [l, k])) as Record<string, ApprovalKind>
const ISSUE_BY_LABEL = Object.fromEntries(Object.entries(ISSUE_LABELS).map(([k, l]) => [l, k]))

type Notice = { tone: 'ok' | 'warn'; text: string }

/** What a bulk call answered, as one line: "2 approved, 1 returned to In Review (PO 123: ...)". */
const bulkSummary = (out: BulkItemResult[]): Notice => {
  const of = (r: string) => out.filter((x) => x.result === r)
  const parts: string[] = []
  if (of(APPROVAL_BULK_RESULT.APPROVED).length) parts.push(`${of(APPROVAL_BULK_RESULT.APPROVED).length} approved`)
  if (of(APPROVAL_BULK_RESULT.REJECTED).length) parts.push(`${of(APPROVAL_BULK_RESULT.REJECTED).length} rejected`)
  for (const [r, label] of [[APPROVAL_BULK_RESULT.RETURNED, 'returned to In Review'], [APPROVAL_BULK_RESULT.FAILED, 'not done']] as const) {
    const xs = of(r)
    if (xs.length) parts.push(`${xs.length} ${label} (${xs.map((x) => `PO ${x.poNumber ?? x.id}: ${x.message ?? ''}`).join('; ')})`)
  }
  const allDone = out.every((x) => x.result === APPROVAL_BULK_RESULT.APPROVED || x.result === APPROVAL_BULK_RESULT.REJECTED)
  return { tone: allDone ? 'ok' : 'warn', text: APPROVAL_TEXT.BULK_DONE(parts.join(', ')) }
}

const money = (v: Num | number | unknown) => (v === '' || v === null || v === undefined ? '—' : `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
const shown = (v: unknown) => (v === null || v === undefined || v === '' ? '' : String(v))

/**
 * Approvals has two kinds (2026-11-06): PO reviews (below) and Margin changes (pages/MarginApprovals.tsx, two-layer
 * approval). The kind is in the address (?view=margin), so a refresh or a shared link keeps it.
 */
export default function Approvals() {
  const [view, setView] = useUrlParam<ApprovalsView>(PATHS.APPROVALS, URL_PARAM.VIEW, oneOf(Object.values(APPROVALS_VIEW)), APPROVALS_VIEW.PO)
  const margins = useQuery({ queryKey: ['approvals', 'margins', 'open'], queryFn: ({ signal }) => listMarginRequests('open', signal) })
  const transfers = useQuery({ queryKey: ['approvals', 'transfers', 'open'], queryFn: ({ signal }) => listTransferRequests('open', signal) })
  const waiting: Partial<Record<ApprovalsView, number>> = { [APPROVALS_VIEW.MARGIN]: margins.data?.counts.open, [APPROVALS_VIEW.TRANSFER]: transfers.data?.open }
  const switcher = (
    <div className="inline-flex rounded-[var(--radius)] bg-alt/70 p-1">
      {([[APPROVALS_VIEW.PO, MARGIN_TEXT.VIEW_PO], [APPROVALS_VIEW.MARGIN, MARGIN_TEXT.VIEW_MARGIN], [APPROVALS_VIEW.TRANSFER, TRANSFER_APPROVAL_TEXT.VIEW]] as const).map(([k, label]) => (
        <button key={k} type="button" onClick={() => setView(k)}
          className={`rounded-md px-3 py-1 text-[12.5px] font-semibold transition-colors ${view === k ? 'bg-surface text-ink-900 shadow-sm' : 'text-ink-600 hover:text-ink-900'}`}>
          {label}{waiting[k] ? <span className="ml-1.5 rounded-full bg-warn-soft px-1.5 text-[11px] text-warn">{waiting[k]}</span> : null}
        </button>
      ))}
    </div>
  )
  if (view === APPROVALS_VIEW.MARGIN) {
    return (
      <div className="space-y-5">
        <PageTitle title="Approvals" sub={MARGIN_TEXT.VIEW_MARGIN} />
        {switcher}
        <MarginApprovals />
      </div>
    )
  }
  if (view === APPROVALS_VIEW.TRANSFER) {
    return (
      <div className="space-y-5">
        <PageTitle title="Approvals" sub={TRANSFER_APPROVAL_TEXT.VIEW} />
        {switcher}
        <TransferApprovals />
      </div>
    )
  }
  return <PoReviewApprovals switcher={switcher} />
}

function PoReviewApprovals({ switcher }: { switcher: ReactNode }) {
  const qc = useQueryClient()
  const [tab, setTab] = useUrlParam<ApprovalStatus>(PATHS.APPROVALS, URL_PARAM.TAB, oneOf(Object.values(APPROVAL_STATUS)), APPROVAL_STATUS.PENDING)
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [filters, setFilters] = useState<FilterValues>({})
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [bulk, setBulk] = useState<'approve' | 'reject' | null>(null)
  useEffect(() => { const t = setTimeout(() => setSearch(q), SEARCH_DELAY_MS); return () => clearTimeout(t) }, [q])

  // The panel's labels sent as the API's values; lists go comma-separated (= any of them).
  const query = useMemo(() => {
    const arr = (k: string) => (Array.isArray(filters[k]) ? filters[k] : [])
    const kinds = arr(APPROVAL_FILTER.KIND).map((l) => KIND_BY_LABEL[l]).filter(Boolean)
    const reopened = arr(APPROVAL_FILTER.KIND).includes(APPROVAL_REOPENED_LABEL)
    return {
      [APPROVAL_FILTER.CHANNEL]: arr(APPROVAL_FILTER.CHANNEL),
      // both kinds ticked = every kind
      [APPROVAL_FILTER.KIND]: kinds.length === 1 ? kinds[0] : '',
      [APPROVAL_FILTER.ISSUE]: arr(APPROVAL_FILTER.ISSUE).map((l) => ISSUE_BY_LABEL[l] ?? l),
      [APPROVAL_FILTER.SUBMITTED_BY]: arr(APPROVAL_FILTER.SUBMITTED_BY),
      [APPROVAL_FILTER.FROM]: typeof filters[APPROVAL_FILTER.FROM] === 'string' ? filters[APPROVAL_FILTER.FROM] : '',
      [APPROVAL_FILTER.TO]: typeof filters[APPROVAL_FILTER.TO] === 'string' ? filters[APPROVAL_FILTER.TO] : '',
      [APPROVAL_FILTER.REOPENED]: reopened ? 'true' : '',
    }
  }, [filters])
  // Every page of the tab (2026-12-01, audit K3: was the newest 200 only): the grid pages by the server's total and
  // asks for the next server page as the person goes (one ahead), as PO Overview.
  const list = useInfiniteQuery({
    queryKey: ['approvals', tab, search, query],
    queryFn: ({ signal, pageParam }) => listApprovals(tab, search, query, signal, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (all.reduce((n, pg) => n + pg.data.length, 0) < last.meta.total ? all.length + 1 : undefined),
    placeholderData: keepPreviousData,
  })
  const first = list.data?.pages[0]
  const rows = useMemo(() => (list.data?.pages ?? []).flatMap((pg) => pg.data).map(toRow), [list.data])
  const total = list.data?.pages.at(-1)?.meta.total ?? rows.length
  const { hasNextPage, isFetching, fetchNextPage } = list
  const needRows = useCallback((n: number) => { if (rows.length < n && hasNextPage && !isFetching) void fetchNextPage() }, [rows.length, hasNextPage, isFetching, fetchNextPage])
  const counts = first?.meta.counts ?? {}
  const canDecide = first?.meta.canDecide ?? false
  // sale order cancel / re-punch: the COPT team too (2026-12-16)
  const canDecideSo = first?.meta.canDecideSo ?? canDecide
  const options = first?.meta.filterOptions
  const filterDefs: FilterDef[] = useMemo(() => [
    { key: APPROVAL_FILTER.CHANNEL, label: 'Channel', type: 'multi', options: options?.channels ?? [] },
    { key: APPROVAL_FILTER.KIND, label: 'Approval type', type: 'multi', options: [...Object.values(APPROVAL_KIND).map((k) => APPROVAL_KIND_LABEL[k]), APPROVAL_REOPENED_LABEL] },
    { key: APPROVAL_FILTER.ISSUE, label: 'Errors fixed', type: 'multi', options: Object.values(ISSUE_LABELS) },
    { key: APPROVAL_FILTER.SUBMITTED_BY, label: 'Submitted by', type: 'multi', options: (options?.submitters ?? []).map((p) => p.email) },
    { key: APPROVAL_FILTER.FROM, label: 'Submitted from', type: 'date' },
    { key: APPROVAL_FILTER.TO, label: 'Submitted to', type: 'date' },
  ], [options])
  // Ticks: approvers on Pending only; rows that are no longer listed lose their tick.
  const canTick = canDecide && tab === APPROVAL_STATUS.PENDING
  const listedIds = useMemo(() => new Set(rows.map((r) => r.id)), [rows])
  const tickedNow = useMemo(() => new Set([...ticked].filter((id) => listedIds.has(id))), [ticked, listedIds])
  const tickedItems = rows.filter((r) => tickedNow.has(r.id)).map((r) => r.item)
  const refresh = () => void qc.invalidateQueries({ queryKey: ['approvals'] })
  // Live (2026-10-15): a new submission or someone else's decision reloads the tabs, counts and the open panel.
  const live = useLiveReview(REVIEW_LIVE.APPROVALS_BASE, useCallback(() => void qc.invalidateQueries({ queryKey: ['approvals'] }), [qc]))

  return (
    <div className="space-y-5">
      <PageTitle title="Approvals" sub={APPROVAL_TEXT.SUB} right={<LiveDot mode={live} />} />
      {switcher}
      <SubTabs value={tab} onChange={(t) => { setTab(t); setNotice(null); setTicked(new Set()) }} tabs={APPROVAL_TABS.map((t) => ({ ...t, count: counts[t.key] ?? 0 }))} />
      <FloatingNote text={notice?.text} tone={notice?.tone === 'ok' ? 'ok' : 'warn'} onClose={() => setNotice(null)} />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-9 w-full max-w-[360px] items-center gap-2 rounded-[var(--radius)] border border-line bg-surface px-3">
          <Search className="size-4 text-ink-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search PO number, channel or person…" className="w-full bg-transparent text-[13px] outline-none" />
        </label>
        <button onClick={() => setFiltersOpen(!filtersOpen)}
          className={`inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] border px-3 text-[13px] font-medium ${filtersOpen || countActive(filters) ? 'border-primary text-primary' : 'border-line text-ink-900 hover:bg-alt'}`}>
          Filters{countActive(filters) > 0 && <span className="rounded-full bg-primary px-1.5 text-[10.5px] font-semibold text-white">{countActive(filters)}</span>}
        </button>
        {!canDecide && !canDecideSo && first && <span className="text-[12px] text-ink-600">{APPROVAL_TEXT.VIEW_ONLY}</span>}
        {canTick && tickedNow.size > 0 && (
          <div className="ml-auto flex items-center gap-2">
            <button onClick={() => setTicked(new Set())} className="text-[12.5px] text-ink-600 hover:text-ink-900">Clear ({tickedNow.size})</button>
            <Button onClick={() => setBulk('reject')} icon={<X className="size-3.5" />}>{APPROVAL_TEXT.BULK_REJECT(tickedNow.size)}</Button>
            <Button variant="primary" onClick={() => setBulk('approve')} icon={<Check className="size-3.5" />}>{APPROVAL_TEXT.BULK_APPROVE(tickedNow.size)}</Button>
          </div>
        )}
      </div>
      <Reveal open={filtersOpen}><FilterPanel defs={filterDefs} value={filters} onApply={setFilters} onClose={() => setFiltersOpen(false)} /></Reveal>
      <FilterChips defs={filterDefs} value={filters} onChange={setFilters} />
      {list.isError ? (
        <div className="rounded-[var(--radius)] bg-crit-soft px-3 py-2 text-[12.5px] text-crit">
          {errorText(list.error)} <button onClick={() => void list.refetch()} className="font-semibold underline">Try again</button>
        </div>
      ) : (
        <div key={tab} className="pf-tab-in">
          <DataGrid pageSizeKey="approvals" cols={COLS[tab]} rows={list.isPending ? [] : rows} rowKey={(r) => r.id} onRowClick={(r) => setSel(r.id)} pageSize={25}
            totalRows={list.isPending ? undefined : total} onNeedRows={needRows}
            rowMenu={(r) => [{ label: 'Open', onClick: () => setSel(r.id) }]}
            rowClass={(r) => (r.item.kind === APPROVAL_KIND.MASTER_UPDATE ? 'bg-warn-soft/40' : r.item.kind === APPROVAL_KIND.REPUNCH ? 'bg-info-soft/40' : r.item.kind === APPROVAL_KIND.CANCEL ? 'bg-crit-soft/30' : '')}
            selected={canTick ? tickedNow : undefined} onSelectedChange={canTick ? setTicked : undefined} />
          {list.isPending && <p className="mt-2 text-[12.5px] text-ink-400">Loading…</p>}
        </div>
      )}
      {bulk && (
        <BulkDialog action={bulk} items={tickedItems} onClose={() => setBulk(null)}
          onDone={(n) => { setNotice(n); setBulk(null); setTicked(new Set()); refresh() }} />
      )}
      {sel && (
        <ApprovalDrawer id={sel} canDecide={canDecide} canDecideSo={canDecideSo} myParts={rows.find((r) => r.id === sel)?.item.myParts} canPutback={rows.find((r) => r.id === sel)?.item.canPutback} onClose={() => setSel(null)}
          onDone={(n) => { setNotice(n); setSel(null); refresh() }} />
      )}
    </div>
  )
}

/**
 * Approve / Reject the ticked rows together (2026-11-02). Approving lists the ones that update the master and needs
 * the box ticked before it goes on (the server refuses them unconfirmed too); rejecting needs one reason for all.
 */
function BulkDialog({ action, items, onClose, onDone }: { action: 'approve' | 'reject'; items: ApprovalItem[]; onClose: () => void; onDone: (n: Notice) => void }) {
  const [remark, setRemark] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const master = items.filter((i) => i.kind === APPROVAL_KIND.MASTER_UPDATE)
  const tooMany = items.length > APPROVAL_BULK.MAX
  const approve = action === 'approve'
  const ready = !busy && !tooMany && items.length > 0 && (approve ? !master.length || confirmed : remark.trim().length > 0)
  // 2026-11-25: bulk Approve first checks Uniware (warn: skip the ones already punched outside, or approve all)
  const outsideGuard = useOutsideGuard()
  const go = () => (approve
    ? outsideGuard.guard(items.map((i) => i.uploadId), 'approve', (use) => doGo(items.filter((i) => use.includes(i.uploadId))))
    : doGo(items))
  const doGo = async (list: ApprovalItem[]) => {
    if (!list.length) return
    setBusy(true)
    setError('')
    try {
      const ids = list.map((i) => i.id)
      const out = approve
        ? await bulkApprove(ids, { remark: remark.trim() || undefined, confirmMasterUpdates: master.length > 0 && confirmed })
        : await bulkReject(ids, remark.trim())
      onDone(bulkSummary(out))
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} title={approve ? APPROVAL_TEXT.BULK_APPROVE_TITLE(items.length) : APPROVAL_TEXT.BULK_REJECT_TITLE(items.length)}
      sub={approve ? APPROVAL_TEXT.BULK_APPROVE_SUB : undefined}
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!ready} onClick={() => void go()} icon={approve ? <Check className="size-3.5" /> : <X className="size-3.5" />}>
          {busy ? 'Working…' : approve ? APPROVAL_TEXT.BULK_APPROVE(items.length) : APPROVAL_TEXT.BULK_REJECT(items.length)}
        </Button>
      </>}>
      {tooMany && <p className="mb-3 text-[12.5px] text-crit">{APPROVAL_TEXT.BULK_TOO_MANY(APPROVAL_BULK.MAX)}</p>}
      <ul className="mb-3 max-h-48 space-y-1 overflow-y-auto text-[12.5px]">
        {items.map((i) => (
          <li key={i.id} className="flex items-center gap-2">
            <span className="font-mono">{i.poNumber ?? i.id}</span>
            <span className="text-ink-600">{i.channel}</span>
            {i.kind === APPROVAL_KIND.MASTER_UPDATE && <Badge tone="warn">{APPROVAL_KIND_LABEL.master_update}</Badge>}
          </li>
        ))}
      </ul>
      {approve && master.length > 0 && (
        <div className="mb-3 rounded-[var(--radius)] bg-warn-soft px-3 py-2 text-[12.5px] text-warn">
          <div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{APPROVAL_TEXT.BULK_MASTER_WARN(master.length)}</span></div>
          <ul className="ml-6 mt-1 list-disc">
            {master.map((i) => <li key={i.id}>PO {i.poNumber} ({i.channel}): {i.masterUpdates} master change(s)</li>)}
          </ul>
          <label className="mt-2 flex cursor-pointer items-center gap-2 font-semibold">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="accent-[var(--color-primary)]" />
            {APPROVAL_TEXT.BULK_MASTER_CONFIRM}
          </label>
        </div>
      )}
      <textarea value={remark} onChange={(e) => setRemark(e.target.value.slice(0, PO_REVIEW_REMARK_MAX))} rows={3}
        placeholder={approve ? APPROVAL_TEXT.APPROVE_REMARK : APPROVAL_TEXT.REJECT_PROMPT} className={`${inputCls} h-auto py-2`} />
      {error && <p className="mt-2 text-[12.5px] text-crit">{error}</p>}
      {outsideGuard.dialog}
    </Modal>
  )
}

function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="mb-5">
      <div className="mb-2 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wide text-ink-600">{title}<span className="h-px flex-1 bg-line" />{right}</div>
      {children}
    </section>
  )
}

function Info({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] text-ink-400">{label}</div>
      <div className={`truncate text-[13px] text-ink-900 ${mono ? 'font-mono' : ''}`}>{value || '—'}</div>
    </div>
  )
}

function OldNew({ from, to, fmt = shown }: { from: unknown; to: unknown; fmt?: (v: unknown) => string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {fmt(from) ? <span className="text-ink-600 line-through decoration-ink-400">{fmt(from)}</span> : <span className="italic text-ink-400">empty</span>}
      <ArrowRight className="size-3 shrink-0 text-ink-400" />
      <span className="font-semibold text-ink-900">{fmt(to)}</span>
    </span>
  )
}

function ApprovalDrawer({ id, canDecide: canDecideOther, canDecideSo, myParts, canPutback, onClose, onDone }: {
  id: string; canDecide: boolean; canDecideSo: boolean; myParts?: SoPart[]; canPutback?: boolean; onClose: () => void; onDone: (n: { tone: 'ok' | 'warn'; text: string }) => void
}) {
  const d = useQuery({ queryKey: ['approvals', 'one', id], queryFn: ({ signal }) => getApproval(id, signal) })
  const [mode, setMode] = useState<'none' | 'reject'>('none')
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const a = d.data
  const pending = a?.status === APPROVAL_STATUS.PENDING
  const soKind = a?.kind === APPROVAL_KIND.REPUNCH || a?.kind === APPROVAL_KIND.CANCEL
  // re-punch v2: a sale order request = only the parts of its stage this person may decide (list row; older lists: the flag)
  const canDecide = soKind ? (myParts ? myParts.length > 0 : canDecideSo) : canDecideOther

  const act = (run: () => Promise<{ tone: 'ok' | 'warn'; text: string }>) => {
    setBusy(true)
    setError(null)
    run()
      .then(onDone)
      .catch((e: unknown) => {
        // The system sent it back to In Review, or someone else decided first: the list is refreshed either way.
        if (e instanceof ApiError && (e.code === APPROVAL_ERROR.RETURNED || e.code === APPROVAL_ERROR.NOT_PENDING)) onDone({ tone: 'warn', text: e.message })
        else setError(errorText(e))
      })
      .finally(() => setBusy(false))
  }
  const po = a?.review.po.poNumber || a?.poNumber || ''
  // 2026-11-25: Approve (makes the sale order) first checks Uniware: already punched outside POST_FG? warn, never block
  const outsideGuard = useOutsideGuard()
  const approve = () => void outsideGuard.guard(a ? [a.uploadId] : [], 'approve', async () => act(async () => {
    const r = await approveSubmission(id, remark.trim() || undefined)
    if (r.waitingFor?.length) return { tone: 'ok', text: SO_STAGE_TEXT.PART_DONE(po, r.waitingFor.map((p) => SO_PART_LABEL[p]).join(' + ')) }
    return { tone: 'ok', text: a?.kind === APPROVAL_KIND.CANCEL ? SO_TEXT.CANCEL_APPROVED(po, r.saleOrderCode ?? '') : APPROVAL_TEXT.APPROVED(po, r.saleOrderCode) }
  }))
  const putback = () => act(async () => {
    await putbackDone(id)
    return { tone: 'ok', text: SO_STAGE_TEXT.PUTBACK_TOAST(po) }
  })
  const reject = () => act(async () => {
    await rejectSubmission(id, remark.trim())
    return { tone: 'ok', text: APPROVAL_TEXT.REJECTED(po) }
  })

  return (
    <Drawer open wide onClose={onClose}
      title={<span className="inline-flex items-center gap-2"><span className="font-mono">{po || '…'}</span>{a && <StatusBadge s={a.status} />}</span>}
      sub={a ? `${a.channel ?? ''} · submitted by ${who(a.submittedBy)} on ${istDateTime(a.submittedAt)}` : 'Loading…'}
      footer={(close) => (
        <div className="flex w-full flex-wrap items-center gap-2">
          {error && <span className="mr-auto flex items-center gap-1 text-[12px] text-crit"><AlertTriangle className="size-3.5" />{error}</span>}
          {pending && canDecide && mode === 'reject' ? (
            <>
              <input autoFocus value={remark} onChange={(e) => setRemark(e.target.value)} maxLength={PO_REVIEW_REMARK_MAX} placeholder={APPROVAL_TEXT.REJECT_PROMPT}
                onKeyDown={(e) => e.key === 'Enter' && remark.trim() && reject()} className={`${inputCls} min-w-[240px] flex-1`} />
              <Button onClick={() => { setMode('none'); setRemark('') }} disabled={busy}>Cancel</Button>
              <button onClick={reject} disabled={busy || !remark.trim()}
                className="inline-flex items-center gap-1.5 rounded-md border border-transparent bg-crit px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
                {busy ? 'Rejecting…' : APPROVAL_TEXT.REJECT}
              </button>
            </>
          ) : pending && canDecide ? (
            <>
              <input value={remark} onChange={(e) => setRemark(e.target.value)} maxLength={PO_REVIEW_REMARK_MAX} placeholder={APPROVAL_TEXT.APPROVE_REMARK} className={`${inputCls} min-w-[200px] flex-1`} />
              <Button icon={<X className="size-3.5" />} onClick={() => setMode('reject')} disabled={busy}>{APPROVAL_TEXT.REJECT}</Button>
              <Button variant="primary" icon={<Check className="size-3.5" />} onClick={approve} disabled={busy || !a}>{busy ? 'Approving…' : APPROVAL_TEXT.APPROVE}</Button>
            </>
          ) : (
            <Button onClick={close}>Close</Button>
          )}
        </div>
      )}>
      {d.isPending ? <p className="text-[12.5px] text-ink-400">Loading the PO…</p>
        : d.isError ? <p className="text-[12.5px] text-crit">{errorText(d.error)}</p>
        : a && <>{soKind && a.soApproval && <SoPartsBox s={a.soApproval} mine={myParts} sw={a.fixes?.repunch?.switchFacility} canPutback={!!canPutback} busy={busy} onPutback={putback} />}<ApprovalBody a={a} /></>}
      {outsideGuard.dialog}
    </Drawer>
  )
}

/** Re-punch v2 step 1: the order's stage at the request and who approves each part (waiting / approved by). */
function SoPartsBox({ s, mine, sw, canPutback, busy, onPutback }: {
  s: SoApproval; mine?: SoPart[]; canPutback: boolean; busy: boolean; onPutback: () => void
  sw?: { from: string; to: string; result?: 'switched' | 'fallback'; why?: string | null }
}) {
  const waiting = s.parts.filter((p) => p.status === 'pending').map((p) => SO_PART_LABEL[p.part])
  return (
    <div className="mb-4 space-y-2 rounded-[var(--radius)] border border-line bg-alt/50 px-3 py-2.5 text-[12.5px]">
      <SoStageLine s={s.stage} />
      <div className="flex flex-wrap items-center gap-2">
        {s.portal && <Badge tone="info">{SO_STAGE_TEXT.FROM_PORTAL}</Badge>}
        <span className="text-ink-600">{SO_STAGE_TEXT.PARTS}:</span>
        {s.parts.map((p) => (
          <Badge key={p.part} tone={p.status === 'approved' ? 'ok' : 'warn'}>
            {SO_PART_LABEL[p.part]} · {p.status === 'approved' ? SO_STAGE_TEXT.APPROVED_BY(p.by ?? '') : SO_STAGE_TEXT.WAITING}
          </Badge>
        ))}
      </div>
      {mine && waiting.length > 0 && (mine.length
        ? <div className="text-primary">{SO_STAGE_TEXT.YOUR_PART(mine.map((p) => SO_PART_LABEL[p]).join(' + '))}</div>
        : <div className="text-ink-600">{SO_STAGE_TEXT.NOT_YOURS(waiting.join(' + '))}</div>)}
      {sw && (
        <div className={sw.result === 'fallback' ? 'text-warn' : 'text-info'}>
          {sw.result === 'switched' ? SO_STAGE_TEXT.SWITCHED(sw.from, sw.to) : sw.result === 'fallback' ? SO_STAGE_TEXT.SWITCH_FALLBACK(sw.why ?? '') : SO_STAGE_TEXT.SWITCH_PLANNED(sw.from, sw.to)}
        </div>
      )}
      {s.putback && (
        <div className={`rounded-md px-3 py-2 ${s.putback.doneAt ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-ink-900'}`}>
          <div className="font-semibold">{SO_STAGE_TEXT.PUTBACK_TITLE}</div>
          {s.putback.doneAt ? <div>{SO_STAGE_TEXT.PUTBACK_DONE(s.putback.doneBy ?? '', istDateTime(s.putback.doneAt))}</div> : (
            <>
              <div>{SO_STAGE_TEXT.PUTBACK_SUB(s.putback.facility ?? '')}</div>
              {s.putback.packages.length > 0 && <div className="text-ink-600">{SO_STAGE_TEXT.PUTBACK_PACKAGES(s.putback.packages.join(', '))}</div>}
              <div className="mt-1.5">{canPutback
                ? <Button variant="primary" icon={<Check className="size-3.5" />} onClick={onPutback} disabled={busy}>{SO_STAGE_TEXT.PUTBACK_BUTTON}</Button>
                : <span className="text-ink-600">{SO_STAGE_TEXT.PUTBACK_WAITING}</span>}</div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function StatusBadge({ s }: { s: string }) {
  const tone = s === APPROVAL_STATUS.APPROVED ? 'ok' : s === APPROVAL_STATUS.REJECTED ? 'crit' : 'warn'
  return <Badge tone={tone}>{s.charAt(0).toUpperCase() + s.slice(1)}</Badge>
}

function ApprovalBody({ a }: { a: ApprovalDetail }) {
  const r = a.review
  const fixes = a.fixes
  // The lines as they will be saved: the PO's lines with the reviewer's changes on top.
  const lineFix = new Map((fixes?.lines ?? []).map((l) => [l.lineNo, new Map(l.changes.map((c) => [c.field, c]))]))
  const final = (lineNo: Num, field: string, value: unknown) => {
    const c = lineFix.get(String(lineNo))?.get(field)
    return c ? { value: c.to, changed: true } : { value, changed: false }
  }
  const cell = (lineNo: Num, field: string, value: unknown, fmt: (v: unknown) => string = shown, mono = false) => {
    const f = final(lineNo, field, value)
    return <span className={`${f.changed ? 'rounded bg-primary-soft px-1 font-semibold text-primary' : ''} ${mono ? 'font-mono' : ''}`} title={f.changed ? `Changed by the reviewer (was ${fmt(value) || 'empty'})` : undefined}>{fmt(f.value) || '—'}</span>
  }

  return (
    <div className="text-[13px]">
      {/* who + decision */}
      <div className="mb-5 grid gap-3 rounded-[var(--radius-card)] border border-line p-3 sm:grid-cols-2">
        <div>
          <div className="text-[11px] uppercase tracking-wide text-ink-400">Submitted</div>
          <div className="font-medium text-ink-900">{who(a.submittedBy)}</div>
          <div className="text-[12px] text-ink-600">{istDateTime(a.submittedAt)}</div>
          {a.submitRemark && <div className="mt-1 flex items-start gap-1.5 text-[12.5px] text-ink-600"><MessageSquareText className="mt-0.5 size-3.5 shrink-0" />{a.submitRemark}</div>}
        </div>
        <div>
          <div className="text-[11px] uppercase tracking-wide text-ink-400">Decision</div>
          {a.decidedAt ? (
            <>
              <div className="font-medium text-ink-900">{a.status === APPROVAL_STATUS.APPROVED ? 'Approved' : 'Rejected'} by {who(a.decidedBy)}</div>
              <div className="text-[12px] text-ink-600">{istDateTime(a.decidedAt)}{a.saleOrderCode && <> · sale order <span className="font-mono">{a.saleOrderCode}</span></>}</div>
              {a.decisionRemark && <div className="mt-1 flex items-start gap-1.5 text-[12.5px] text-ink-600"><MessageSquareText className="mt-0.5 size-3.5 shrink-0" />{a.decisionRemark}</div>}
            </>
          ) : <div className="text-ink-600">Waiting for an approver</div>}
        </div>
      </div>

      <Section title="PO" right={r.files.poFile && (
        <span className="flex gap-3 normal-case tracking-normal">
          <a href={r.files.poFile} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"><ExternalLink className="size-3.5" />Open PO file</a>
          {r.files.poFileDownload && <a href={r.files.poFileDownload} className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"><Download className="size-3.5" />Download</a>}
        </span>
      )}>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          <Info label="PO number" value={r.po.poNumber} mono />
          <Info label="Channel" value={r.upload.channel} />
          <Info label="PO date" value={r.po.poDate ? fmtDate(r.po.poDate) : ''} />
          <Info label="Expiry date" value={r.po.expiryDate ? fmtDate(r.po.expiryDate) : ''} />
          <Info label="Delivery location" value={fixes?.location?.to ?? r.location?.locationCode ?? r.po.deliveryFacility} mono />
          <Info label="Facility" value={fixes?.facility?.to ?? r.location?.facilityCode} mono />
          <Info label="PO value" value={money(r.po.poValue)} />
          <Info label="Lines" value={String(r.lines.length)} />
        </div>
        <div className="mt-2 text-[11.5px] text-ink-400">From {r.upload.emailFrom ?? r.upload.source} · {r.upload.fileName}</div>
      </Section>

      {fixes?.cancel && (
        <Section title={APPROVAL_KIND_LABEL.cancel}>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
            <Info label="Sale order code" value={fixes.cancel.fromCode} mono />
            <Info label="Cancel status" value={fixes.cancel.status} />
            <Info label="In Uniware" value={fixes.cancel.uniwareStatus ?? 'Not seen'} />
          </div>
          {fixes.cancel.note && <div className="mt-2 flex items-start gap-1.5 text-[12.5px] text-ink-600"><MessageSquareText className="mt-0.5 size-3.5 shrink-0" />{fixes.cancel.note}</div>}
          <p className="mt-2 text-[12px] text-ink-600">{SO_TEXT.CANCEL_HINT}</p>
        </Section>
      )}
      {fixes?.repunch && (
        <Section title={APPROVAL_KIND_LABEL.repunch}>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
            <Info label="Sale order code" value={<OldNew from={fixes.repunch.fromCode} to={fixes.repunch.toCode} />} mono />
            {fixes.repunch.channelChange && <Info label="Uniware channel" value={<OldNew from={fixes.repunch.channelChange.from} to={fixes.repunch.channelChange.to} />} mono />}
            <Info label="Reason" value={fixes.repunch.reasonLabel} />
            <Info label="Lines removed" value={String(fixes.repunch.removedLines.length)} />
            <Info label="Verification" value={fixes.repunch.codeOnly ? 'Kept (code only)' : 'Again after approval'} />
          </div>
          {fixes.repunch.note && <div className="mt-2 flex items-start gap-1.5 text-[12.5px] text-ink-600"><MessageSquareText className="mt-0.5 size-3.5 shrink-0" />{fixes.repunch.note}</div>}
          {!!fixes.repunch.bulkChange?.length && (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[12.5px] text-ink-900">
              {fixes.repunch.bulkChange.map((l) => <li key={l.lineNo}>Line {l.lineNo} <span className="font-mono">{l.pepCode}</span>: {l.from} → {l.to === null ? <span className="text-crit">removed</span> : l.to}</li>)}
            </ul>
          )}
          {fixes.repunch.removedLines.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[12.5px] text-crit">
              {fixes.repunch.removedLines.map((l) => <li key={l.lineNo}>Line {l.lineNo} removed: <span className="font-mono">{l.channelSku}</span> {l.description}</li>)}
            </ul>
          )}
        </Section>
      )}

      <Section title={fixes?.repunch ? 'What changes in the sale order' : 'What the reviewer changed'}>
        {!fixes || (!fixes.location && !fixes.facility && !fixes.lines.length) ? <p className="text-[12.5px] text-ink-400">{fixes?.repunch ? `No line, location or warehouse changed (${fixes.repunch.channelChange ? 'new code and Uniware channel' : 'new code only'}).` : 'No field changed (issues accepted only).'}</p> : (
          <div className="overflow-hidden rounded-[var(--radius)] border border-line">
            <table className="w-full text-[12.5px]">
              <thead className="bg-alt"><tr>{['Where', 'Field', 'Change'].map((h) => <th key={h} className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-600">{h}</th>)}</tr></thead>
              <tbody>
                {fixes.location && (
                  <tr className="border-t border-line"><td className="px-3 py-2 text-ink-600">PO header</td><td className="px-3 py-2">Delivery location</td><td className="px-3 py-2 font-mono"><OldNew from={fixes.location.from} to={fixes.location.to} /></td></tr>
                )}
                {fixes.facility && (
                  <tr className="border-t border-line"><td className="px-3 py-2 text-ink-600">PO header</td><td className="px-3 py-2">Ships from (warehouse)</td><td className="px-3 py-2 font-mono"><OldNew from={fixes.facility.from} to={fixes.facility.to} /></td></tr>
                )}
                {fixes.lines.flatMap((l) => l.changes.map((c, i) => (
                  <tr key={`${l.lineNo}-${c.field}`} className="border-t border-line">
                    {i === 0 && <td rowSpan={l.changes.length} className="px-3 py-2 align-top text-ink-600">Line {l.lineNo}<div className="max-w-[220px] truncate font-mono text-[11px] text-ink-400" title={l.description ?? undefined}>{l.channelSku}</div></td>}
                    <td className="px-3 py-2">{FIX_FIELD_LABEL[c.field] ?? c.field}</td>
                    <td className="px-3 py-2"><OldNew from={c.from} to={c.to} fmt={c.field === 'mrp' || c.field === 'rate' ? (v) => (shown(v) ? money(v) : '') : shown} /></td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {!!fixes?.choices?.length && (
        <Section title={APPROVAL_PRICE_TEXT.TITLE(fixes.choices.length)}>
          <div className="overflow-hidden rounded-[var(--radius)] border border-line">
            <table className="w-full text-[12.5px]">
              <thead className="bg-alt"><tr>{APPROVAL_PRICE_TEXT.COLS.map((h) => <th key={h} className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-600">{h}</th>)}</tr></thead>
              <tbody>
                {fixes.choices.map((c) => (
                  <tr key={`${c.lineNo}-${c.field}`} className="border-t border-line">
                    <td className="px-3 py-2 text-ink-600">Line {c.lineNo}<div className="max-w-[220px] truncate font-mono text-[11px] text-ink-400" title={c.description ?? undefined}>{c.channelSku}</div></td>
                    <td className="px-3 py-2">{PRICE_CHECK_TEXT.FIELD[c.field] ?? c.field}</td>
                    <td className="tnum px-3 py-2">{money(c.ours)}</td>
                    <td className="tnum px-3 py-2">{money(c.channel)}</td>
                    <td className="px-3 py-2"><Badge tone={c.from === PRICE_CHOICE.CHANNEL ? 'info' : 'neutral'}>{APPROVAL_PRICE_TEXT.USES[c.from] ?? c.from}</Badge></td>
                    <td className="px-3 py-2">{c.updateMaster ? <span className="font-medium text-warn">{APPROVAL_PRICE_TEXT.WILL_UPDATE(PRICE_CHECK_TEXT.FIELD[c.field] ?? c.field, money(c.ours), money(c.channel))}</span> : <span className="text-ink-400">–</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      <Section title={`Issues resolved (${fixes?.issues.length ?? 0})`}>
        <ul className="space-y-1.5">
          {(fixes?.issues ?? []).map((i) => (
            <li key={i.issueId || `new-${i.type}`} className="flex items-start gap-2 rounded-md border border-line px-3 py-2 text-[12.5px]">
              <Check className="mt-0.5 size-3.5 shrink-0 text-ok" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-ink-900">{ISSUE_LABELS[i.type] ?? i.type}</span>
                  {i.lineNo && <span className="text-ink-600">Line {i.lineNo}</span>}
                  <Badge tone={i.how === 'accepted' ? 'warn' : 'ok'}>{i.how === 'accepted' ? 'Accepted as is' : 'Fixed'}</Badge>
                </div>
                {i.message && <div className="mt-0.5 text-ink-600">{i.message}</div>}
                {i.remark && <div className="mt-0.5 italic text-ink-600">“{i.remark}”</div>}
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Lines as they will be saved">
        <div className="overflow-x-auto rounded-[var(--radius)] border border-line">
          <table className="w-full text-[12.5px]">
            <thead className="bg-alt"><tr>{['#', 'Channel SKU', 'Internal SKU', 'Qty', 'MRP', 'Rate'].map((h) => <th key={h} className="whitespace-nowrap px-2.5 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-600">{h}</th>)}</tr></thead>
            <tbody>
              {r.lines.map((l) => (
                <tr key={String(l.lineNo)} className="border-t border-line align-top">
                  <td className="px-2.5 py-2 text-ink-400">{shown(l.lineNo)}</td>
                  <td className="px-2.5 py-2"><div className="font-mono">{l.channelSkuCode || '—'}</div><div className="max-w-[220px] truncate text-[11px] text-ink-600" title={l.description}>{l.description}</div></td>
                  <td className="px-2.5 py-2">{cell(l.lineNo, 'pepCode', l.pepCode, shown, true)}</td>
                  <td className="px-2.5 py-2">{cell(l.lineNo, 'qty', l.qty)}</td>
                  <td className="px-2.5 py-2">{cell(l.lineNo, 'mrp', l.poMrp, (v) => (shown(v) ? money(v) : ''))}</td>
                  <td className="px-2.5 py-2">{cell(l.lineNo, 'rate', l.poUnitPrice, (v) => (shown(v) ? money(v) : ''))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-1.5 text-[11.5px] text-ink-400"><span className="rounded bg-primary-soft px-1 font-semibold text-primary">Highlighted</span> = changed by the reviewer (hover for the old value).</div>
      </Section>
    </div>
  )
}
