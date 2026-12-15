import { useEffect, useRef, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, FileText, KeyRound, Mail, Play, Send, Square, Upload } from 'lucide-react'
import { Badge, Button, Card, Modal, SectionHeader, Td, Th } from '../../../components/ui'
import {
  downloadQcReport, getQcDay, listQcRuns, qcFlowUnits, qcTotalIntransit, runMailUrl, saveRobotLogin, sendRunMail, startQcReport, stopRun, uploadQcInput,
  type IntransitRun, type QcChannelRow, type QcFile, type QcInputUsed, type QcPersonLogin, type QcPortalsDay,
} from '../../../api/intransit'
import { INTRANSIT_POLL_MS, QC_FLOW, QC_NYKAA_LOGIN_TEXT as NL, QC_PORTAL_NAME, QC_PORTAL_STATUS_TEXT, QC_TEXT, type QcFlowType } from '../../../constants/intransit'
import { portalLogin, RobotLoginError } from '../../../lib/robotLogin'
import DayRibbon from './DayRibbon'
import RunLog from './RunLog'
import { dayLabel, errText, FileGlyph, isActive, StatusBadge, took, whenOn, type FileState, type OnNotice } from './shared'

/*
 * The quick-commerce / B2B report (user 2026-12-02: "the same logic as the in-transit one", R1). One day at a time,
 * like the B2C page:
 *   Files   each channel's stock-on-hand file (uploaded by hand, or fetched by a portal robot) and its GRN history
 *           (GRN files uploaded by hand, fetched by a robot, or read from the GRN mails at each build for today)
 *   Robots  the portal robots (R2 2026-12-03, R3 2026-12-08): Zepto SOH + GRN, Purplle GRN, Instamart SOH, Nykaa SOH + GRN, Blinkit SOH at each build for today,
 *           only on the live server; each report requested once a day
 *   Build   the day's B2B build (POST_FG /intransit/qc/runs), its progress and log, Stop
 *   Result  the channel table of the day's build (stock on hand, in transit per status, open PO, GMV, COGS; 2026-12-10)
 *           and its workbook; Mail preview / Send mail to the "B2B daily report" list
 * Earlier builds are listed under it.
 */

const n = (v: number) => Math.round(v).toLocaleString('en-IN')
const rs = (v: number) => `₹${n(v)}`

const stateOf = (f: QcFile, uploading: boolean): FileState =>
  uploading ? 'busy' : f.state === 'date' || f.state === 'history' ? 'ok' : f.state === 'earlier' ? 'earlier' : 'missing'

function fileText(f: QcFile, date: string): string {
  if (f.kind === 'grn') {
    if (f.state === 'missing') return f.mail ? QC_TEXT.GRN_NONE_MAIL : QC_TEXT.GRN_NONE
    return `${n(f.rows ?? 0)} rows, updated ${f.at ? whenOn(f.at, date) : ''}${f.source ? ` (${f.source})` : ''}`
  }
  if (f.state === 'missing') return QC_TEXT.SOH_NONE
  const who = f.source === 'robot' ? ' by the portal robot' : f.byName ? ` by ${f.byName}` : ''
  return f.state === 'date' ? `Today's copy${f.at ? `, ${whenOn(f.at, date)}` : ''}${who}` : `${QC_TEXT.SOH_EARLIER} ${f.day ? dayLabel(f.day) : ''}${who}`
}

