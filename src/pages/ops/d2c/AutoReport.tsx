import { useMemo, useState } from 'react'
import { Badge, Modal, SubTabs } from '../../../components/ui'
import { D2cAutoRow, D2cPdfRow } from '../../../api/d2cTransfers'
import { fmtDateTime } from './format'
import { useAutoReport } from './jobSummary'


/*
 * What the automatic jobs did (user, 2026-12-10; BE auto-report.ts): a pill with the last sync's automatic inward PO
 * result ("Auto inward PO · made 2" / "would make 3 · dry run"), and a dialog with two lists of the last N days:
 *   Invoice PDFs      every inward PO made: PDF on it (when) or missing and why.
 *   Auto inward PO    every same-city package: made by the tool, made by hand, missed (and why) or waiting.
 */

export type Tab = 'pdfs' | 'auto'
type Show = 'all' | 'problems'

const PDF_TONE: Record<D2cPdfRow['status'], 'ok' | 'warn'> = { attached: 'ok', missing: 'warn' }
const PDF_TEXT: Record<D2cPdfRow['status'], string> = { attached: 'PDF on', missing: 'missing' }
const AUTO_TONE: Record<D2cAutoRow['status'], 'ok' | 'info' | 'crit' | 'neutral'> = { auto: 'ok', hand: 'info', missed: 'crit', waiting: 'neutral' }
const AUTO_TEXT: Record<D2cAutoRow['status'], string> = { auto: 'made by tool', hand: 'made by hand', missed: 'missed', waiting: 'waiting' }
const DAYS = [7, 30, 90]


