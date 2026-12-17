import { useState } from 'react'
import { Badge, Drawer, PillToggle, Td, Th } from '../../../../components/ui'
import type { DashTrendB2b, DashTrendB2c } from '../../../../api/intransit'
import { DASH_STOCK, DASH_TEXT, INTRANSIT_TEXT, type DashMetric } from '../../../../constants/intransit'
import { PA_TABLE_VIEWS, PA_TEXT, paCat, paStageColor, type PaTableView } from '../../../../constants/planningAnalytics'
import { byGroup, byLocation, bySku, byStock, rowsWhere, type KeyTotal, type SkuTotal, type Totals } from '../../../../lib/planningAnalytics'
import type { DashKind, DashRollup, DashSkuRow } from '../../../../lib/sheet35'
import { Donut } from '../../../analytics/Donut'
import { change, pctText, type Col } from '../../../analytics/format'
import { Table } from '../../../analytics/shared'
import { shortDay } from '../../intransit/shared'
import { fmtMetric, n, rs, total } from './format'
import { accent, Dot, Note } from './parts'

/*
 * Side panels of Planning Analytics (2026-12-16; the SKU part moved from the In-transit Dashboard's SKU drill):
 *   GroupDrawer  a mail row / brand / entity / channel: its figures (mail rows: vs the compared build), a ring by stock
 *                type (click = only that stock type), its SKUs, locations and stock types
 *   StockDrawer  a stock type: by mail row, its SKUs and locations
 *   SkuDrawer    every Sheet35(2) row of a SKU in both reports; rows not in the totals are grey
 * Only counted rows (= the mail's figures) in the first two.
 */

const kindLabel = (k: DashKind) => (k === 'b2c' ? PA_TEXT.B2C : PA_TEXT.B2B)
const stockLabel = (s: string) => (s === DASH_STOCK.SOH ? DASH_TEXT.SOH : s === DASH_STOCK.INTRANSIT ? DASH_TEXT.INTRANSIT : s)

const skuCols: Col<SkuTotal>[] = [
  { label: 'SKU', get: (r) => r.sku, kind: 'mono' },
  { label: 'Name', get: (r) => r.name },
  { label: 'Brand', get: (r) => r.brand },
  { label: 'Locations', get: (r) => r.places, kind: 'num' },
  { label: 'Units', get: (r) => r.units, kind: 'num' },
  { label: 'GMV', get: (r) => r.gmv, kind: 'money' },
  { label: 'COGS', get: (r) => r.cogs, kind: 'money' },
]
/** dotOf = the colour of a key (stock types: its stage colour), shown as a dot before it. */
const keyCols = (label: string, show: (k: string) => string = (k) => k, dotOf?: (k: string) => string): Col<KeyTotal>[] => [
  { label, get: (r) => show(r.key), render: dotOf ? (r) => <span className="inline-flex items-center gap-1.5"><Dot color={dotOf(r.key)} />{show(r.key)}</span> : undefined },
  { label: 'SKUs', get: (r) => r.skus, kind: 'num' },
  { label: 'Units', get: (r) => r.units, kind: 'num' },
  { label: 'GMV', get: (r) => r.gmv, kind: 'money' },
  { label: 'COGS', get: (r) => r.cogs, kind: 'money' },
]

function Stat({ label, now, before, fmt, vs }: { label: string; now: number | null; before: number | null; fmt: (v: number) => string; vs: string | null }) {
  const c = now !== null && before !== null ? change(now, before) : null
  return (
    <div className="rounded-md bg-alt px-3 py-2">
      <div className="text-[10.5px] text-ink-400">{label}</div>
      <div className="tnum text-[15px] font-semibold text-ink-900">{now === null ? '—' : fmt(now)}</div>
      {vs && now !== null && <div className={`tnum text-[10.5px] ${c === null ? 'text-ink-400' : c >= 0 ? 'text-ok' : 'text-crit'}`}>{pctText(c)} {vs}</div>}
    </div>
  )
}

type Tab = 'skus' | 'locations' | 'stocks'
const TABS: { key: Tab; label: string }[] = [{ key: 'skus', label: PA_TEXT.SKUS }, { key: 'locations', label: PA_TEXT.LOCATIONS }, { key: 'stocks', label: PA_TEXT.STOCK_TYPES }]

