import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getDashBrands, getDashDay, getDashTrend, getSnapshot, type DashFile } from '../../../../api/intransit'
import { DASH_BRAND, DASH_SHEET } from '../../../../constants/intransit'
import { PA_DAY_STALE_MS, PA_TREND_FETCH_DAYS, PA_TREND_STALE_MS, type PaCompare } from '../../../../constants/planningAnalytics'
import { b2bTotals, b2cTotals, compareOf } from '../../../../lib/planningAnalytics'
import { dashRollup, parseBrands, type DashKind, type DashRollup } from '../../../../lib/sheet35'
import { getCached, putCached } from '../../../../lib/snapshotCache'
import { snapshotText } from '../../useInventorySnapshot'

/*
 * Planning Analytics' in-transit data (moved from the In-transit Dashboard 2026-12-16, plan planning-analytics-plan-v2;
 * first 2026-12-13). Every query waits for `enabled` (the page is on screen and the person sees In-transit Stock): the
 * pages stay mounted when hidden, so nothing is asked while another page is shown. Trend: always 90 days (one cache
 * entry), the chart cuts its own span.
 *   day     GET /intransit/dashboard/day: the day's final B2C and B2B builds' stored figures (headline, WH table, channels,
 *           issue counts, inputs, warnings)
 *   trend   GET /intransit/dashboard/trend: each day's totals (history from the database only)
 *   brands  GET /intransit/dashboard/brands: SKU -> brand, kept in this browser by its ETag (304 = no download)
 *   sheet   B2C: the shown build's Daily Snapshot Sheet35(2) (GET /intransit/snapshot?day= + /snapshot/file, the same
 *           cached file as Inventory Calculation); B2B: the build's saved sheets/Sheet35(2) (new builds only)
 *   rollup  the sheet worked out in the Web Worker (lib/sheet35 dashRollup): splits, SOH vs in transit, SKU drill
 */

let worker: Worker | null = null
let seq = 0

/** Sheet35(2) -> the dashboard's figures, in the Web Worker (on the page's thread where there is none). */
function rollup(text: string, scope: DashKind, brands?: string): Promise<DashRollup> {
  if (typeof Worker === 'undefined') return Promise.resolve(dashRollup(text, scope, brands === undefined ? undefined : parseBrands(brands)))
  worker ??= new Worker(new URL('../../../../lib/sheet35.worker.ts', import.meta.url), { type: 'module' })
  const w = worker
  const id = ++seq
  return new Promise((resolve, reject) => {
    const onMessage = (e: MessageEvent<{ id: number; dash?: DashRollup; error?: string }>) => {
      if (e.data.id !== id) return
      w.removeEventListener('message', onMessage)
      if (e.data.error || !e.data.dash) reject(new Error(e.data.error ?? 'no result'))
      else resolve(e.data.dash)
    }
    w.addEventListener('message', onMessage)
    w.postMessage({ id, text, kind: 'dash', scope, brands })
  })
}

/** The brands CSV: this browser's copy when the server says it is current, else downloaded (and kept). */
async function brandsText(signal: AbortSignal): Promise<string> {
  const cached = await getCached(DASH_BRAND.CACHE_KEY)
  try {
    const r = await getDashBrands(cached?.etag ?? null, signal)
    if (r === 'not-modified' && cached) return cached.text
    if (r === 'not-modified') throw new Error('not modified, but no copy here')
    await putCached(DASH_BRAND.CACHE_KEY, r.etag, r.text)
    return r.text
  } catch (err) {
    if (cached && !signal.aborted) return cached.text
    throw err
  }
}

/** A saved sheet's name without its extension (sheets/Sheet35(2).csv.gz -> Sheet35(2)). */
export const sheetName = (f: DashFile) => f.name.replace(/^.*\//, '').replace(/\.csv(\.gz)?$/i, '')

export function useDashboard(date: string, enabled: boolean) {
  const day = useQuery({
    queryKey: ['intransit', 'dash', 'day', date], enabled, staleTime: PA_DAY_STALE_MS,
    queryFn: ({ signal }) => getDashDay(date, signal), placeholderData: keepPreviousData,
  })
  const trend = useQuery({
    queryKey: ['intransit', 'dash', 'trend', PA_TREND_FETCH_DAYS], enabled, staleTime: PA_TREND_STALE_MS,
    queryFn: ({ signal }) => getDashTrend(PA_TREND_FETCH_DAYS, signal),
  })
  const brands = useQuery({ queryKey: ['intransit', 'dash', 'brands'], enabled, queryFn: ({ signal }) => brandsText(signal), staleTime: 10 * 60_000, retry: false })
  // the rollups wait for the brands (or their failure), so each sheet is worked out once
  const brandsSettled = !brands.isPending
  const brandText = brands.data

  const b2cDay = day.data?.b2c.shown?.day
  const snap = useQuery({
    queryKey: ['intransit', 'dash', 'snapshot', b2cDay],
    enabled: enabled && !!b2cDay,
    staleTime: 60_000,
    queryFn: ({ signal }) => getSnapshot(b2cDay, signal),
  })
  const b2cSheet = snap.data?.files.find((f) => f.name === DASH_SHEET)
  const b2cRoll = useQuery({
    queryKey: ['intransit', 'dash', 'rollup', 'b2c', b2cSheet?.key, b2cSheet?.etag, !!brandText],
    enabled: enabled && !!b2cSheet && brandsSettled,
    // a build's file never changes: worked out once per visit
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
    queryFn: async ({ signal }) => rollup(await snapshotText(b2cSheet!.key, b2cSheet!.etag, signal), 'b2c', brandText),
  })

  const b2bSheet = (day.data?.b2b.files ?? []).find((f) => sheetName(f) === DASH_SHEET)
  const b2bRoll = useQuery({
    queryKey: ['intransit', 'dash', 'rollup', 'b2b', b2bSheet?.key, b2bSheet?.etag, !!brandText],
    enabled: enabled && !!b2bSheet && brandsSettled,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
    queryFn: async ({ signal }) => rollup(await snapshotText(b2bSheet!.key, b2bSheet!.etag, signal), 'b2b', brandText),
  })

  /** The Daily Snapshot is of another build than the figures (a later build of the day replaced it, or the reverse). */
  const sheetRunOther = snap.data?.shown && day.data?.b2c.shown && snap.data.shown.runId !== day.data.b2c.shown.runId ? snap.data.shown.runId : null

  return { day, trend, brands, snap, b2cSheet, b2cRoll, b2bSheet, b2bRoll, sheetRunOther }
}

export type Dashboard = ReturnType<typeof useDashboard>

/** The day's headline totals (= the mail) and the builds they are compared with, per report. */
export function paModel(dash: Dashboard, compare: PaCompare) {
  const d = dash.day.data
  const b2cDay = d?.b2c.shown?.day
  const b2bDay = d?.b2b.shown?.day
  return {
    b2c: d?.b2c.shown ? b2cTotals(d.b2c) : null,
    b2b: d?.b2b.shown ? b2bTotals(d.b2b) : null,
    cmpB2c: b2cDay ? compareOf(dash.trend.data, 'b2c', b2cDay, compare) : null,
    cmpB2b: b2bDay ? compareOf(dash.trend.data, 'b2b', b2bDay, compare) : null,
  }
}
export type PaModel = ReturnType<typeof paModel>