/** The report dialog (Invoice PDFs / Auto inward PO tabs); opened from the Automation menu. */
export function AutoReport({ onOpen, open, onClose, start }: { onOpen: (uid: string) => void; open: boolean; onClose: () => void; start: Tab }) {
  const [tab, setTab] = useState<Tab>(start)
  const [show, setShow] = useState<Show>('problems')
  const [days, setDays] = useState(30)
  const [was, setWas] = useState(open)
  if (open !== was) { setWas(open); if (open) setTab(start) }
  const report = useAutoReport(days, open)
  const r = report.data
  const setOpen = (v: boolean) => { if (!v) onClose() }

  const pdfs = useMemo(() => (r?.pdfs ?? []).filter((x) => show === 'all' || x.status === 'missing'), [r, show])
  const auto = useMemo(() => (r?.auto ?? []).filter((x) => show === 'all' || x.status === 'missed'), [r, show])

  const go = (uid: string) => { setOpen(false); onOpen(uid) }
  const th = 'sticky top-0 bg-alt px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-600'
  const td = 'border-t border-line px-2 py-1.5 align-top'

  return (
    <>
      <Modal open={open} onClose={() => setOpen(false)} wide title="What the automatic jobs did"
        sub="Invoice PDFs on inward POs, and same-city inward POs made at picklist. Click a transfer to open it.">
        <div className="space-y-3 text-[12.5px]">
          <div className="flex flex-wrap items-center gap-3">
            <SubTabs value={tab} onChange={setTab} tabs={[
              { key: 'pdfs', label: 'Invoice PDFs', count: r?.pdfCounts.missing ?? 0, danger: !!r?.pdfCounts.missing },
              { key: 'auto', label: 'Auto inward PO', count: r?.autoCounts.missed ?? 0, danger: !!r?.autoCounts.missed },
            ]} />
            <span className="flex-1" />
            <label className="inline-flex items-center gap-1 text-ink-600">
              <input type="checkbox" checked={show === 'problems'} onChange={(e) => setShow(e.target.checked ? 'problems' : 'all')} className="size-3.5 accent-[var(--color-primary)]" />
              only {tab === 'pdfs' ? 'missing' : 'missed'}
            </label>
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-md border border-line bg-surface px-2 py-1">
              {DAYS.map((d) => <option key={d} value={d}>last {d} days</option>)}
            </select>
          </div>
          {report.isLoading && <div className="text-ink-500">Loading…</div>}
          {report.error && <div className="text-crit">Could not load the report.</div>}
          {r && tab === 'pdfs' && (
            <>
              <div className="text-ink-600">
                {r.pdfCounts.attached ?? 0} with PDF · {r.pdfCounts.missing ?? 0} missing
                {!r.pdfMode.live && <> · <Badge tone="info">DRY RUN</Badge> {r.pdfMode.reason}</>}
              </div>
              <div className="max-h-[55vh] overflow-auto rounded-[var(--radius)] border border-line">
                <table className="w-full text-[12px]">
                  <thead><tr><th className={th}>Transfer</th><th className={th}>Invoice</th><th className={th}>Inward PO</th><th className={th}>Receiving</th><th className={th}>PDF</th><th className={th}>When / why</th></tr></thead>
                  <tbody>
                    {!pdfs.length && <tr><td colSpan={6} className="px-2 py-6 text-center text-ink-400">{show === 'problems' ? 'Nothing missing.' : 'No inward PO in this period.'}</td></tr>}
                    {pdfs.map((x) => (
                      <tr key={x.invoiceId}>
                        <td className={td}><button type="button" onClick={() => go(x.uid)} className="font-mono text-primary hover:underline">{x.transferCode}</button></td>
                        <td className={`${td} font-mono`}>{x.invoiceNo ?? '—'}</td>
                        <td className={td}><span className="font-mono">{x.inwardPoCode}</span>{x.autoMade && <> <Badge tone="neutral">Auto</Badge></>}</td>
                        <td className={`${td} font-mono`}>{x.receiving ?? '—'}</td>
                        <td className={td}><Badge tone={PDF_TONE[x.status]}>{PDF_TEXT[x.status]}</Badge></td>
                        <td className={`${td} ${x.status === 'missing' ? 'text-ink-700' : 'text-ink-500'}`}>{x.status === 'attached' ? fmtDateTime(x.attachedAt) : x.why}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {r && tab === 'auto' && (
            <>
              <div className="text-ink-600">
                {r.autoCounts.auto ?? 0} made by the tool · {r.autoCounts.hand ?? 0} by hand · {r.autoCounts.missed ?? 0} missed · {r.autoCounts.waiting ?? 0} waiting
                {!r.autoMode.live && <> · <Badge tone="info">DRY RUN</Badge> {r.autoMode.reason}</>}
              </div>
              <div className="max-h-[55vh] overflow-auto rounded-[var(--radius)] border border-line">
                <table className="w-full text-[12px]">
                  <thead><tr><th className={th}>Transfer</th><th className={th}>Package</th><th className={th}>Status</th><th className={th}>From → To</th><th className={`${th} text-right`}>Units</th><th className={th}>Inward PO</th><th className={th}>Result</th><th className={th}>Why</th></tr></thead>
                  <tbody>
                    {!auto.length && <tr><td colSpan={8} className="px-2 py-6 text-center text-ink-400">{show === 'problems' ? 'Nothing missed.' : 'No same-city package in this period.'}</td></tr>}
                    {auto.map((x) => (
                      <tr key={x.invoiceId}>
                        <td className={td}><button type="button" onClick={() => go(x.uid)} className="font-mono text-primary hover:underline">{x.transferCode}</button></td>
                        <td className={`${td} font-mono`}>{x.packageCode}</td>
                        <td className={td}>{x.packageStatus ?? '—'}</td>
                        <td className={`${td} font-mono`}>{x.sender ?? '—'} → {x.receiving ?? '—'}</td>
                        <td className={`${td} text-right`}>{x.units}</td>
                        <td className={`${td} font-mono`}>{x.inwardPoCode ?? '—'}</td>
                        <td className={td}><Badge tone={AUTO_TONE[x.status]}>{AUTO_TEXT[x.status]}</Badge></td>
                        <td className={`${td} text-ink-700`}>{x.why ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {r?.capped && <div className="text-[11.5px] text-ink-500">Only the newest 500 rows are shown: pick fewer days.</div>}
        </div>
      </Modal>
    </>
  )
}