export function GroupDrawer({ kind, dim, value, roll, stored, point, compareDay, metric, onSku, onClose }: {
  kind: DashKind; dim: Exclude<PaTableView, 'sku'>; value: string; roll: DashRollup | undefined
  /** The mail row's stored figures (dim = group). */
  stored: Totals | null
  point: DashTrendB2c | DashTrendB2b | null; compareDay: string | null; metric: DashMetric
  onSku: (sku: string) => void; onClose: () => void
}) {
  const [tab, setTab] = useState<Tab>('skus')
  const [stock, setStock] = useState<string | null>(null)
  const all = roll ? rowsWhere(roll, { dim, key: value }) : []
  const rows = stock ? all.filter((r) => r.stock === stock) : all
  const mine: Totals | null = stored ?? (roll ? { units: total(all, (r) => r.units), gmv: total(all, (r) => r.gmv), cogs: total(all, (r) => r.cogs) } : null)
  const before: Totals | null = dim !== 'group' || !point ? null
    : ('byWh' in point ? point.byWh.find((r) => r.wh === value) : point.byChannel.find((r) => r.channel === value)) ?? { units: 0, gmv: 0, cogs: 0 }
  const vs = before && compareDay ? `vs ${shortDay(compareDay)}` : null
  const dimLabel = PA_TABLE_VIEWS[kind].find((o) => o.key === dim)?.label.replace(/^By /, '') ?? dim
  const ring = byStock(all).map((s) => ({ key: s.key, label: stockLabel(s.key), value: s[metric], fill: paStageColor(s.key) }))
  const file = (what: string) => `In-transit ${kind.toUpperCase()} ${value} ${what}`
  return (
    <Drawer open onClose={onClose} wide title={value} sub={`${kindLabel(kind)} · ${dimLabel}`}>
      <div className="space-y-4">
        <div className="grid gap-4 rounded-lg border border-line p-4 md:grid-cols-[minmax(0,1fr)_200px]">
          <div className="min-w-0">
            <div className="mb-2 text-[12.5px] font-semibold text-ink-900">{PA_TEXT.STOCK_TYPES} <span className="font-normal text-ink-400">· click a part to see only it</span></div>
            {roll ? <Donut slices={ring} format={(v) => fmtMetric(metric, v, true)} center={fmtMetric(metric, mine?.[metric] ?? 0, true)} centerSub={metric === 'units' ? 'units' : metric.toUpperCase()}
              onPick={(s) => { setStock(s.key); setTab('skus') }} empty={PA_TEXT.NONE_ROWS} /> : <Note>{PA_TEXT.NEEDS_ROLL}</Note>}
          </div>
          <div className="grid grid-cols-3 gap-2 self-start md:grid-cols-1">
            <Stat label="Units" now={mine?.units ?? null} before={before?.units ?? null} fmt={n} vs={vs} />
            <Stat label="GMV" now={mine?.gmv ?? null} before={before?.gmv ?? null} fmt={(v) => fmtMetric('gmv', v, true)} vs={vs} />
            <Stat label="COGS" now={mine?.cogs ?? null} before={before?.cogs ?? null} fmt={(v) => fmtMetric('cogs', v, true)} vs={vs} />
          </div>
        </div>
        {roll && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <PillToggle value={tab} onChange={setTab} options={TABS} />
              {stock && (
                <button type="button" onClick={() => setStock(null)} className="pa-chip h-auto py-1 text-[12px]" style={accent(paStageColor(stock))}>
                  {stockLabel(stock)}<span aria-hidden>✕</span>
                </button>
              )}
            </div>
            {tab === 'skus' && <Table key="skus" cols={skuCols} rows={bySku(rows)} rowKey={(r) => r.sku} onRowClick={(r) => onSku(r.sku)}
              searchOf={(r) => `${r.sku} ${r.name} ${r.brand}`} fileName={file('SKUs')} empty={PA_TEXT.NONE_ROWS} />}
            {tab === 'locations' && <Table key="loc" cols={keyCols('Location')} rows={byLocation(rows)} rowKey={(r) => r.key} searchOf={(r) => r.key}
              fileName={file('locations')} empty={PA_TEXT.NONE_ROWS} />}
            {tab === 'stocks' && <Table key="stock" cols={keyCols('Stock type', stockLabel, paStageColor)} rows={byStock(rows)} rowKey={(r) => r.key} searchOf={(r) => r.key}
              fileName={file('stock types')} empty={PA_TEXT.NONE_ROWS} />}
          </>
        )}
      </div>
    </Drawer>
  )
}

