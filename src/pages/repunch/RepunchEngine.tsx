import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { Play, ShieldCheck } from 'lucide-react'
import { Badge, Button, Card, Modal, PageTitle } from '../../components/ui'
import { ErrorNote } from '../../components/ErrorNote'
import { getEngineConfig, postPreflight, postRun, type PreflightAnswer, type PreflightRow } from '../../api/d2cRepunch'
import { REPUNCH_ENGINE_UI as U, REPUNCH_PAGES, REPUNCH_STALE_MS, REPUNCH_VERDICT_LABEL } from '../../constants/d2cRepunch'
import { PATHS } from '../../constants/pages'
import { count } from '../analytics/format'
import { Label, Loading } from '../analytics/shared'

/*
 * D2C Repunching > D2C Repunch Engine (2026-12-17, port of his Precheck + Repunch). Paste CODE + list date, pick a reason,
 * Run checks (reads Uniware, creates nothing) -> every code with its verdict; Repunch = only the ones that passed, after
 * a confirm, with the checks' ticket (the server refuses any other list). While the create switch is off the button stays
 * off and says why.
 */

const input = 'w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12.5px] text-ink-900 outline-none focus:border-primary'
const tone = (v: string) => (v === 'WILL_PUNCH' ? 'ok' : v === 'FAILED' || v === 'BLOCKED_WAF' ? 'crit' : v === 'SKIPPED_BAD_DATE' ? 'warn' : 'neutral')

