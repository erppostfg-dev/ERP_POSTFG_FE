import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button, Modal } from '../../../components/ui'
import { connectUniwareSession, type D2cUniwareSession } from '../../../api/d2cTransfers'
import { portalLogin, RobotLoginError } from '../../../lib/robotLogin'
import { errorOf, fmtDateTime } from './format'
import { SESSION_KEY, useDocs, useSession } from './jobSummary'

/*
 * Invoice PDFs onto inward POs (2026-12-09, BE uniware-docs/): a pill in the D2C header with the saved Uniware login
 * (connected / expired / none) and the last attach run; the dialog has Connect Uniware (any editor): the ERP Robot
 * Login extension (1.1.0+) hands this browser's pep.unicommerce.com login after the person confirms, the server
 * checks it with Uniware and keeps it encrypted. Uniware's Google login lasts about 10 h: connect once a day.
 */


const EXTENSION_MISSING = 'The ERP Robot Login extension (version 1.1.0 or later) is not installed in this Chrome: install it from extensions/erp-robot-login, then try again.'

/** How long each earlier login lasted (death or last OK use minus connect), newest first: "9 h 40 min". */
const livesText = (lives: D2cUniwareSession['lives']): string[] =>
  lives.flatMap((l) => {
    const end = l.staleSince ?? l.lastOkAt
    const ms = end ? Date.parse(end) - Date.parse(l.obtainedAt) : NaN
    if (!Number.isFinite(ms) || ms < 0) return []
    const min = Math.round(ms / 60_000)
    return [min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`]
  }).reverse()

/** The dialog; opened from the Automation menu. */
export function UniwareLogin({ editor, open, onClose }: { editor: boolean; open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ tone: 'ok' | 'crit'; text: string } | null>(null)
  const s = useSession().data
  const d = useDocs().data
  const run = d?.lastRun
  const setOpen = (v: boolean) => { if (!v) onClose() }

  const connect = async () => {
    setBusy(true)
    setNote(null)
    try {
      const login = await portalLogin('uniware')
      qc.setQueryData(SESSION_KEY, await connectUniwareSession(login.cookies))
      setNote({ tone: 'ok', text: 'Uniware login saved: invoice PDFs go on the inward POs at the next run.' })
    } catch (e) {
      if (e instanceof RobotLoginError) {
        if (e.reason !== 'cancelled') setNote({ tone: 'crit', text: e.reason === 'missing' ? EXTENSION_MISSING : e.message })
      } else setNote({ tone: 'crit', text: errorOf(e).message })
    } finally {
      setBusy(false)
    }
  }

  const expired = !!s?.connected && s.stale
  const lasted = livesText(s?.lives ?? [])
  const dry = d?.mode === 'dry_run'
  return (
    <>
      <Modal open={open} onClose={() => setOpen(false)} title="Invoice PDFs on inward POs"
        sub="The tool puts each invoice PDF on its inward PO in Uniware. For that it needs a Uniware login of the ERP's own Uniware user; it lasts about 10 hours, so press Connect Uniware once a day."
        footer={editor ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" disabled={busy || !!s?.unavailable} onClick={() => void connect()}>{busy ? 'Connecting…' : 'Connect Uniware'}</Button>
          </div>
        ) : undefined}>
        <div className="space-y-3 text-[12.5px]">
          {note && <div className={note.tone === 'ok' ? 'text-ok' : 'text-crit'}>{note.text}</div>}
          {s?.unavailable && <div className="text-crit">Connect is off on this server: {s.unavailable}</div>}
          <div>
            <div className="font-semibold">Uniware login</div>
            {!s?.connected ? <div className="text-ink-600">Not connected yet.</div> : (
              <div className={expired ? 'text-crit' : 'text-ink-600'}>
                {expired ? `Expired (since ${fmtDateTime(s.staleSince)}): press Connect Uniware.` : `Connected ${fmtDateTime(s.obtainedAt)} by ${s.obtainedBy ?? '-'}; last used ${fmtDateTime(s.lastOkAt)}.`}
              </div>
            )}
            {s?.lastPingAt && (
              <div className={s.lastPingError ? 'text-warn' : 'text-ink-500'}>Last check {fmtDateTime(s.lastPingAt)}{s.lastPingError ? ` · ${s.lastPingError}` : ''}</div>
            )}
            {!!lasted.length && <div className="text-ink-500">Recent logins lasted: {lasted.join(', ')}</div>}
            {editor && (
              <ol className="mt-1 list-decimal pl-5 text-ink-500">
                <li>In this Chrome, sign in at https://{s?.host ?? 'pep.unicommerce.com'} with the ERP's Uniware user.</li>
                <li>Press Connect Uniware and confirm in the extension's question.</li>
              </ol>
            )}
          </div>
          <div>
            <div className="font-semibold">Last run</div>
            {dry && <div className="text-ink-500">Dry run on this server ({d?.reason ?? ''}): nothing is uploaded.</div>}
            {!run ? <div className="text-ink-600">No run yet.</div> : (
              <div className="text-ink-600">
                {fmtDateTime(run.at)}: {run.attached} put on, {run.alreadyThere} already there, {run.errors} failed of {run.candidates}
                {run.stoppedBecause && <span className="text-crit"> · stopped: {run.stoppedBecause}</span>}
                {run.notes.length > 0 && <ul className="mt-1 list-disc pl-5">{run.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
              </div>
            )}
          </div>
          {!!d?.failing.length && (
            <div>
              <div className="font-semibold">Not put on yet</div>
              <ul className="list-disc pl-5">
                {d.failing.map((f) => (
                  <li key={f.invoiceId} className={f.gaveUp ? 'text-crit' : 'text-ink-600'}>
                    Invoice {f.invoiceId}: {f.error ?? '-'} ({f.tries} tries{f.gaveUp ? ', gave up: put it on by hand in Uniware' : f.nextAt ? `, next ${fmtDateTime(f.nextAt)}` : ''})
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Modal>
    </>
  )
}
