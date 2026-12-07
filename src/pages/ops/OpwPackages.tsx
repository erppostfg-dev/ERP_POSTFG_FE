import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Circle, ExternalLink, Info } from 'lucide-react'
import { getOpwPackages, type OpwPack } from '../../api/poWorking'
import { Badge } from '../../components/ui'
import { OPW_PACK_STAGE, OPW_PACK_TEXT as T } from '../../constants/poWorking'
import { errorText } from '../../lib/friendlyError'

/*
 * Open PO Working step 9 (2026-12-07, option A = READ ONLY): the PO drawer's Packages section. Picklists and shipping
 * packages are made in Uniware by the warehouse; this shows what the PO Uniware sync read (GET
 * /po-working/packages/pos/:uid): stage, each package with its status, courier, AWB, invoice and the Logistics checklist.
 */

const when = (t: string | null) => (t ? new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')
const fmtShort = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '—')
const STEP_TONE: Record<string, 'ok' | 'info' | 'primary' | 'neutral' | 'warn'> = { Picking: 'warn', Packed: 'info', RTS: 'primary', Dispatched: 'ok' }

export function StageBadge({ pack }: { pack: OpwPack | undefined }) {
  if (!pack) return <span className="text-ink-400">—</span>
  const s = OPW_PACK_STAGE[pack.stage]
  return (
    <span className="inline-flex items-center gap-1.5" title={s?.help}>
      <Badge tone={s?.tone ?? 'neutral'}>{s?.label ?? pack.stage}</Badge>
      {pack.packages > 0 && <span className="tnum text-[11px] text-ink-400">{pack.rtsPackages}/{pack.packages} RTS</span>}
    </span>
  )
}

export function PackagesPanel({ uid, pack, pickListNo }: { uid: number; pack: OpwPack | undefined; pickListNo: string | null }) {
  const q = useQuery({ queryKey: ['po-working', 'packages', uid], queryFn: ({ signal }) => getOpwPackages(uid, signal) })
  const st = q.data?.state
  const check = (ok: boolean, label: string) => (
    <div className="flex items-center gap-2">{ok ? <CheckCircle2 className="size-4 text-ok" /> : <Circle className="size-4 text-ink-400" />}<span className={ok ? 'text-ink-900' : 'text-ink-600'}>{label}</span></div>
  )
  return (
    <div className="space-y-3 text-[12.5px]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <StageBadge pack={pack} />
        {pickListNo && <span className="text-ink-600">Pick List No <span className="font-mono">{pickListNo}</span></span>}
        {st && <span className="text-ink-600">Sale order <span className="font-mono">{st.soCode}</span>{st.soStatus ? ` · ${st.soStatus}` : ''}</span>}
        <span className="ml-auto text-[11.5px] text-ink-400">
          {q.data?.syncAt ? T.SYNC_AT(when(q.data.syncAt)) : ''}{st?.changedAt ? ` · ${T.CHANGED_AT(when(st.changedAt))}` : ''}
        </span>
      </div>
      <div className="flex items-start gap-1.5 text-[11.5px] text-ink-400"><Info className="mt-0.5 size-3.5 shrink-0" />{T.NOTE}</div>
      {q.error && <div className="text-crit">{errorText(q.error)}</div>}
      {q.isPending ? <div className="text-ink-600">Loading…</div> : !st ? <div className="text-ink-400">{T.NO_SYNC}</div> : (
        <>
          {st.packages.length === 0 ? <div className="text-ink-400">{T.NO_PACKAGES}</div> : (
            <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line">
              {st.packages.map((p) => (
                <div key={p.code} className="flex items-center gap-3 px-3 py-2">
                  <span className="font-mono">{p.code}</span>
                  <span className="ml-auto"><Badge tone={p.status === 'CANCELLED' ? 'crit' : STEP_TONE[p.step ?? ''] ?? 'neutral'}>{p.status}</Badge></span>
                </div>
              ))}
            </div>
          )}
          {st.packagesCut && <div className="text-[12px] text-warn">{T.CUT}</div>}
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-[var(--radius-card)] bg-canvas p-3 sm:grid-cols-4">
            <Fact label="Courier">{st.couriers ?? '—'}</Fact>
            <Fact label="AWB"><span className="font-mono">{st.awbs ?? '—'}</span></Fact>
            <Fact label="Invoice">{st.invoices ?? '—'}{st.invoiceDate ? <span className="text-ink-400"> · {fmtShort(st.invoiceDate)}</span> : null}</Fact>
            <Fact label="Dispatched / delivered">{fmtShort(st.dispatchDate)} / {fmtShort(st.deliveredDate)}</Fact>
            <Fact label="Qty ordered / dispatched / cancelled"><span className="tnum">{st.qtyOrdered} / {st.qtyDispatched} / {st.qtyCancelled}</span></Fact>
            <Fact label="First seen RTS">{when(st.rtsSeenAt)}</Fact>
            {st.trackingLink && <Fact label="Tracking"><a href={st.trackingLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Open <ExternalLink className="size-3" /></a></Fact>}
          </div>
        </>
      )}
      {pack && (
        <div className="space-y-1.5 rounded-[var(--radius-card)] border border-line p-3">
          {check(pack.allSent, T.CHECK_SENT)}
          {check(pack.allRts, T.CHECK_RTS)}
          <div className={`pt-1 text-[12px] font-semibold ${pack.ready ? 'text-ok' : 'text-ink-600'}`}>{pack.ready ? T.READY : T.NOT_READY}</div>
        </div>
      )}
    </div>
  )
}

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><div className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">{label}</div><div className="mt-0.5 text-ink-900">{children}</div></div>
)