function FilesCard({ files, date, canEdit, onNotice }: { files: QcFile[]; date: string; canEdit: boolean; onNotice: OnNotice }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  const [problems, setProblems] = useState<Record<string, string[]>>({})
  const pick = useRef<HTMLInputElement>(null)
  const target = useRef<string | null>(null)

  const upload = async (name: string, file: File) => {
    setBusy(name)
    setProblems((p) => ({ ...p, [name]: [] }))
    try {
      const r = await uploadQcInput(name, file, date)
      onNotice('ok', r.historyRows === null ? `${name}: ${n(r.rows)} rows saved for ${dayLabel(date)}.` : `${name}: ${n(r.rows)} rows merged; the GRN history has ${n(r.historyRows)} rows.`)
    } catch (err) {
      setProblems((p) => ({ ...p, [name]: (err as { details?: { problems?: string[] } }).details?.problems ?? [errText(err)] }))
    } finally {
      setBusy(null)
      void qc.invalidateQueries({ queryKey: ['intransit', 'qc', 'day'] })
    }
  }

  return (
    <Card>
      <SectionHeader title={QC_TEXT.FILES} sub={QC_TEXT.FILES_SUB} />
      <input ref={pick} type="file" accept=".csv,.xlsx,.gz,.zip" className="hidden" onChange={(e) => {
        const file = e.target.files?.[0]
        const name = target.current
        e.target.value = ''
        if (file && name) void upload(name, file)
      }} />
      <div className="mt-3 overflow-x-auto">
        <table className="w-full">
          <thead><tr><Th>Channel</Th><Th>File</Th><Th>State</Th><Th right>{''}</Th></tr></thead>
          <tbody>
            {files.map((f) => (
              <tr key={f.name} className="border-t border-line align-top">
                <Td className="font-medium">{f.channel}</Td>
                <Td>
                  <div>{f.kind === 'soh' ? QC_TEXT.SOH : QC_TEXT.GRN}</div>
                  <div className="text-[11.5px] text-ink-400">{f.name}</div>
                </Td>
                <Td className="whitespace-normal">
                  <div className="flex items-center gap-2"><FileGlyph state={stateOf(f, busy === f.name)} /><span>{fileText(f, date)}</span></div>
                  {f.mail && <div className="mt-0.5 text-[11.5px] text-ink-400">{QC_TEXT.BY_MAIL} “{f.mail}”</div>}
                  {(problems[f.name] ?? []).map((p) => <div key={p} className="mt-0.5 text-[11.5px] text-crit">{p}</div>)}
                </Td>
                <Td right>
                  {canEdit && (
                    <Button icon={<Upload className="size-3.5" />} disabled={!!busy} onClick={() => { target.current = f.name; pick.current?.click() }}>
                      {f.kind === 'grn' ? QC_TEXT.ADD_GRN : QC_TEXT.UPLOAD}
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '')

const LOGIN_TONE: Record<QcPersonLogin['state'], 'ok' | 'warn' | 'crit'> = { connected: 'ok', stopped: 'warn', missing: 'warn', blocked: 'crit' }

function nykaaLine(l: QcPersonLogin): string {
  const at = hhmm(l.connectedAt)
  const who = l.connectedBy ?? '?'
  const worked = l.workedAt ? hhmm(l.workedAt) : null
  if (l.state === 'blocked') return NL.BLOCKED(hhmm(l.blockedAt), !!l.reopenedAt)
  if (l.state === 'stopped') return NL.STOPPED(hhmm(l.deadAt) || '?', at, who, worked)
  if (l.state === 'connected') return NL.CONNECTED(at, who, worked)
  return NL.MISSING
}

/**
 * The Nykaa robot's login (2026-12-14): Nykaa's picture check stops server logins, so a person connects the shared seller
 * login from their Chrome (ERP Robot Login extension 1.2.0). Who / when, last worked, stopped; Connect any time.
 */
function NykaaLogin({ login, robotsOn, canEdit, onNotice }: { login: QcPersonLogin; robotsOn: boolean; canEdit: boolean; onNotice: OnNotice }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const connect = async () => {
    setBusy(true)
    try {
      const saved = await saveRobotLogin('nykaa', await portalLogin('nykaa'))
      const extra = saved.blockNote === 'lifted' ? ` ${NL.LIFTED}` : saved.blockNote === 'still-blocked' ? ` ${NL.STILL_BLOCKED}` : ''
      onNotice(saved.blockNote === 'still-blocked' ? 'warn' : 'ok', `${NL.SAVED}${extra}`)
      void qc.invalidateQueries({ queryKey: ['intransit', 'qc', 'day'] })
    } catch (err) {
      if (err instanceof RobotLoginError) {
        if (err.reason !== 'cancelled') onNotice('warn', err.reason === 'missing' ? NL.NO_EXT : err.reason === 'outdated' ? err.message : NL.FAILED(err.message))
      } else onNotice('warn', NL.FAILED(errText(err)))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-3 rounded-[var(--radius)] border border-line px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12.5px] font-medium">{NL.TITLE}</span>
        <Badge tone={LOGIN_TONE[login.state]}>{NL.STATE[login.state]}</Badge>
        <span className="flex-1" />
        {canEdit && <Button icon={<KeyRound className="size-3.5" />} disabled={busy} onClick={() => void connect()}>{busy ? NL.BUSY : NL.BUTTON}</Button>}
      </div>
      <div className="mt-1 text-[12px] text-ink-600">{nykaaLine(login)}</div>
      <div className="mt-0.5 text-[11.5px] text-ink-400">{robotsOn ? NL.HINT : NL.ROBOTS_OFF}</div>
    </div>
  )
}

function PortalsCard({ portals, canEdit, onNotice }: { portals: QcPortalsDay; canEdit: boolean; onNotice: OnNotice }) {
  const { robots, reports } = portals
  return (
    <Card>
      <SectionHeader title={QC_TEXT.PORTALS} sub={QC_TEXT.PORTALS_SUB} />
      {!robots.enabled && <div className="mt-3 rounded-[var(--radius)] bg-warn-soft px-3 py-2 text-[12.5px] text-warn">{QC_TEXT.PORTALS_OFF(robots.reason ?? 'off')}</div>}
      {robots.enabled && robots.lookOnly && <div className="mt-3 rounded-[var(--radius)] bg-info-soft px-3 py-2 text-[12.5px] text-info">{QC_TEXT.PORTALS_LOOK_ONLY}</div>}
      {portals.logins?.nykaa && <NykaaLogin login={portals.logins.nykaa} robotsOn={robots.enabled} canEdit={canEdit} onNotice={onNotice} />}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full">
          <thead><tr><Th>Portal</Th><Th>File</Th><Th>State</Th><Th>Today</Th></tr></thead>
          <tbody>
            {reports.map((r) => {
              const st = r.status ? QC_PORTAL_STATUS_TEXT[r.status] : null
              const times = [r.requestedAt && `${QC_TEXT.REQUESTED} ${hhmm(r.requestedAt)}`, r.downloadedAt && `${QC_TEXT.DOWNLOADED} ${hhmm(r.downloadedAt)}${r.rows !== null ? ` (${n(r.rows)} rows)` : ''}`].filter(Boolean).join(' · ')
              return (
                <tr key={r.file} className="border-t border-line align-top">
                  <Td className="font-medium">{QC_PORTAL_NAME[r.portal] ?? r.portal}</Td>
                  <Td><div>{r.report === 'soh' ? QC_TEXT.SOH : QC_TEXT.GRN}</div><div className="text-[11.5px] text-ink-400">{r.file}</div></Td>
                  <Td className="whitespace-normal">
                    {st ? <Badge tone={st.tone}>{st.label}</Badge> : <span className="text-ink-400">{QC_TEXT.PORTAL_NOT_YET}</span>}
                    {r.message && <div className="mt-0.5 text-[11.5px] text-ink-600">{r.message}</div>}
                  </Td>
                  <Td className="text-[12px] text-ink-600">{times || '–'}</Td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

/** The flow's Stock Types before Total in-transit (Manual Check comes after it), as the workbook's Summary. */
const FLOW_HEAD = QC_FLOW.filter((s) => s !== 'Manual Check')
const FLOW_TITLE: Partial<Record<QcFlowType, string>> = { 'Unallocated (Uniware)': QC_TEXT.UNALLOCATED_TITLE, Dispatched: QC_TEXT.DISPATCHED_TITLE }

/**
 * The channel table of a build from 2026-12-10 on, in the flow's order (2026-12-11): Unallocated, Working, Working
 * Hold, RTS, Dispatched, Total in-transit (Working + RTS + Dispatched), Manual Check, Manual Check POs, stock on hand,
 * Total units (every Stock Type), GMV, COGS. A build of 2026-12-10 is read the same way (qcFlowUnits).
 */
function StatusChannelTable({ rows }: { rows: QcChannelRow[] }) {
  const hasPos = rows.some((r) => r.manualCheckPos !== undefined)
  const vals = (r: QcChannelRow) => {
    const f = qcFlowUnits(r)
    return [...FLOW_HEAD.map((s) => f[s]), qcTotalIntransit(f), f['Manual Check'], ...(hasPos ? [r.manualCheckPos ?? 0] : []), r.sohUnits, r.units]
  }
  const t = rows.reduce((a, r) => vals(r).map((v, i) => a[i] + v), new Array<number>(FLOW_HEAD.length + (hasPos ? 5 : 4)).fill(0))
  const g = rows.reduce((a, r) => a + r.gmv, 0)
  const c = rows.reduce((a, r) => a + r.cogs, 0)
  const bold = (i: number, len: number) => (i === FLOW_HEAD.length || i === len - 1 ? 'font-semibold' : undefined) // Total in-transit, Total units
  const cells = (v: number[]) => v.map((x, i) => <Td key={i} right mono className={bold(i, v.length)}>{n(x)}</Td>)
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr>
            <Th>Channel</Th>
            {FLOW_HEAD.map((s) => <Th key={s} right>{FLOW_TITLE[s] ? <span title={FLOW_TITLE[s]}>{s}</span> : s}</Th>)}
            <Th right><span title={QC_TEXT.TOTAL_INTRANSIT_TITLE}>{QC_TEXT.TOTAL_INTRANSIT}</span></Th>
            <Th right>Manual Check</Th>
            {hasPos && <Th right><span title={QC_TEXT.MANUAL_POS_TITLE}>{QC_TEXT.MANUAL_POS}</span></Th>}
            <Th right>Stock on hand</Th>
            <Th right>Total units</Th><Th right>GMV</Th><Th right>COGS</Th><Th right>COGS split</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.channel} className="border-t border-line">
              <Td className="font-medium">{r.channel}</Td>
              {cells(vals(r))}
              <Td right mono>{rs(r.gmv)}</Td>
              <Td right mono>{rs(r.cogs)}</Td>
              <Td right mono>{`${(r.cogsSplit * 100).toFixed(1)}%`}</Td>
            </tr>
          ))}
          <tr className="border-t-2 border-line font-semibold">
            <Td>Total</Td>{t.map((x, i) => <Td key={i} right mono>{n(x)}</Td>)}<Td right mono>{rs(g)}</Td><Td right mono>{rs(c)}</Td><Td right mono>{c ? '100%' : ''}</Td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

/** Mail preview + Send mail (to the B2B daily report list) of a finished build with the per-status table. */
function MailActions({ run, canEdit, onNotice }: { run: IntransitRun; canEdit: boolean; onNotice: OnNotice }) {
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const send = async () => {
    setSending(true)
    try {
      const r = await sendRunMail(run.id)
      onNotice('ok', QC_TEXT.MAILED(run.id, [...r.to, ...r.cc, ...r.bcc]))
    } catch (e) {
      onNotice('warn', errText(e))
    } finally {
      setSending(false)
      setConfirming(false)
    }
  }
  return (
    <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
      <a href={runMailUrl(run.id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline">
        <Mail className="size-3.5" /> {QC_TEXT.MAIL_PREVIEW}
      </a>
      {canEdit && !confirming && <Button icon={<Send className="size-3.5" />} onClick={() => setConfirming(true)}>{QC_TEXT.SEND_MAIL}</Button>}
      {canEdit && confirming && (
        <span className="inline-flex items-center gap-2 text-[12px] text-ink-600">
          {QC_TEXT.SEND_CONFIRM}
          <Button variant="primary" disabled={sending} onClick={() => void send()}>{sending ? 'Sending…' : 'Send'}</Button>
          <Button variant="ghost" disabled={sending} onClick={() => setConfirming(false)}>Cancel</Button>
        </span>
      )}
    </div>
  )
}

/** The channel table of a build before 2026-12-10 (SOH + in transit only), as it was shown then. */
function ChannelTable({ rows }: { rows: QcChannelRow[] }) {
  const t = rows.reduce((a, r) => ({ soh: a.soh + r.sohUnits, it: a.it + r.intransitUnits, u: a.u + r.units, g: a.g + r.gmv, c: a.c + r.cogs }), { soh: 0, it: 0, u: 0, g: 0, c: 0 })
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full">
        <thead><tr><Th>Channel</Th><Th right>Stock on hand</Th><Th right>In transit</Th><Th right>Total units</Th><Th right>GMV</Th><Th right>COGS</Th><Th right>COGS split</Th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.channel} className="border-t border-line">
              <Td className="font-medium">{r.channel}</Td>
              <Td right mono>{r.sohUnits ? n(r.sohUnits) : '–'}</Td>
              <Td right mono>{n(r.intransitUnits)}</Td>
              <Td right mono>{n(r.units)}</Td>
              <Td right mono>{rs(r.gmv)}</Td>
              <Td right mono>{rs(r.cogs)}</Td>
              <Td right mono>{`${(r.cogsSplit * 100).toFixed(1)}%`}</Td>
            </tr>
          ))}
          <tr className="border-t-2 border-line font-semibold">
            <Td>Total</Td><Td right mono>{n(t.soh)}</Td><Td right mono>{n(t.it)}</Td><Td right mono>{n(t.u)}</Td><Td right mono>{rs(t.g)}</Td><Td right mono>{rs(t.c)}</Td><Td right mono>{t.c ? '100%' : ''}</Td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

const USED_TEXT: Record<QcInputUsed['from'], string> = {
  uniware: 'exported from Uniware now', pepims: 'read from PEPIMS now', date: "the day's copy", history: 'GRN history', earlier: 'an earlier copy', missing: 'none',
}
const usedOf = (run: IntransitRun): QcInputUsed[] => ((run.result as { inputsUsed?: QcInputUsed[] } | null)?.inputsUsed) ?? []
/** A file the build could not have as the day's own copy: an earlier day's, or none. */
const isOld = (u: QcInputUsed) => u.from === 'earlier' || u.from === 'missing'

/** Every input of a build and which copy it was (user, 2026-12-10); older / missing ones first and marked. */
function FilesUsedDialog({ run, open, onClose }: { run: IntransitRun; open: boolean; onClose: () => void }) {
  const used = usedOf(run)
  const old = used.filter(isOld)
  const rows = [...old, ...used.filter((u) => !isOld(u))]
  return (
    <Modal open={open} onClose={onClose} wide
      title={`${QC_TEXT.FILES_USED} · ${QC_TEXT.BUILD} ${run.id}`}
      sub={old.length ? QC_TEXT.FILES_OLD(old.length) : QC_TEXT.FILES_ALL_FRESH}
      footer={<Button onClick={onClose}>Close</Button>}>
      {used.length === 0 ? <p className="text-[12.5px] text-ink-600">{QC_TEXT.FILES_NONE}</p> : (
        <table className="w-full">
          <thead><tr><Th>File</Th><Th>Copy used</Th><Th>Of day</Th><Th>Saved / read</Th></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.name} className={`border-t border-line ${isOld(u) ? 'bg-warn-soft' : ''}`}>
                <Td className="font-medium">{u.name}</Td>
                <Td className={isOld(u) ? 'font-medium text-warn' : ''}>{USED_TEXT[u.from]}</Td>
                <Td>{u.day ? dayLabel(u.day) : '–'}</Td>
                <Td>{u.at ? whenOn(u.at, run.asOf ?? '') : '–'}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  )
}

function RunCard({ run, canEdit, onNotice }: { run: IntransitRun; canEdit: boolean; onNotice: OnNotice }) {
  const qc = useQueryClient()
  const live = isActive(run)
  const [showLog, setShowLog] = useState(live)
  const [showFiles, setShowFiles] = useState(false)
  const channels = ((run.result as { channels?: QcChannelRow[] } | null)?.channels) ?? []
  // builds from 2026-12-10 on carry in transit per status + Open PO (and have a mail); older ones keep their old table
  const perStatus = channels.length > 0 && channels.every((c) => c.statusUnits)
  const used = usedOf(run)
  // a build that finishes while the page is open pops the files up when one was an older copy or missing (2026-12-10)
  const wasLive = useRef(live)
  useEffect(() => {
    if (wasLive.current && !live && usedOf(run).some(isOld)) setShowFiles(true)
    wasLive.current = live
  }, [live, run])
  const warnings = run.result?.warnings ?? []
  const step = (run.options as { step?: string; progress?: string } | null) ?? {}
  const stop = async () => {
    try {
      await stopRun(run.id)
      void qc.invalidateQueries({ queryKey: ['intransit', 'qc'] })
    } catch (err) { onNotice('warn', errText(err)) }
  }
  return (
    <Card>
      <SectionHeader
        title={`${QC_TEXT.BUILD} ${run.id}`}
        sub={`${run.asOf ? dayLabel(run.asOf) : ''}${run.createdBy ? ` · ${run.createdBy.name}` : ''}${run.startedAt ? ` · ${took(run)}` : ''}`}
        right={<div className="flex items-center gap-2">
          <StatusBadge run={run} />
          {live && canEdit && <Button icon={<Square className="size-3.5" />} onClick={() => void stop()}>Stop</Button>}
          {used.length > 0 && (
            <Button variant={used.some(isOld) ? 'default' : 'ghost'} icon={<FileText className="size-3.5" />} onClick={() => setShowFiles(true)}>
              {QC_TEXT.FILES_USED}{used.some(isOld) ? ` (${used.filter(isOld).length} old)` : ''}
            </Button>
          )}
          {run.hasReport && <Button variant="primary" icon={<Download className="size-3.5" />} onClick={() => void downloadQcReport(run.id, run.asOf).catch((e: unknown) => onNotice('warn', errText(e)))}>{QC_TEXT.DOWNLOAD}</Button>}
          <Button variant="ghost" onClick={() => setShowLog((v) => !v)}>{showLog ? 'Hide log' : 'Log'}</Button>
        </div>}
      />
      <FilesUsedDialog run={run} open={showFiles} onClose={() => setShowFiles(false)} />
      {live && <div className="mt-3 text-[12.5px] text-ink-600"><span className="font-medium text-ink-900">{step.step ?? 'queued'}</span>{step.progress ? ` · ${step.progress}` : ''}</div>}
      {run.error && <div className="mt-3 rounded-[var(--radius)] bg-crit-soft px-3 py-2 text-[12.5px] text-crit">{run.error}</div>}
      {channels.length > 0 && (perStatus ? <StatusChannelTable rows={channels} /> : <ChannelTable rows={channels} />)}
      {perStatus && run.status === 'succeeded' && <MailActions run={run} canEdit={canEdit} onNotice={onNotice} />}
      {warnings.length > 0 && (
        <ul className="mt-3 list-disc space-y-0.5 pl-5 text-[12px] text-warn">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
      )}
      {showLog && <div className="mt-3"><RunLog runId={run.id} live={live} onClose={() => setShowLog(false)} onFail={(e) => onNotice('warn', errText(e))} /></div>}
    </Card>
  )
}

export default function QcReport({ canEdit, onNotice }: { canEdit: boolean; onNotice: OnNotice }) {
  const qc = useQueryClient()
  const [date, setDate] = useState<string | null>(null)
  const [filesOf, setFilesOf] = useState<IntransitRun | null>(null)
  const day = useQuery({
    queryKey: ['intransit', 'qc', 'day', date ?? 'today'],
    queryFn: ({ signal }) => getQcDay(date ?? '', signal),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.running.length ? INTRANSIT_POLL_MS : false),
  })
  const runs = useQuery({ queryKey: ['intransit', 'qc', 'runs'], queryFn: ({ signal }) => listQcRuns(signal) })
  const plan = day.data
  const [starting, setStarting] = useState(false)
  const [fetchPortals, setFetchPortals] = useState(true)

  // a build ended: its result and the list of builds changed
  const activeIds = (plan?.running ?? []).map((r) => r.id).join(',')
  const prev = useRef(activeIds)
  useEffect(() => {
    if (prev.current && prev.current !== activeIds) void qc.invalidateQueries({ queryKey: ['intransit', 'qc'] })
    prev.current = activeIds
  }, [activeIds, qc])

  const build = async () => {
    if (!plan) return
    setStarting(true)
    try {
      const isToday = plan.date === plan.today
      const portals = isToday && fetchPortals && !!plan.portals?.robots.enabled
      await startQcReport(plan.date, isToday && fetchPortals)
      onNotice('ok', isToday ? (portals ? QC_TEXT.STARTED_TODAY_PORTALS : QC_TEXT.STARTED_TODAY) : QC_TEXT.STARTED_PAST(dayLabel(plan.date)))
      void qc.invalidateQueries({ queryKey: ['intransit', 'qc'] })
    } catch (err) {
      onNotice('warn', errText(err))
    } finally {
      setStarting(false)
    }
  }

  if (day.isError && !plan) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-[var(--radius)] border border-crit/30 bg-crit-soft px-4 py-3 text-[13px] text-crit">
        <span>{QC_TEXT.LOAD_FAILED}: {day.error.message}</span>
        <Button onClick={() => void day.refetch()}>Try again</Button>
      </div>
    )
  }
  if (!plan) return <div className="rounded-[var(--radius)] border border-line bg-surface px-4 py-10 text-center text-[13px] text-ink-600">Loading…</div>

  const current = plan.running.find((r) => r.asOf === plan.date) ?? plan.latestRun
  const earlier = (runs.data ?? []).filter((r) => r.id !== current?.id).slice(0, 10)
  const ribbon = plan.days.map((d) => ({ date: d.date, ofDate: 0, total: 0, report: d.run }))

  return (
    <div className={`space-y-5 ${day.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}`}>
      <DayRibbon days={ribbon} date={plan.date} today={plan.today} onPick={(d) => setDate(d)} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-[12.5px] text-ink-600">{QC_TEXT.INTRO}</p>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-3">
            {plan.date === plan.today && plan.portals?.robots.enabled && (
              <label className="flex items-center gap-2 text-[12.5px] text-ink-900">
                <input type="checkbox" checked={fetchPortals} onChange={(e) => setFetchPortals(e.target.checked)} className="accent-[var(--color-primary)]" />
                {QC_TEXT.FETCH_PORTALS}
              </label>
            )}
            <Button variant="primary" icon={<Play className="size-3.5" />} disabled={starting || plan.running.length > 0} onClick={() => void build()}>
              {plan.running.length ? QC_TEXT.BUILDING : `${QC_TEXT.BUILD_FOR} ${plan.date === plan.today ? 'today' : dayLabel(plan.date)}`}
            </Button>
          </div>
        )}
      </div>
      {current && <RunCard key={current.id} run={current} canEdit={canEdit} onNotice={onNotice} />}
      {plan.portals && plan.date === plan.today && <PortalsCard portals={plan.portals} canEdit={canEdit} onNotice={onNotice} />}
      <FilesCard files={plan.files} date={plan.date} canEdit={canEdit} onNotice={onNotice} />
      {earlier.length > 0 && (
        <Card>
          <SectionHeader title={QC_TEXT.EARLIER} />
          <table className="mt-3 w-full">
            <thead><tr><Th>Build</Th><Th>Day</Th><Th>Status</Th><Th>By</Th><Th right>{''}</Th></tr></thead>
            <tbody>
              {earlier.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <Td mono>{r.id}</Td>
                  <Td>{r.asOf ? dayLabel(r.asOf) : ''}</Td>
                  <Td><StatusBadge run={r} /></Td>
                  <Td>{r.createdBy?.name ?? ''}</Td>
                  <Td right>
                    <div className="flex justify-end gap-1">
                      {usedOf(r).length > 0 && <Button variant="ghost" icon={<FileText className="size-3.5" />} onClick={() => setFilesOf(r)}>{QC_TEXT.FILES_USED}{usedOf(r).some(isOld) ? ` (${usedOf(r).filter(isOld).length} old)` : ''}</Button>}
                      {r.hasReport && <Button variant="ghost" icon={<Download className="size-3.5" />} onClick={() => void downloadQcReport(r.id, r.asOf).catch((e: unknown) => onNotice('warn', errText(e)))}>Workbook</Button>}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {filesOf && <FilesUsedDialog run={filesOf} open onClose={() => setFilesOf(null)} />}
    </div>
  )
}
