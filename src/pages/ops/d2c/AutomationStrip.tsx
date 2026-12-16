import { useState, type KeyboardEvent, type ReactNode } from 'react'
import type { D2cGate } from '../../../api/d2cTransfers'
import { AlertTriangle, Bot, ChevronDown, ChevronRight, FileText, Mail, PackagePlus } from 'lucide-react'
import { Button } from '../../../components/ui'
import { fmtDateTime } from './format'
import { OpenSaleMail } from './OpenSaleMail'
import { UniwareLogin } from './UniwareLogin'
import { AutoReport } from './AutoReport'
import {
  REPORT_DAYS, useAutoInwardSummary, useAutoReport, useInvoicePdfSummary, useOpenSaleRecord, useOpenSaleSummary, useSession, useVendorItemsSummary, type JobSummary,
  type JobTone,
} from './jobSummary'

/*
 * The automatic jobs on the D2C page itself (user, 2026-12-10: "metrics on the open page, not inside a menu"): three
 * cards under the header with their numbers in view: the last Open Sale mail's drafts, same-city inward POs made by
 * the tool / by hand / missed and invoice PDFs on / missing (last 30 days). A card opens its details; dry run is
 * said once in the strip's header. The strip folds away (remembered in this browser). Under the cards, one line for
 * the supplier lists (2026-12-15): products the tool added to suppliers' lists in Uniware today.
 */

type Dialog = null | 'mail' | 'login' | 'report-pdfs' | 'report-auto'
type Tone = 'ok' | 'warn' | 'crit' | 'muted'

const FOLD_KEY = 'd2c.automation.folded'
const DOT: Record<JobTone, string> = { ok: 'bg-ok', warn: 'bg-warn', crit: 'bg-crit', idle: 'bg-slate-400' }
const NUM: Record<Tone, string> = { ok: 'text-ink-900', warn: 'text-warn', crit: 'text-crit', muted: 'text-ink-400' }

const readFold = () => { try { return localStorage.getItem(FOLD_KEY) === '1' } catch { return false } }
const saveFold = (v: boolean) => { try { localStorage.setItem(FOLD_KEY, v ? '1' : '0') } catch { /* private window: not remembered */ } }

function Metric({ label, value, tone = 'ok' }: { label: string; value: number | string | null; tone?: Tone }) {
  return (
    <div className="min-w-0">
      <div className={`text-[22px] font-semibold leading-none tabular-nums ${value === null ? NUM.muted : NUM[tone]}`}>{value ?? '—'}</div>
      <div className="mt-1 truncate text-[11px] text-ink-500">{label}</div>
    </div>
  )
}

function Card({ icon, title, s, metrics, foot, onOpen }: { icon: ReactNode; title: string; s: JobSummary; metrics: ReactNode; foot: ReactNode; onOpen: () => void }) {
  const key = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen() } }
  return (
    <div role="button" tabIndex={0} onClick={onOpen} onKeyDown={key}
      className="group flex min-w-0 cursor-pointer flex-col gap-3 rounded-[var(--radius)] border border-line bg-surface p-3.5 transition-colors hover:border-primary/40 focus-visible:border-primary focus-visible:outline-none">
      <div className="flex items-center gap-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-alt text-ink-600">{icon}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink-900">{title}</span>
        <span className={`size-2 shrink-0 rounded-full ${DOT[s.tone]}`} title={s.tone === 'crit' ? 'needs action' : s.tone === 'warn' ? 'needs a look' : s.tone === 'ok' ? 'fine' : 'nothing yet'} />
        <ChevronRight className="size-4 shrink-0 text-ink-400 transition-transform group-hover:translate-x-0.5" />
      </div>
      <div className="grid grid-cols-3 gap-2">{metrics}</div>
      <div className="flex min-w-0 items-center gap-2 border-t border-line pt-2 text-[11.5px] text-ink-500">{foot}</div>
    </div>
  )
}