export function StockDrawer({ kind, stock, roll, metric, onGroup, onSku, onClose }: {
  kind: DashKind; stock: string; roll: DashRollup; metric: DashMetric; onGroup: (key: string) => void; onSku: (sku: string) => void; onClose: () => void
}) {
  const [tab, setTab] = useState<'skus' | 'locations'>('skus')
  const rows = rowsWhere(roll, { dim: 'stock', key: stock })
  const groups = byGroup(rows, kind)
  const sum = total(rows, (r) => r[metric])
  const file = (what: string) => `In-transit ${kind.toUpperCase()} ${stock} ${what}`
  return (
    <Drawer open onClose={onClose} wide title={stockLabel(stock)} sub={`${kindLabel(kind)} · stock type`}>
      <div className="space-y-4">
        <div className="rounded-lg border border-line p-4">
          <div className="mb-2 text-[12.5px] font-semibold text-ink-900">{kind === 'b2c' ? 'Which WH rows' : 'Which channels'} <span className="font-normal text-ink-400">· click to open</span></div>
          <Donut slices={groups.map((g, i) => ({ key: g.key, label: g.key, value: g[metric], fill: paCat(i) }))} format={(v) => fmtMetric(metric, v, true)} center={fmtMetric(metric, sum, true)}
            centerSub={metric === 'units' ? 'units' : metric.toUpperCase()} onPick={(s) => onGroup(s.key)} empty={PA_TEXT.NONE_ROWS} />
        </div>
        <PillToggle value={tab} onChange={setTab} options={[{ key: 'skus' as const, label: PA_TEXT.SKUS }, { key: 'locations' as const, label: PA_TEXT.LOCATIONS }]} />
        {tab === 'skus' ? <Table key="skus" cols={skuCols} rows={bySku(rows)} rowKey={(r) => r.sku} onRowClick={(r) => onSku(r.sku)}
          searchOf={(r) => `${r.sku} ${r.name} ${r.brand}`} fileName={file('SKUs')} empty={PA_TEXT.NONE_ROWS} />
          : <Table key="loc" cols={keyCols('Location')} rows={byLocation(rows)} rowKey={(r) => r.key} searchOf={(r) => r.key} fileName={file('locations')} empty={PA_TEXT.NONE_ROWS} />}
      </div>
    </Drawer>
  )
}

type SkuLine = DashSkuRow & { kind: DashKind }

export function SkuDrawer({ sku, rolls, onClose }: { sku: string; rolls: DashRollup[]; onClose: () => void }) {
  const lines: SkuLine[] = rolls.flatMap((roll) => roll.skus.filter((r) => r.sku === sku).map((r) => ({ ...r, kind: roll.kind })))
    .sort((a, b) => a.kind.localeCompare(b.kind) || Number(b.state === 'counted') - Number(a.state === 'counted') || b.units - a.units)
  const counted = lines.filter((r) => r.state === 'counted')
  const name = lines.find((r) => r.name)?.name ?? ''
  const hasOpenPo = rolls.some((r) => r.kind === 'b2b' && r.hasOpenPo)
  const first = lines[0]
  return (
    <Drawer open onClose={onClose} wide title={sku} sub={[name, first?.brand].filter(Boolean).join(' · ')}>
      <div className="space-y-3">
        <div className="text-[12px] text-ink-600">{PA_TEXT.SKU_ALL_ROWS} {DASH_TEXT.UNITS_NOTE}</div>
        {!lines.length ? <Note>{PA_TEXT.NONE_ROWS}</Note> : (
          <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
            <table className="w-full">
              <thead className="bg-alt/60">
                <tr>
                  <Th>Report</Th><Th>Location</Th><Th>Channel</Th><Th>Channel type</Th><Th>Stock type</Th><Th>Entity</Th>
                  <Th right>Units</Th><Th right>GMV</Th><Th right>COGS</Th>{hasOpenPo && <Th right>Open PO Qty (memo)</Th>}<Th>In the totals</Th>
                </tr>
              </thead>
              <tbody>
                {lines.map((r, i) => (
                  <tr key={`${r.kind}${r.location}${r.channel}${r.channelType}${r.stock}${r.entity}${r.state}${i}`} className={`border-t border-line ${r.state === 'counted' ? '' : 'text-ink-400'}`}>
                    <Td>{r.kind.toUpperCase()}</Td>
                    <Td>{r.location}{r.notInMaster && <span className="ml-1"><Badge tone="warn">{INTRANSIT_TEXT.NOT_IN_MASTER}</Badge></span>}</Td>
                    <Td>{r.channel}</Td><Td>{r.channelType}</Td><Td><span className="inline-flex items-center gap-1.5"><Dot color={paStageColor(r.stock)} />{stockLabel(r.stock)}</span></Td><Td>{r.entity}</Td>
                    <Td right mono>{n(r.units)}</Td><Td right mono>{rs(r.gmv)}</Td><Td right mono>{rs(r.cogs)}</Td>
                    {hasOpenPo && <Td right mono className="text-ink-400">{r.kind === 'b2b' ? n(r.openPo) : ''}</Td>}
                    <Td>{r.state === 'counted' ? 'Yes' : `No: ${DASH_TEXT.ROW_STATE[r.state] ?? r.state}`}</Td>
                  </tr>
                ))}
                <tr className="border-t-2 border-line font-semibold">
                  <Td>In the totals</Td><Td>{''}</Td><Td>{''}</Td><Td>{''}</Td><Td>{''}</Td><Td>{''}</Td>
                  <Td right mono>{n(total(counted, (r) => r.units))}</Td><Td right mono>{rs(total(counted, (r) => r.gmv))}</Td><Td right mono>{rs(total(counted, (r) => r.cogs))}</Td>
                  {hasOpenPo && <Td>{''}</Td>}<Td>{''}</Td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Drawer>
  )
}
