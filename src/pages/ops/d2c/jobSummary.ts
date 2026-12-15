import { useQuery } from '@tanstack/react-query'
import { D2cOpenSaleEntry, getAutoReport, getD2cAlerts, getInvoiceDocs, getOpenSaleMail, getSyncStatus, getUniwareSession } from '../../../api/d2cTransfers'
import { D2C_ALERTS_FIX_POLL_MS, D2C_SYNC_POLL_MS } from '../../../constants/d2cTransfers'
import { D2C_KEY } from '../../../lib/liveTransfers'

/** One automatic job's state for the Automation menu (AutomationMenu.tsx): a coloured dot, one line, dry run or not. */
export type JobTone = 'ok' | 'warn' | 'crit' | 'idle'
export type JobSummary = { tone: JobTone; text: string; dry: boolean; dryReason: string | null; at: string | null }

const RANK: Record<JobTone, number> = { crit: 3, warn: 2, ok: 1, idle: 0 }
/** The worst tone of the jobs (the menu button's dot). */
export const worstTone = (tones: JobTone[]): JobTone => tones.reduce<JobTone>((w, t) => (RANK[t] > RANK[w] ? t : w), 'idle')

export const OPEN_SALE_KEY = [D2C_KEY, 'open-sale-mail'] as const
export const SESSION_KEY = [D2C_KEY, 'uniware-session'] as const
export const DOCS_KEY = [D2C_KEY, 'invoice-docs'] as const
/** Same key as the header's SyncStatus: one call serves both. */
export const SYNC_KEY = [D2C_KEY, 'sync-status'] as const

export const OPEN_SALE_STATUS_TEXT: Record<D2cOpenSaleEntry['status'], string> = {
  applied: 'drafts made',
  dry_run: 'dry run',
  refused: 'not used',
  duplicate_file: 'same file again',
  older: 'older mail',
  older_report: 'older report',
  failed: 'failed (tried again)',
}



export const useOpenSaleRecord = () => useQuery({ queryKey: OPEN_SALE_KEY, queryFn: ({ signal }) => getOpenSaleMail(signal), refetchInterval: D2C_SYNC_POLL_MS })

/** One line for the Automation menu. */
export function useOpenSaleSummary(): JobSummary {
  const r = useOpenSaleRecord().data
  const last = r?.mails[0]
  const tone: JobTone = !r ? 'idle' : r.lastError || last?.status === 'failed' || last?.status === 'refused' ? 'crit'
    : last?.status === 'older_report' ? 'warn' : last ? 'ok' : 'idle'
  const text = !r ? 'Loading…' : !last ? 'No Open Sale mail yet'
    : `${OPEN_SALE_STATUS_TEXT[last.status]}${last.counts ? ` · ${last.counts.transfers} draft(s)` : ''}${last.upTo ? ` · up to ${last.upTo}` : ''}`
  return { tone, text, dry: r?.mode.mode === 'dry_run', dryReason: r?.mode.reason ?? null, at: r?.lastCheckAt ?? null }
}

export const useSession = () => useQuery({ queryKey: SESSION_KEY, queryFn: ({ signal }) => getUniwareSession(signal), refetchInterval: D2C_SYNC_POLL_MS })
export const ALERTS_KEY = [D2C_KEY, 'alerts'] as const
/** Two live inward POs for one package + the setup check (D2cAlerts.tsx); `fast` while a Fix now is waiting for its result. */
export const useAlerts = (fast = false) =>
  useQuery({ queryKey: ALERTS_KEY, queryFn: ({ signal }) => getD2cAlerts(signal), refetchInterval: fast ? D2C_ALERTS_FIX_POLL_MS : D2C_SYNC_POLL_MS })

