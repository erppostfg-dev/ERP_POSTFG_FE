import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Badge, Button, downloadCsv, Modal, SubTabs } from '../../../components/ui'
import { getPdfJob, putInvoicePdfs, type D2cAutoRow, type D2cGate, type D2cInvoiceRow, type D2cPdfJob, type D2cPdfRow } from '../../../api/d2cTransfers'
import { D2C_SO_JOB_POLL_MS } from '../../../constants/d2cTransfers'
import { D2C_KEY } from '../../../lib/liveTransfers'
import { errorOf, fmtDateTime, todayIst } from './format'
import { InwardPoDialog } from './InwardPoDialog'
import { useAutoReport } from './jobSummary'


/*
 * What the automatic jobs did (user, 2026-12-10; BE auto-report.ts): a pill with the last sync's automatic inward PO
 * result ("Auto inward PO · made 2" / "would make 3 · dry run"), and a dialog with two lists of the last N days:
 *   Invoice PDFs      every inward PO made: PDF on it (when) or missing and why.
 *   Auto inward PO    every same-city package: made by the tool, made by hand, missed (and why) or waiting.
 * 2026-12-11: tick rows and act from here: Put PDF now (missing PDFs, any inward PO, also ones made by hand) and
 * Create inward PO (missed packages, the usual Create dialog); Export the list shown as CSV.
 */

export type Tab = 'pdfs' | 'auto'
type Show = 'all' | 'problems'

const PDF_TONE: Record<D2cPdfRow['status'], 'ok' | 'warn'> = { attached: 'ok', missing: 'warn' }
const PDF_TEXT: Record<D2cPdfRow['status'], string> = { attached: 'PDF on', missing: 'missing' }
const AUTO_TONE: Record<D2cAutoRow['status'], 'ok' | 'info' | 'crit' | 'warn' | 'neutral'> = { auto: 'ok', hand: 'info', missed: 'crit', waiting: 'neutral', blocked: 'warn' }
const AUTO_TEXT: Record<D2cAutoRow['status'], string> = { auto: 'made by tool', hand: 'made by hand', missed: 'missed', waiting: 'waiting', blocked: 'blocked (setup)' }
/** Shown under "only missed": missed, and blocked by setup (vendor code missing on the route; made by itself once fixed). */
const autoProblem = (x: D2cAutoRow) => x.status === 'missed' || x.status === 'blocked'
const DAYS = [7, 30, 90]
const PDF_OUTCOME: Record<string, string> = { attached: 'PDF put on', already: 'already there', failed: 'failed', skipped: 'not sent' }

/** A missed package as a row of the Create inward PO dialog (the server checks everything again). */
const asInvoiceRow = (x: D2cAutoRow): D2cInvoiceRow => ({
  id: x.invoiceId, uid: x.uid, transferCode: x.transferCode, reference: null, soCode: null, stage: null, priority: null, sender: x.sender, receiving: x.receiving,
  vendorCode: null, vendorMissing: false, invoiceNo: x.invoiceNo ?? null, shippingPackageCode: x.packageCode, invoiceDate: null, dispatchedAt: null, units: x.units,
  inwardPoCode: x.inwardPoCode, inwardPoState: x.inwardPoState, inwardPoError: null, inwardPoStatus: null, inwardPoRequestedAt: null, grnCodes: null, receivedUnits: 0,
  grnCompletedAt: null, variance: 0, varianceOpen: false, varianceReason: null, varianceNote: null, canCreate: true, createBlockedBecause: null, canVarianceReason: false,
  packageStatus: x.packageStatus,
})

const toggle = (set: Set<string>, id: string) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); return n }


