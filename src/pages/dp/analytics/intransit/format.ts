import type { DashMetric } from '../../../../constants/intransit'

/* Number formats and small sums of the In-transit Dashboard (2026-12-13). */

export const n = (v: number) => Math.round(v).toLocaleString('en-IN')
export const rs = (v: number) => `₹${n(v)}`
/** ₹ in lakh / crore for cards: ₹4.21 Cr, ₹38.5 L. */
export const rsShort = (v: number) => {
  const a = Math.abs(v)
  if (a >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `₹${(v / 1e5).toFixed(1)} L`
  return rs(v)
}
export const pct = (part: number, whole: number) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : '–')
/** A metric's value as text (units plain, money in ₹). */
export const fmtMetric = (m: DashMetric, v: number, short = false) => (m === 'units' ? n(v) : short ? rsShort(v) : rs(v))
/** "+1,234 (+2.1%)" */
export const fmtDelta = (m: DashMetric, now: number, before: number) => {
  const d = now - before
  const sign = d > 0 ? '+' : d < 0 ? '−' : '±'
  const abs = Math.abs(d)
  const p = before ? ` (${sign}${((abs / Math.abs(before)) * 100).toFixed(1)}%)` : ''
  return `${sign}${m === 'units' ? n(abs) : rsShort(abs)}${p}`
}
export const total = <T>(rows: readonly T[], f: (r: T) => number) => rows.reduce((t, r) => t + f(r), 0)
