import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Badge, Button, Modal } from '../../../components/ui'
import { D2cOpenSaleEntry, runOpenSaleMail } from '../../../api/d2cTransfers'
import { D2C_KEY } from '../../../lib/liveTransfers'
import { PriorityBadge } from './bits'
import { errorOf, fmtDateTime, num } from './format'
import { OPEN_SALE_KEY, OPEN_SALE_STATUS_TEXT as STATUS_TEXT, useOpenSaleRecord } from './jobSummary'

/*
 * The Open Sale SKU Transfer mail (2026-12-09, BE open-sale/): a pill in the D2C header with the last mail's result
 * (drafts made / dry run / not used) and a dialog with what each recent mail did: drafts (click to open), skipped
 * lines and why, MWH notes, earlier drafts replaced or kept. Editors can Check mail now; drafts are written only on
 * prod with D2C_OPEN_SALE_MAIL_LIVE=true, anywhere else it is a dry run (badge).
 */


const TONE: Record<D2cOpenSaleEntry['status'], 'ok' | 'warn' | 'crit' | 'neutral' | 'info'> = {
  applied: 'ok', dry_run: 'info', refused: 'crit', duplicate_file: 'neutral', older: 'neutral', older_report: 'warn', failed: 'crit',
}

function Entry({ e, onOpen }: { e: D2cOpenSaleEntry; onOpen: (uid: string) => void }) {
  const c = e.counts
  return (
    <div className="space-y-2 rounded-[var(--radius)] border border-line p-3 text-[12.5px]">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={TONE[e.status]}>{STATUS_TEXT[e.status]}</Badge>
        <span className="font-semibold">{e.upTo ? `up to ${e.upTo}` : 'no date'}</span>
        <span className="text-ink-500">received {fmtDateTime(e.receivedAt)} from {e.from}</span>
        {e.fileName && <span className="text-ink-500">{e.fileName}</span>}
      </div>
      {e.reason && <div className="text-ink-600">{e.reason}</div>}
      {c && <div className="text-ink-600">{c.transfers} draft(s), {c.units} units · {c.linesSkipped} line(s) skipped · {c.cancelled} earlier replaced · {c.kept} kept</div>}
      {e.transfers.length > 0 && (
        <table className="w-full text-left text-[12px] [&_td]:px-2 [&_td]:py-1 [&_th]:px-2 [&_th]:py-1 [&_th]:font-medium">
          <thead className="text-ink-500"><tr><th>Transfer</th><th>Reference</th><th>From → To</th><th>Remark</th><th className="text-right">SKUs</th><th className="text-right">Units</th><th className="!pl-4">Priority</th></tr></thead>
          <tbody>
            {e.transfers.map((t) => (
              <tr key={`${t.reference}-${t.remark}`} className="border-t border-line">
                <td>{t.uid ? <button type="button" className="text-primary hover:underline" onClick={() => onOpen(t.uid as string)}>{t.code}</button> : <span className="text-ink-500">(would make)</span>}</td>
                <td className="font-mono">{t.reference}</td>
                <td>{t.sender} → {t.location}</td>
                <td>{t.remark || '—'}</td>
                <td className="text-right tabular-nums">{num(t.lines)}</td>
                <td className="text-right tabular-nums">{num(t.units)}</td>
                <td className="!pl-4"><PriorityBadge p={t.priority} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {e.problems.length > 0 && (
        <details><summary className="cursor-pointer text-crit">{e.problems.length} skipped line(s)</summary>
          <ul className="mt-1 list-disc pl-5">{e.problems.map((p) => <li key={`${p.row}-${p.sku}`}>Row {p.row} {p.sku} ({p.sender} → {p.location}): {p.message}</li>)}</ul>
        </details>
      )}
      {e.notes.length > 0 && (
        <details><summary className="cursor-pointer">{e.notes.length} "MWH to close first" note(s)</summary>
          <ul className="mt-1 list-disc pl-5">{e.notes.map((n) => <li key={`${n.row}-${n.sku}`}>{n.sku} ({n.location}): {n.note}</li>)}</ul>
        </details>
      )}
      {(e.cancelled.length > 0 || e.kept.length > 0) && (
        <div className="text-ink-600">
          {e.cancelled.map((x) => <div key={x.code}>{x.code}: replaced by {x.replacedBy}</div>)}
          {e.kept.map((x) => <div key={x.code}>{x.code}: kept ({x.why})</div>)}
        </div>
      )}
    </div>
  )
}

/** The dialog; opened from the Automation menu. */
export function OpenSaleMail({ editor, onOpen, open, onClose }: { editor: boolean; onOpen: (uid: string) => void; open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const r = useOpenSaleRecord().data
  const dry = r?.mode.mode === 'dry_run'
  const setOpen = (v: boolean) => { if (!v) onClose() }

  const run = async (dryRun: boolean) => {
    setBusy(true)
    setNote(null)
    try {
      const out = await runOpenSaleMail(dryRun)
      qc.setQueryData(OPEN_SALE_KEY, out.record)
      void qc.invalidateQueries({ queryKey: [D2C_KEY], predicate: (q) => q.queryKey[1] !== 'open-sale-mail' })
    } catch (e) {
      setNote(errorOf(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Modal open={open} onClose={() => setOpen(false)} wide title="Open Sale SKU Transfer mail"
        sub={dry ? `Dry run on this server (${r?.mode.reason ?? ''}): nothing is saved.` : 'Each new mail becomes one draft per From + To + Remark. Press Create SO on the drafts to send them.'}
        footer={editor ? (
          <div className="flex flex-wrap items-center gap-2">
            {note && <span className="text-[12px] text-crit">{note}</span>}
            <Button disabled={busy} onClick={() => void run(true)}>Dry run</Button>
            <Button variant="primary" disabled={busy} onClick={() => void run(false)}>Check mail now</Button>
          </div>
        ) : undefined}>
        <div className="space-y-3">
          {r?.lastError && <div className="text-[12.5px] text-crit">Last error: {r.lastError}</div>}
          {!r?.mails.length && <div className="text-[12.5px] text-ink-500">No Open Sale mail looked at yet.</div>}
          {r?.mails.map((e) => <Entry key={`${e.gmailId}-${e.at}`} e={e} onOpen={(uid) => { setOpen(false); onOpen(uid) }} />)}
          {!!r?.ignored.length && <div className="text-[12px] text-ink-500">Ignored (sender not trusted): {r.ignored.map((x) => x.from).join(', ')}</div>}
        </div>
      </Modal>
    </>
  )
}
