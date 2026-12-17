import type { ReactNode } from 'react'
import type { DashDayB2b, DashDayB2c, QcChannelRow } from '../../../../api/intransit'
import { DASH_STOCK, DASH_TEXT, type DashMetric } from '../../../../constants/intransit'
import { PA_SHARE_TOP, PA_STAGES, PA_TEXT, paCat, paStageColor } from '../../../../constants/planningAnalytics'
import { b2bStages, b2cStages, cubeBy, topSlices } from '../../../../lib/planningAnalytics'
import { Note } from './parts'
import type { DashRollup } from '../../../../lib/sheet35'
import { Donut, type Slice } from '../../../analytics/Donut'
import { Panel } from '../../../analytics/shared'
import { fmtMetric, n } from './format'

/*
 * Planning Analytics' rings (2026-12-16, Operations Analytics' Donut): the share of the mail rows (stored figures), where
 * the stock is (stock types, from Sheet35(2)), the B2C PO stages (Summary_Dashboard) and the brands. Click a part to open
 * it in a side panel.
 */

const stockLabel = (s: string) => (s === DASH_STOCK.SOH ? DASH_TEXT.SOH : s === DASH_STOCK.INTRANSIT ? PA_TEXT.IN_TRANSIT : s)
const sumOf = (slices: Slice[]) => slices.reduce((t, s) => t + s.value, 0)

/** A share ring's parts (top N + Other) in the categorical colours, in ring order (biggest first). */
export const catSlices = (items: readonly { key: string; label?: string; value: number }[]): Slice[] =>
  topSlices(items, PA_SHARE_TOP).map((s, i) => (s.other ? s : { ...s, fill: paCat(i) }))
/** The colour each named part has in its ring (for the dots in the tables). */
export const catColors = (items: readonly { key: string; value: number }[]) =>
  new Map(catSlices(items).flatMap((s) => (s.fill ? [[s.key, s.fill] as const] : [])))

function Ring({ title, note, slices, metric, centerSub, onPick, wait }: {
  title: string; note: string; slices: Slice[]; metric: DashMetric; centerSub: string; onPick?: (key: string) => void; wait?: ReactNode
}) {
  return (
    <Panel title={title} note={note}>
      {wait ?? <Donut slices={slices} format={(v) => fmtMetric(metric, v, true)} center={fmtMetric(metric, sumOf(slices), true)} centerSub={centerSub}
        onPick={onPick ? (s) => { if (!s.other) onPick(s.key) } : undefined} empty={PA_TEXT.NONE_ROWS} />}
    </Panel>
  )
}

const measureWord = (m: DashMetric) => (m === 'units' ? 'units' : m === 'gmv' ? 'GMV' : 'COGS')

/** The day's mail rows (B2C WH rows / B2B channels) from the stored tables: the same figures as the headline. */
export function ShareRing({ kind, b2c, b2b, metric, onPick }: { kind: 'b2c' | 'b2b'; b2c: DashDayB2c; b2b: DashDayB2b; metric: DashMetric; onPick: (key: string) => void }) {
  const items = kind === 'b2c'
    ? (b2c.whSummary ?? []).map((r) => ({ key: r.wh, value: r[metric] }))
    : (b2b.channels ?? []).map((r) => ({ key: r.channel, value: r[metric] }))
  return <Ring title={kind === 'b2c' ? PA_TEXT.SHARE_B2C : PA_TEXT.SHARE_B2B} note={`${measureWord(metric)} · ${PA_TEXT.CLICK_OPEN}`}
    slices={catSlices(items)} metric={metric} centerSub={measureWord(metric)} onPick={onPick} />
}

/** SOH vs in transit (B2B: by flow stage) of the counted Sheet35(2) rows. */
export function StockRing({ roll, metric, wait, onPick }: { roll: DashRollup | undefined; metric: DashMetric; wait?: ReactNode; onPick: (stock: string) => void }) {
  const slices = roll ? cubeBy(roll, 'stock', metric).map((s) => ({ key: s.key, label: stockLabel(s.key), value: s[metric], fill: paStageColor(s.key) })) : []
  return <Ring title={PA_TEXT.WHERE_STOCK} note={`${measureWord(metric)} · ${PA_TEXT.WHERE_STOCK_NOTE}`} slices={slices} metric={metric} centerSub={measureWord(metric)}
    onPick={onPick} wait={roll ? undefined : wait} />
}

/**
 * In transit by the same stages for both reports (PA_STAGES, user 2026-12-16): B2C from the Summary_Dashboard (shipment
 * units, before the combo split; PO Created apart), B2B from the stored channel table (Unallocated apart). Units only.
 */
export function StageRing({ kind, summary, channels }: { kind: 'b2c' | 'b2b'; summary: Record<string, string | number>[] | null | undefined; channels: QcChannelRow[] | null | undefined }) {
  const c = kind === 'b2c' ? b2cStages(summary) : null
  const b = kind === 'b2b' ? b2bStages(channels) : null
  const split = c ?? b
  const slices = split ? PA_STAGES.map((s) => ({ key: s, label: s, value: split.stages[s], fill: paStageColor(s) })) : []
  return (
    <Panel title={PA_TEXT.STAGES} note={kind === 'b2c' ? PA_TEXT.STAGES_B2C_NOTE : PA_TEXT.STAGES_B2B_NOTE}>
      {!split ? <Note>{kind === 'b2b' ? PA_TEXT.STAGES_NONE_B2B : PA_TEXT.NONE_ROWS}</Note> : (
        <>
          <Donut slices={slices} format={n} center={n(split.total)} centerSub={PA_TEXT.IN_TRANSIT.toLowerCase()} empty={PA_TEXT.NONE_ROWS} />
          {c && c.poCreated > 0 && <div className="mt-2 text-[11px] text-ink-400">{PA_TEXT.STAGES_PO_CREATED(n(c.poCreated))}</div>}
          {b && b.unallocated > 0 && <div className="mt-2 text-[11px] text-ink-400">{PA_TEXT.STAGES_UNALLOCATED(n(b.unallocated))}</div>}
        </>
      )}
    </Panel>
  )
}

/** The counted rows by brand (top 5 + Other). */
export function BrandRing({ roll, metric, wait, onPick }: { roll: DashRollup | undefined; metric: DashMetric; wait?: ReactNode; onPick: (brand: string) => void }) {
  const slices = roll ? catSlices(cubeBy(roll, 'brand', metric).map((b) => ({ key: b.key, value: b[metric] }))) : []
  return <Ring title={PA_TEXT.BRANDS} note={`${measureWord(metric)} · ${PA_TEXT.BRANDS_NOTE}`} slices={slices} metric={metric} centerSub={measureWord(metric)}
    onPick={onPick} wait={roll ? undefined : wait} />
}