/** The report dialog (Invoice PDFs / Auto inward PO tabs); opened from the Automation menu. */
export function AutoReport({ editor, gate, onOpen, open, onClose, start }: {
  editor: boolean; gate: D2cGate | undefined; onOpen: (uid: string) => void; open: boolean; onClose: () => void; start: Tab
}) {
  const qc = useQueryClient()
  const [pick, setPick] = useState<Set<string>>(new Set())
  const [createRows, setCreateRows] = useState<D2cInvoiceRow[] | null>(null)
  const [job, setJob] = useState<D2cPdfJob | null>(null)
  const [sending, setSending] = useState(false)
  const [jobError, setJobError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>(start)
  const [show, setShow] = useState<Show>('problems')
  const [days, setDays] = useState(30)
  const [was, setWas] = useState(open)
  if (open !== was) { setWas(open); if (open) { setTab(start); setPick(new Set()); setJob(null); setJobError(null) } }
  const report = useAutoReport(days, open)
  const r = report.data
  const setOpen = (v: boolean) => { if (!v) onClose() }

  const pdfs = useMemo(() => (r?.pdfs ?? []).filter((x) => show === 'all' || x.status === 'missing'), [r, show])
  const auto = useMemo(() => (r?.auto ?? []).filter((x) => show === 'all' || autoProblem(x)), [r, show])

  const th = 'sticky top-0 bg-alt px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-600'
  const td = 'border-t border-line px-2 py-1.5 align-top'
  const go = (uid: string) => { setOpen(false); onOpen(uid) }
  const changeTab = (t: Tab) => { setTab(t); setPick(new Set()) }

  // Put PDF now: follow the job, then refresh the report
  useEffect(() => {
    if (!job || job.status === 'done') return
    let live = true
    const t = setTimeout(() => {
      getPdfJob(job.id).then((j) => { if (live) setJob(j) }).catch((e: unknown) => { if (live) setJobError(errorOf(e).message) })
    }, D2C_SO_JOB_POLL_MS)
    return () => { live = false; clearTimeout(t) }
  }, [job])
  const jobDone = job?.status === 'done'
  useEffect(() => { if (jobDone) void qc.invalidateQueries({ queryKey: [D2C_KEY] }) }, [jobDone, qc])

  const pdfPickable = pdfs.filter((x) => x.canPut)
  const autoPickable = auto.filter((x) => x.status === 'missed')
  const pickable = tab === 'pdfs' ? pdfPickable.map((x) => x.invoiceId) : autoPickable.map((x) => x.invoiceId)
  const picked = pickable.filter((id) => pick.has(id))
  const allPicked = !!pickable.length && picked.length === pickable.length
  const pdfLive = !!r?.pdfMode.live

  const putPdfs = async () => {
    setSending(true)
    setJobError(null)
    try {
      setJob(await putInvoicePdfs(picked))
      setPick(new Set())
    } catch (e) {
      setJobError(errorOf(e).message)
    } finally {
      setSending(false)
    }
  }
  const createPicked = () => setCreateRows(autoPickable.filter((x) => pick.has(x.invoiceId)).map(asInvoiceRow))
  const exportCsv = () => {
    if (tab === 'pdfs') {
      downloadCsv(`d2c-invoice-pdfs-${todayIst()}.csv`, ['Transfer', 'Invoice', 'Inward PO', 'Made', 'Receiving', 'PDF', 'When / why'],
        pdfs.map((x) => [x.transferCode, x.invoiceNo ?? '', x.inwardPoCode, x.byHand ? 'by hand' : x.autoMade ? 'auto' : 'tool', x.receiving ?? '', PDF_TEXT[x.status], x.status === 'attached' ? (x.attachedAt ?? '') : (x.why ?? '')]))
    } else {
      downloadCsv(`d2c-auto-inward-${todayIst()}.csv`, ['Transfer', 'Package', 'Invoice', 'Package status', 'From', 'To', 'Units', 'Inward PO', 'Result', 'Why'],
        auto.map((x) => [x.transferCode, x.packageCode, x.invoiceNo ?? '', x.packageStatus ?? '', x.sender ?? '', x.receiving ?? '', x.units, x.inwardPoCode ?? '', AUTO_TEXT[x.status], x.why ?? '']))
    }
  }
  const box = (id: string, can: boolean) => (
    <td className={`${td} w-6`}>
      {editor && can && <input type="checkbox" checked={pick.has(id)} onChange={() => setPick((s) => toggle(s, id))} className="size-3.5 accent-[var(--color-primary)]" aria-label="select" />}
    </td>
  )
  const boxHead = (
    <th className={`${th} w-6`}>
      {editor && !!pickable.length && <input type="checkbox" checked={allPicked} onChange={() => setPick(allPicked ? new Set() : new Set(pickable))} className="size-3.5 accent-[var(--color-primary)]" aria-label="select all" />}
    </th>
  )

  return (
    <>
      <Modal open={open} onClose={() => setOpen(false)} wide title="What the automatic jobs did"
        sub="Invoice PDFs on inward POs, and same-city inward POs made at picklist. Click a transfer to open it.">
        <div className="space-y-3 text-[12.5px]">
          <div className="flex flex-wrap items-center gap-3">
            <SubTabs value={tab} onChange={changeTab} tabs={[
              { key: 'pdfs', label: 'Invoice PDFs', count: r?.pdfCounts.missing ?? 0, danger: !!r?.pdfCounts.missing },
              { key: 'auto', label: 'Auto inward PO', count: (r?.autoCounts.missed ?? 0) + (r?.autoCounts.blocked ?? 0), danger: !!r?.autoCounts.missed },
            ]} />
            <span className="flex-1" />
            <label className="inline-flex items-center gap-1 text-ink-600">
              <input type="checkbox" checked={show === 'problems'} onChange={(e) => setShow(e.target.checked ? 'problems' : 'all')} className="size-3.5 accent-[var(--color-primary)]" />
              only {tab === 'pdfs' ? 'missing' : 'missed / blocked'}
            </label>
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-md border border-line bg-surface px-2 py-1">
              {DAYS.map((d) => <option key={d} value={d}>last {d} days</option>)}
            </select>
          </div>
          {r && (
            <div className="flex flex-wrap items-center gap-2">
              {editor && tab === 'pdfs' && (
                <span title={pdfLive ? undefined : `Not on this server: ${r.pdfMode.reason ?? 'dry run'}`}>
                  <Button variant="primary" disabled={!picked.length || sending || !pdfLive || job?.status === 'running'} onClick={() => void putPdfs()}>
                    {job?.status === 'running' ? `Putting PDFs… ${job.done}/${job.total}` : `Put PDF now (${picked.length})`}
                  </Button>
                </span>
              )}
              {editor && tab === 'auto' && (
                <Button variant="primary" disabled={!picked.length} onClick={createPicked}>Create inward PO ({picked.length})</Button>
              )}
              <Button onClick={exportCsv} disabled={!(tab === 'pdfs' ? pdfs : auto).length}>Export CSV</Button>
              {editor && <span className="text-[11.5px] text-ink-500">{tab === 'pdfs' ? 'Tick missing PDFs (any inward PO, also ones made by hand) to put them on now.' : 'Tick missed packages to create their inward PO now.'}</span>}
            </div>
          )}
          {jobError && <div className="text-crit">{jobError}</div>}
          {job && tab === 'pdfs' && (
            <div className="rounded-[var(--radius)] border border-line bg-alt px-2 py-1.5 text-[12px]">
              <div className="font-medium text-ink-700">Put PDF now: {job.status === 'done' ? 'finished' : `${job.done}/${job.total}`}</div>
              {job.results.map((x) => (
                <div key={x.invoiceId} className={x.outcome === 'attached' || x.outcome === 'already' ? 'text-ink-700' : 'text-crit'}>
                  <span className="font-mono">{x.transferCode ?? x.invoiceId}</span> {x.invoiceNo && <span className="font-mono">{x.invoiceNo}</span>}: {PDF_OUTCOME[x.outcome] ?? x.outcome}{x.inwardPoCode && <> on <span className="font-mono">{x.inwardPoCode}</span></>}{x.error && <> · {x.error}</>}
                </div>
              ))}
            </div>
          )}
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
                  <thead><tr>{boxHead}<th className={th}>Transfer</th><th className={th}>Invoice</th><th className={th}>Inward PO</th><th className={th}>Receiving</th><th className={th}>PDF</th><th className={th}>When / why</th></tr></thead>
                  <tbody>
                    {!pdfs.length && <tr><td colSpan={7} className="px-2 py-6 text-center text-ink-400">{show === 'problems' ? 'Nothing missing.' : 'No inward PO in this period.'}</td></tr>}
                    {pdfs.map((x) => (
                      <tr key={x.invoiceId}>
                        {box(x.invoiceId, !!x.canPut)}
                        <td className={td}><button type="button" onClick={() => go(x.uid)} className="font-mono text-primary hover:underline">{x.transferCode}</button></td>
                        <td className={`${td} font-mono`}>{x.invoiceNo ?? '—'}</td>
                        <td className={td}><span className="font-mono">{x.inwardPoCode}</span>{x.autoMade && <> <Badge tone="neutral">Auto</Badge></>}{x.byHand && <> <Badge tone="info">By hand</Badge></>}</td>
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
                {r.autoCounts.auto ?? 0} made by the tool · {r.autoCounts.hand ?? 0} by hand · {r.autoCounts.missed ?? 0} missed · {r.autoCounts.blocked ?? 0} blocked by setup · {r.autoCounts.waiting ?? 0} waiting
                {!r.autoMode.live && <> · <Badge tone="info">DRY RUN</Badge> {r.autoMode.reason}</>}
              </div>
              <div className="max-h-[55vh] overflow-auto rounded-[var(--radius)] border border-line">
                <table className="w-full text-[12px]">
                  <thead><tr>{boxHead}<th className={th}>Transfer</th><th className={th}>Package</th><th className={th}>Status</th><th className={th}>From → To</th><th className={`${th} text-right`}>Units</th><th className={th}>Inward PO</th><th className={th}>Result</th><th className={th}>Why</th></tr></thead>
                  <tbody>
                    {!auto.length && <tr><td colSpan={9} className="px-2 py-6 text-center text-ink-400">{show === 'problems' ? 'Nothing missed or blocked.' : 'No same-city package in this period.'}</td></tr>}
                    {auto.map((x) => (
                      <tr key={x.invoiceId}>
                        {box(x.invoiceId, x.status === 'missed')}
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
      {createRows && <InwardPoDialog rows={createRows} gate={gate} onClose={() => { setCreateRows(null); setPick(new Set()) }} />}
    </>
  )
}
