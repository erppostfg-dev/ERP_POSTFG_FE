import type { ReactNode } from 'react'
import { PERIOD, Period } from '../../constants/analytics'

/* Operations Analytics: number / IST date helpers and the table column type, shared by its tabs. */

// ---- numbers -----------------------------------------------------------------------------------------------------
export const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`
export const short = (n: number) => {
  const a = Math.abs(n)
  if (a >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`
  if (a >= 1e3) return `₹${(n / 1e3).toFixed(1)} K`
  return inr(n)
}
export const count = (n: number) => Math.round(n).toLocaleString('en-IN')
/** % change vs the month before; null = nothing then (new). */
export const change = (now: number, before: number | undefined | null): number | null => (before ? ((now - before) / before) * 100 : null)
export const pctText = (p: number | null) => (p === null ? 'new' : `${p >= 0 ? '+' : ''}${p.toFixed(1)}%`)

// ---- dates (IST) -------------------------------------------------------------------------------------------------
export const IST_MS = 5.5 * 60 * 60 * 1000
export const istToday = () => new Date(Date.now() + IST_MS).toISOString().slice(0, 10)
export const shiftDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
export const periodRange = (p: Period): { from: string; to: string } => {
  const today = istToday()
  if (p === PERIOD.TODAY) return { from: today, to: today }
  if (p === PERIOD.LAST_7) return { from: shiftDays(today, -6), to: today }
  if (p === PERIOD.LAST_MONTH) {
    const lastPrev = shiftDays(`${today.slice(0, 8)}01`, -1)
    return { from: `${lastPrev.slice(0, 8)}01`, to: lastPrev }
  }
  return { from: `${today.slice(0, 8)}01`, to: today }
}
export const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const rangeLabel = (from: string, to: string) => (from === to ? dayLabel(from) : `${dayLabel(from)} – ${dayLabel(to)}`)

// ---- table -------------------------------------------------------------------------------------------------------
/** dot = a CSS colour shown as a small dot before the header (a column with a colour in the page's charts). */
export type Col<T> = { label: string; get: (r: T) => string | number | null; kind?: 'text' | 'mono' | 'num' | 'money' | 'status'; render?: (r: T) => ReactNode; dot?: string }
export const statusTone = (s: string) => (s === 'Continued' ? 'ok' : s === 'Discontinued' ? 'crit' : 'neutral')
