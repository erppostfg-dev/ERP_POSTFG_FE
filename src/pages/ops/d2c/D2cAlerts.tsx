import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Copy, RefreshCw, Wrench } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { postVendorItemsRun, type D2cDupCase, type D2cSetupCheck, type D2cSkuNotInCatalog, type D2cVendorItems, type D2cVendorItemsPair } from '../../../api/d2cTransfers'
import { Button } from '../../../components/ui'
import { D2C_VENDOR_FIX_WAIT_MS } from '../../../constants/d2cTransfers'
import { PATHS } from '../../../constants/pages'
import { errorOf, fmtDateTime, num } from './format'
import { ALERTS_KEY, useAlerts } from './jobSummary'

/*
 * Alerts on the D2C page (2026-12-14, BE GET /d2c-transfers/alerts):
 *   red    a package with two live inward POs in Uniware (one made by the tool, one by hand): cancel one in Uniware.
 *          Unclear ones (the hand PO names only the reference and the transfer has several packages) are amber.
 *   amber  setup check: waiting packages that cannot get an inward PO until something is fixed in Masters.
 *          2026-12-15: "vendor code refused" is split from "products not in the supplier's list" (the tool adds those
 *          to the list in Uniware and makes the inward POs again; editors have Fix now for one pair).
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

const SKUS_SHOWN = 5
const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase()
const pairKey = (vendor: string, facility: string) => `${vendor}|${facility}`.toLowerCase()

/** What the supplier-list step last did for this pair, in plain words. */
function pairText(p: D2cVendorItemsPair, v: D2cVendorItems): string {
  switch (p.state) {
    case 'mapped': return `added ${num(p.mappedTotal)}, ${num(p.created)} inward POs made${p.stillFailed ? `, ${num(p.stillFailed)} still failed` : ''}`
    case 'would_map': return `would add ${num(p.missing.length)} (dry run${p.reason ? `: ${p.reason}` : ''})`
    case 'nothing_missing': return p.created ? `nothing missing, ${num(p.created)} inward POs made` : 'nothing missing in the list'
    case 'disabled_rows': return `${num(p.disabled.length)} switched off in Uniware: enable by hand (${p.disabled.slice(0, SKUS_SHOWN).join(', ')})`
    case 'capped': return `daily limit ${num(v.daily.cap)} reached${p.mappedTotal ? ` (added ${num(p.mappedTotal)})` : ''}`
    case 'catalog_unreadable': return `could not read the supplier list${p.reason ? `: ${p.reason}` : ''}`
    case 'not_allowed': return 'warehouse not in the automatic list'
    case 'stuck': return 'still refused after the fix'
    case 'error': return `failed${p.reason ? `: ${p.reason}` : ''}`
  }
}

function SkuRow({ x, p, v, editor, pending, onFix }: {
  x: D2cSkuNotInCatalog; p: D2cVendorItemsPair | undefined; v: D2cVendorItems | undefined; editor: boolean; pending: boolean
  onFix: (x: D2cSkuNotInCatalog, dryRun: boolean) => void
}) {
  const more = x.skus.length - SKUS_SHOWN
  return (
    <li>
      <span className="font-mono">{x.vendor} @ {x.facility}</span>: {num(x.packages)} packages, {num(x.transfers)} transfers{x.oldest && `, oldest ${fmtDateTime(x.oldest)}`}
      {x.skus.length > 0 && <> · <span className="font-mono">{x.skus.slice(0, SKUS_SHOWN).join(', ')}</span>{more > 0 && ` +${num(more)} more`}</>}
      {p && v && <span className="text-ink-500"> · {pairText(p, v)}{p.errors.length > 0 && `, ${num(p.errors.length)} refused by Uniware`}{p.checkedAt && ` (${fmtDateTime(p.checkedAt)})`}</span>}
      {editor && v && (
        <span className="ml-2 inline-block align-middle">
          <Button icon={<RefreshCw className={`size-3.5 ${pending ? 'animate-spin' : ''}`} />} disabled={pending} onClick={() => onFix(x, !v.live)}>
            {v.live ? 'Fix now' : 'Check now (dry run)'}
          </Button>
        </span>
      )}
    </li>
  )
}