export function AutomationStrip({ editor, gate, onOpen }: { editor: boolean; gate: D2cGate | undefined; onOpen: (uid: string) => void }) {
  const [folded, setFolded] = useState(readFold)
  const [dialog, setDialog] = useState<Dialog>(null)
  const mail = useOpenSaleSummary()
  const pdf = useInvoicePdfSummary()
  const auto = useAutoInwardSummary()
  const vendor = useVendorItemsSummary()
  const last = useOpenSaleRecord().data?.mails[0]
  const r = useAutoReport().data
  const s = useSession().data
  const jobs = [mail, auto, pdf, vendor]
  const dry = jobs.filter((j) => j.dry)
  const reason = dry.find((j) => j.dryReason)?.dryReason

  const fold = () => { setFolded((v) => { saveFold(!v); return !v }) }
  const close = () => setDialog(null)
  const n = (v: number | undefined) => (r ? v ?? 0 : null)
  const missed = n(r?.autoCounts.missed)
  const missing = n(r?.pdfCounts.missing)

  return (
    <section aria-label="Automation" className="space-y-2">
      {s?.needsConnect && s.waitingPdfs > 0 && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-crit/30 bg-crit-soft px-3 py-2 text-[12.5px] text-crit">
          <AlertTriangle className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="font-semibold">{s.connected && s.stale ? `Uniware login expired ${fmtDateTime(s.staleSince)}` : 'Uniware is not connected'}</span>
            : {s.waitingPdfs} invoice PDFs are waiting.{!editor && ' Ask a D2C editor to press Connect Uniware.'}
          </span>
          {editor && <Button variant="primary" onClick={() => setDialog('login')}>Connect Uniware</Button>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" onClick={fold} aria-expanded={!folded}
          className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-ink-600 hover:text-ink-900">
          <Bot className="size-3.5" />Automation
          <ChevronDown className={`size-3.5 transition-transform ${folded ? '-rotate-90' : ''}`} />
        </button>
        {folded && (
          <span className="flex items-center gap-1" aria-hidden>{jobs.map((j, i) => <span key={['mail', 'auto', 'pdf', 'vendor'][i]} className={`size-1.5 rounded-full ${DOT[j.tone]}`} />)}</span>
        )}
        {!folded && <span className="text-[11.5px] text-ink-400">numbers of the last {REPORT_DAYS} days · click a card for the list</span>}
        {dry.length > 0 && (
          <span className="ml-auto inline-flex min-w-0 items-center gap-1.5 text-[11.5px] text-ink-500" title={reason ?? undefined}>
            <span className="rounded border border-info/30 px-1 text-[10px] font-semibold uppercase leading-4 tracking-wide text-info">dry run</span>
            <span className="truncate">{dry.length === jobs.length ? 'nothing is saved or sent to Uniware on this server' : `${dry.length} of ${jobs.length} jobs only show what they would do`}</span>
          </span>
        )}
      </div>

      {!folded && (
        <div className="grid gap-3 md:grid-cols-3">
          <Card icon={<Mail className="size-3.5" />} title="Open Sale mail → drafts" s={mail} onOpen={() => setDialog('mail')}
            metrics={<>
              <Metric label="drafts (last mail)" value={last?.counts ? last.counts.transfers : last ? 0 : null} />
              <Metric label="units" value={last?.counts ? last.counts.units : null} />
              <Metric label="lines skipped" value={last?.counts ? last.counts.linesSkipped : null} tone={last?.counts?.linesSkipped ? 'warn' : 'ok'} />
            </>}
            foot={<span className="truncate">{mail.text}{mail.at ? ` · checked ${fmtDateTime(mail.at)}` : ''}</span>} />

          <Card icon={<PackagePlus className="size-3.5" />} title="Auto inward PO (same city)" s={auto} onOpen={() => setDialog('report-auto')}
            metrics={<>
              <Metric label="made by the tool" value={n(r?.autoCounts.auto)} />
              <Metric label="made by hand" value={n(r?.autoCounts.hand)} />
              <Metric label="missed" value={missed} tone={missed ? 'crit' : 'ok'} />
            </>}
            foot={<span className="truncate">{auto.text}{r?.autoCounts.waiting ? ` · ${r.autoCounts.waiting} waiting for picklist` : ''}{r?.autoCounts.blocked ? ` · ${r.autoCounts.blocked} blocked by setup` : ''}</span>} />

          <Card icon={<FileText className="size-3.5" />} title="Invoice PDFs on inward POs" s={pdf} onOpen={() => setDialog('report-pdfs')}
            metrics={<>
              <Metric label="with PDF" value={n(r?.pdfCounts.attached)} />
              <Metric label="missing" value={missing} tone={missing ? 'warn' : 'ok'} />
              <Metric label="inward POs" value={r ? (r.pdfCounts.attached ?? 0) + (r.pdfCounts.missing ?? 0) : null} />
            </>}
            foot={<>
              <span className="min-w-0 flex-1 truncate">{pdf.text}</span>
              <button type="button" onClick={(e) => { e.stopPropagation(); setDialog('login') }}
                className="shrink-0 rounded px-1 font-medium text-primary hover:underline">Uniware login</button>
            </>} />
        </div>
      )}

      {!folded && (
        <div className="flex min-w-0 items-center gap-2 text-[11.5px] text-ink-500" title={vendor.dry ? vendor.dryReason ?? undefined : undefined}>
          <span className={`size-2 shrink-0 rounded-full ${DOT[vendor.tone]}`} />
          <span className="truncate">{vendor.text}{vendor.dry ? ' (dry run)' : ''}{vendor.at ? ` · ${fmtDateTime(vendor.at)}` : ''}</span>
        </div>
      )}

      <OpenSaleMail editor={editor} onOpen={onOpen} open={dialog === 'mail'} onClose={close} />
      <UniwareLogin editor={editor} open={dialog === 'login'} onClose={close} />
      <AutoReport editor={editor} gate={gate} onOpen={onOpen} open={dialog === 'report-pdfs' || dialog === 'report-auto'} onClose={close} start={dialog === 'report-auto' ? 'auto' : 'pdfs'} />
    </section>
  )
}