export default function RepunchEngine() {
  const page = REPUNCH_PAGES.ENGINE
  const nav = useNavigate()
  const cfg = useQuery({ staleTime: REPUNCH_STALE_MS, queryKey: ['d2c-repunch', 'engine-config'], queryFn: ({ signal }) => getEngineConfig(signal) })
  const [pairs, setPairs] = useState('')
  const [listDate, setListDate] = useState('')
  const [reason, setReason] = useState('')
  const [answer, setAnswer] = useState<{ body: { pairs: string; listDate: string; reason: string }; data: PreflightAnswer } | null>(null)
  const [confirm, setConfirm] = useState(false)
  const check = useMutation({
    mutationFn: (b: { pairs: string; listDate: string; reason: string }) => postPreflight({ ...b, listDate: b.listDate || undefined }).then((data) => ({ body: b, data })),
    onSuccess: setAnswer,
  })
  const punch = useMutation({
    mutationFn: () => {
      if (!answer?.data.ticket) throw new Error('no ticket')
      const lines = answer.data.results.filter((r) => r.willPunch).map((r) => r.code)
      // The exact list the checks approved, with each code's own line from the paste (its date).
      const byCode = new Map(answer.body.pairs.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean).map((l) => [l.split(/[\t,;]+|\s+/)[0], l]))
      return postRun({ pairs: lines.map((c) => byCode.get(c) ?? c).join('\n'), listDate: answer.body.listDate || undefined, reason: answer.body.reason, ticket: answer.data.ticket })
    },
    onSuccess: () => { setConfirm(false); void nav(PATHS.REPUNCH_RUNS) },
  })

  const lineCount = useMemo(() => pairs.split(/[\r\n]+/).filter((l) => l.trim()).length, [pairs])
  const groups = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of answer?.data.results ?? []) m.set(r.verdict, (m.get(r.verdict) ?? 0) + 1)
    return [...m].sort((a, b) => b[1] - a[1])
  }, [answer])
  const c = cfg.data
  const stale = answer && (answer.body.pairs !== pairs || answer.body.listDate !== listDate || answer.body.reason !== reason)
  const eligible = answer?.data.eligible.length ?? 0
  const canPunch = !!c?.createEnabled && !!answer?.data.ticket && !stale && eligible > 0

  return (
    <div className="space-y-4">
      <PageTitle title={page.title} sub={page.sub} right={c && <Badge tone={c.createEnabled ? 'ok' : 'warn'}>{c.createEnabled ? 'Create ON' : 'Create OFF'}</Badge>} />
      {cfg.error ? <ErrorNote error={cfg.error} /> : !c ? <Loading /> : (
        <>
          {!c.uniwareLoginSet && <Card className="border-warn p-3 text-[12.5px] text-warn">{U.NO_LOGIN}</Card>}
          {!c.createEnabled && <Card className="p-3 text-[12.5px] text-ink-500">{U.CREATE_OFF}</Card>}
          <Card className="grid gap-4 p-4 lg:grid-cols-[1fr_280px]">
            <div>
              <Label>Orders ({count(lineCount)} line{lineCount === 1 ? '' : 's'}, at most {c.maxCodes})</Label>
              <textarea value={pairs} onChange={(e) => setPairs(e.target.value)} rows={10} spellCheck={false} placeholder={U.PASTE_HINT} className={`${input} font-mono`} />
            </div>
            <div className="space-y-3">
              <div>
                <Label>{U.SHARED_DATE}</Label>
                <input value={listDate} onChange={(e) => setListDate(e.target.value)} placeholder="DD-MM-YYYY" className={input} />
              </div>
              <div>
                <Label>{U.REASON}</Label>
                <input value={reason} onChange={(e) => setReason(e.target.value)} list="rp-reasons" maxLength={100} placeholder="e.g. Intransit_delay" className={input} />
                <datalist id="rp-reasons">{c.reasons.map((r) => <option key={r} value={r} />)}</datalist>
              </div>
              <div className="text-[11.5px] text-ink-400">Cooldown {c.cooldownDays} days · codes up to _{c.maxSuffix} · {U.CHECKS_NOTE(c.ticketMinutes)}</div>
              <Button variant="primary" icon={<ShieldCheck className="size-3.5" />} disabled={check.isPending || !lineCount || !c.uniwareLoginSet}
                onClick={() => check.mutate({ pairs, listDate, reason })}>{check.isPending ? U.CHECKING : U.CHECK}</Button>
            </div>
          </Card>
          {check.error && <ErrorNote error={check.error} />}
          {answer && (
            <Card className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                {groups.map(([v, n]) => <Badge key={v} tone={tone(v)}>{REPUNCH_VERDICT_LABEL[v] ?? v} · {n}</Badge>)}
                <span className="text-[11.5px] text-ink-400">{answer.data.settledLocally} answered from the night copy, {answer.data.hitApi} asked Uniware</span>
                <div className="ml-auto">
                  <Button variant="primary" icon={<Play className="size-3.5" />} disabled={!canPunch} onClick={() => setConfirm(true)}>{U.REPUNCH(eligible)}</Button>
                </div>
              </div>
              {stale && <div className="text-[12px] text-warn">The list, date or reason changed after the checks: run the checks again.</div>}
              {answer.data.dateErrors.map((e) => <div key={e} className="text-[12px] text-warn">{e}</div>)}
              {answer.data.refundCopyOnly && <div className="text-[11.5px] text-ink-400">{U.REFUND_NOTE}</div>}
              <ResultTable rows={answer.data.results} />
            </Card>
          )}
        </>
      )}
      <Modal open={confirm} onClose={() => setConfirm(false)} title={U.CONFIRM(eligible)} sub={`Reason: ${answer?.body.reason ?? ''}`}
        footer={<>
          <Button onClick={() => setConfirm(false)}>Cancel</Button>
          <Button variant="primary" disabled={punch.isPending} onClick={() => punch.mutate()}>{punch.isPending ? 'Starting…' : U.REPUNCH(eligible)}</Button>
        </>}>
        {punch.error ? <ErrorNote error={punch.error} /> : <div className="text-[12.5px] text-ink-700">{U.STARTED}</div>}
      </Modal>
    </div>
  )
}

function ResultTable({ rows }: { rows: PreflightRow[] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-line">
      <table className="w-full text-[12px]">
        <thead><tr className="text-left text-ink-400">{['Code', 'Result', 'Why', 'From → to', 'New code', 'Existing codes'].map((h) => <th key={h} className="whitespace-nowrap px-2 py-1.5 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.code} className="border-t border-line">
            <td className="whitespace-nowrap px-2 py-1.5 font-mono text-ink-900">{r.code}</td>
            <td className="whitespace-nowrap px-2 py-1.5"><Badge tone={tone(r.verdict)}>{REPUNCH_VERDICT_LABEL[r.verdict] ?? r.verdict}</Badge></td>
            <td className="px-2 py-1.5 text-ink-500">{r.detail ?? '—'}</td>
            <td className="whitespace-nowrap px-2 py-1.5 text-ink-700">{r.channelFrom ? `${r.channelFrom} → ${r.channelTo ?? '?'}` : '—'}</td>
            <td className="whitespace-nowrap px-2 py-1.5 font-mono text-ink-900">{r.nextSoCode ?? '—'}</td>
            <td className="px-2 py-1.5 font-mono text-ink-500">{r.existingCodes?.join(', ') || '—'}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}