/** One line for the Automation strip: products added to suppliers' lists in Uniware today (2026-12-15, GET /alerts vendorItems). */
export function useVendorItemsSummary(): JobSummary {
  const v = useAlerts().data?.vendorItems
  const run = v?.lastRun
  const trouble = v?.pairs.filter((p) => p.state === 'stuck' || p.state === 'catalog_unreadable' || p.state === 'error' || p.state === 'disabled_rows').length ?? 0
  const tone: JobTone = !v ? 'idle' : run?.error ? 'crit' : trouble || v.daily.calls >= v.daily.cap ? 'warn' : run ? 'ok' : 'idle'
  const last = !run ? ' · no run yet'
    : run.mode === 'live' ? ` · last run ${run.mapped} added, ${run.created} inward POs made${run.error ? `, stopped: ${run.error}` : ''}`
      : ` · last run would add ${run.wouldMap}${run.error ? `, stopped: ${run.error}` : ''}`
  return {
    tone, text: !v ? 'Supplier lists: nothing yet' : `Supplier lists: today ${v.daily.calls}/${v.daily.cap} added${last}`,
    dry: !!v && !v.live, dryReason: v?.reason ?? null, at: run?.at ?? null,
  }
}
export const useDocs = () =>useQuery({ queryKey: DOCS_KEY, queryFn: ({ signal }) => getInvoiceDocs(signal), refetchInterval: D2C_SYNC_POLL_MS })

/** One line for the Automation menu. */
export function useInvoicePdfSummary(): JobSummary {
  const s = useSession().data
  const d = useDocs().data
  const gaveUp = d?.failing.filter((f) => f.gaveUp).length ?? 0
  const expired = !!s?.connected && s.stale
  const waiting = s?.needsConnect ? s.waitingPdfs : 0
  const tone: JobTone = !s ? 'idle' : expired || gaveUp || waiting ? 'crit' : !s.connected || d?.failing.length ? 'warn' : 'ok'
  const login = !s ? 'Loading…' : !s.connected ? 'Uniware not connected' : expired ? 'Uniware login expired: connect again' : 'Uniware connected'
  const last = d?.lastRun ? ` · last run ${d.lastRun.attached} put on${d.lastRun.errors ? `, ${d.lastRun.errors} failed` : ''}` : ''
  return {
    tone, text: `${login}${waiting ? ` · ${waiting} PDFs waiting` : ''}${last}${gaveUp ? ` · ${gaveUp} gave up` : ''}`,
    dry: d?.mode === 'dry_run', dryReason: d?.reason ?? null, at: d?.lastRun?.at ?? null,
  }
}

/** One line for the Automation menu: the last sync's automatic inward PO (same query key as the header = no extra call). */
export function useAutoInwardSummary(): JobSummary {
  const sync = useQuery({ queryKey: SYNC_KEY, queryFn: ({ signal }) => getSyncStatus(signal), refetchInterval: D2C_SYNC_POLL_MS })
  const a = sync.data?.counts?.autoInward
  const not = a ? a.failed + a.unknown : 0
  const tone: JobTone = !a ? 'idle' : not ? 'crit' : a.blocked ? 'warn' : 'ok'
  const text = !a ? 'No sync yet: press Sync now'
    : a.mode === 'live' ? `Made ${a.created} at the last sync${not ? ` · ${not} not made` : ''}${a.blocked ? ` · ${a.blocked} held` : ''}`
      : `Would make ${a.wouldCreate} at the last sync${a.blocked ? ` · ${a.blocked} held` : ''}`
  return { tone, text, dry: a?.mode === 'dry_run', dryReason: a?.reason ?? null, at: sync.data?.lastEndedAt ?? null }
}


/** The automation report of the last 30 days (same key as the report dialog's default = one call serves both). */
export const REPORT_DAYS = 30
export const useAutoReport = (days = REPORT_DAYS, enabled = true) =>
  useQuery({ queryKey: [D2C_KEY, 'auto-report', days], queryFn: ({ signal }) => getAutoReport(days, signal), enabled, refetchInterval: D2C_SYNC_POLL_MS })