function SetupBox({ s, capped, v, editor, started, onFix, note }: {
  s: D2cSetupCheck; capped: boolean; v: D2cVendorItems | undefined; editor: boolean
  started: Record<string, number>; onFix: (x: D2cSkuNotInCatalog, dryRun: boolean) => void; note: string | null
}) {
  const sku = s.skuNotInCatalog ?? { items: [], total: 0 }
  const total = s.noReceiving.total + s.missingCity.total + s.missingVendor.total + s.vendorRefused.total + sku.total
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
      <Group title={<>Supplier code refused at the warehouse: fix it in {fix(PATHS.TRANSFER_ROUTES, 'Masters > Transfer routes')} or add the supplier in Uniware by hand</>}
        total={s.vendorRefused.total} shown={s.vendorRefused.items.length}>
        {s.vendorRefused.items.map((x) => (
          <li key={`${x.sender ?? ''}|${x.receiving}|${x.vendor ?? ''}`}>
            <span className="font-mono">{x.sender ?? '—'} → {x.receiving}</span>
            {x.vendor && <>, <span className="font-mono">{x.vendor}{x.facility && ` @ ${x.facility}`}</span></>}: {num(x.packages)} packages
            {x.hint ? <span className="font-semibold"> · {x.hint}</span> : x.error && <span className="text-ink-500"> · {x.error}</span>}
          </li>
        ))}
      </Group>
      <Group title={<>Products not in the supplier's list in Uniware: the tool adds them and makes the inward POs again{v && !v.live && ' (dry run on this server)'}</>}
        total={sku.total} shown={sku.items.length}>
        {sku.items.map((x) => {
          const k = pairKey(x.vendor, x.facility)
          const p = v?.pairs.find((q) => same(q.vendor, x.vendor) && same(q.facility, x.facility))
          const t = started[k]
          const pending = t !== undefined && Date.now() - t < D2C_VENDOR_FIX_WAIT_MS && !(p?.checkedAt && Date.parse(p.checkedAt) >= t)
          return <SkuRow key={k} x={x} p={p} v={v} editor={editor} pending={pending} onFix={onFix} />
        })}
      </Group>
      {sku.total > 0 && v && (
        <div className="text-ink-500">Today {num(v.daily.calls)} of {num(v.daily.cap)} products added.{note && <span className="text-crit"> {note}</span>}</div>
      )}
      {capped && <div className="text-ink-500">Only the oldest 2,000 waiting packages were checked.</div>}
    </div>
  )
}

/** The two alert boxes above the Automation strip; a transfer click opens its drawer. */
export function D2cAlerts({ editor, onOpen }: { editor: boolean; onOpen: (uid: string) => void }) {
  const qc = useQueryClient()
  // Fix now presses waiting for their result (pair key -> when pressed); the alerts are re-read faster meanwhile
  const [started, setStarted] = useState<Record<string, number>>({})
  const [note, setNote] = useState<string | null>(null)
  const waiting = Object.values(started).some((t) => Date.now() - t < D2C_VENDOR_FIX_WAIT_MS)
  const a = useAlerts(waiting).data

  const onFix = async (x: D2cSkuNotInCatalog, dryRun: boolean) => {
    const k = pairKey(x.vendor, x.facility)
    setNote(null)
    setStarted((m) => ({ ...m, [k]: Date.now() }))
    try {
      await postVendorItemsRun(x.vendor, x.facility, dryRun)
      void qc.invalidateQueries({ queryKey: ALERTS_KEY })
    } catch (e) {
      setStarted((m) => Object.fromEntries(Object.entries(m).filter(([key]) => key !== k)))
      setNote(errorOf(e).message)
    }
  }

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
      <SetupBox s={a.setup} capped={!!a.capped} v={a.vendorItems} editor={editor} started={started} onFix={(x, dry) => void onFix(x, dry)} note={note} />
    </>
  )
}
