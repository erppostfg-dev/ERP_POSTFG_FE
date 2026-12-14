import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Copy, Wrench } from 'lucide-react'
import type { D2cDupCase, D2cSetupCheck } from '../../../api/d2cTransfers'
import { PATHS } from '../../../constants/pages'
import { fmtDateTime, num } from './format'
import { useAlerts } from './jobSummary'

/*
 * Alerts on the D2C page (2026-12-14, BE GET /d2c-transfers/alerts):
 *   red    a package with two live inward POs in Uniware (one made by the tool, one by hand): cancel one in Uniware.
 *          Unclear ones (the hand PO names only the reference and the transfer has several packages) are amber.
 *   amber  setup check: waiting packages that cannot get an inward PO until something is fixed in Masters.
 * Nothing is shown when both are empty.
 */

const fix = (to: string, label: string) => <Link to={to} className="font-medium underline hover:no-underline">{label}</Link>

function Group({ title, total, shown, children }: { title: ReactNode; total: number; shown: number; children: ReactNode }) {
  if (!total) return null
  return (
    <div className="space-y-0.5">
      <div className="font-semibold">{title}</div>
      <ul className="list-disc pl-5 text-ink-700">{children}</ul>
      {total > shown && <div className="pl-5 text-ink-500">and {num(total - shown)} more</div>}
    </div>
  )
}

function DupRow({ c, onOpen }: { c: D2cDupCase; onOpen: (uid: string) => void }) {
  return (
    <li className={`flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-3 py-1.5 ${c.ambiguous ? 'bg-warn-soft text-warn' : ''}`}>
      <button type="button" onClick={() => onOpen(c.uid)} className="font-mono font-semibold text-primary hover:underline">{c.transferCode}</button>
      <span>invoice <span className="font-mono">{c.invoiceNo ?? '—'}</span></span>
      <span>package <span className="font-mono">{c.packageCode}</span></span>
      <span>made by the tool <span className="font-mono">{c.ownCode}</span></span>
      <span>made by hand <span className="font-mono">{c.handCode}</span>{c.handStatus && ` (${c.handStatus})`}</span>
      <span>at <span className="font-mono">{c.receiving}</span></span>
      <span className="text-ink-500">seen {fmtDateTime(c.firstSeenAt)}</span>
      {c.ambiguous && <span className="font-semibold">matched by Reference ID only: check which package this PO covers</span>}
    </li>
  )
}

function SetupBox({ s, capped }: { s: D2cSetupCheck; capped: boolean }) {
  const total = s.noReceiving.total + s.missingCity.total + s.missingVendor.total + s.vendorRefused.total
  if (!total) return null
  return (
    <div role="status" className="space-y-2 rounded-[var(--radius)] border border-warn/30 bg-warn-soft px-3 py-2 text-[12.5px] text-warn">
      <div className="flex items-center gap-2 font-semibold">
        <Wrench className="size-4 shrink-0" />Setup check: {num(total)} to fix before these packages can get an inward PO
      </div>
      <Group title={<>No receiving warehouse on the channel location: set it in {fix(PATHS.CHANNEL_LOCATIONS, 'Masters > Channel locations')}</>} total={s.noReceiving.total} shown={s.noReceiving.items.length}>
        {s.noReceiving.items.map((x) => (
          <li key={`${x.channel ?? ''}|${x.location ?? ''}`}>
            <span className="font-mono">{x.channel ?? '—'} / {x.location ?? '—'}</span>: {num(x.packages)} packages, {num(x.transfers)} transfers{x.oldest && `, oldest ${fmtDateTime(x.oldest)}`}
          </li>
        ))}
      </Group>
      <Group title={<>Warehouse with no city: fill it in {fix(PATHS.WAREHOUSES, 'Masters > Warehouses')}</>} total={s.missingCity.total} shown={s.missingCity.items.length}>
        {s.missingCity.items.map((x) => (
          <li key={`${x.code}|${x.role}`}><span className="font-mono">{x.code}</span> ({x.role === 'sender' ? 'sends' : 'receives'}): {num(x.packages)} packages</li>
        ))}
      </Group>
      <Group title={<>No vendor code on the transfer route: fill it in {fix(PATHS.TRANSFER_ROUTES, 'Masters > Transfer routes')} (the inward PO is then made at the next sync)</>}
        total={s.missingVendor.total} shown={s.missingVendor.items.length}>
        {s.missingVendor.items.map((x) => (
          <li key={`${x.sender ?? ''}|${x.receiving}|${x.routeId ?? ''}`}>
            <span className="font-mono">{x.sender ?? '—'} → {x.receiving}</span>: {x.why} · {num(x.packages)} packages, {num(x.transfers)} transfers{x.oldest && `, oldest ${fmtDateTime(x.oldest)}`}
          </li>
        ))}
      </Group>
      <Group title={<>Uniware refused the vendor code: check it in {fix(PATHS.TRANSFER_ROUTES, 'Masters > Transfer routes')}</>} total={s.vendorRefused.total} shown={s.vendorRefused.items.length}>
        {s.vendorRefused.items.map((x) => (
          <li key={`${x.sender ?? ''}|${x.receiving}`}>
            <span className="font-mono">{x.sender ?? '—'} → {x.receiving}</span>: {num(x.packages)} packages{x.error && <span className="text-ink-500"> · {x.error}</span>}
          </li>
        ))}
      </Group>
      {capped && <div className="text-ink-500">Only the oldest 2,000 waiting packages were checked.</div>}
    </div>
  )
}

/** The two alert boxes above the Automation strip; a transfer click opens its drawer. */
export function D2cAlerts({ onOpen }: { onOpen: (uid: string) => void }) {
  const a = useAlerts().data
  if (!a) return null
  const dups = a.duplicates
  const clear = dups.filter((c) => !c.ambiguous).length
  return (
    <>
      {dups.length > 0 && (
        <div role="alert" className="overflow-hidden rounded-[var(--radius)] border border-crit/30 bg-crit-soft text-[12.5px] text-crit">
          <div className="flex flex-wrap items-center gap-2 px-3 py-2">
            <Copy className="size-4 shrink-0" />
            <span className="flex-1 font-semibold">Two live inward POs for one package: cancel one in Uniware</span>
            <span className="text-ink-600">{num(clear)} sure{dups.length > clear ? ` · ${num(dups.length - clear)} to check` : ''}</span>
          </div>
          <ul className="max-h-60 divide-y divide-crit/15 overflow-auto border-t border-crit/20 bg-surface text-ink-700">
            {dups.map((c) => <DupRow key={c.key} c={c} onOpen={onOpen} />)}
          </ul>
        </div>
      )}
      <SetupBox s={a.setup} capped={!!a.capped} />
    </>
  )
}
