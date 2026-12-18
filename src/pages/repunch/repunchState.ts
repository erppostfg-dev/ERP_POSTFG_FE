import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRepunchMeta, type RepunchFilters } from '../../api/d2cRepunch'
import { REPUNCH_STALE_MS, type RepunchFilterKey } from '../../constants/d2cRepunch'

/* D2C Repunching read pages: dropdown values, filter state, small number helpers (2026-12-17). */

export const useRepunchMeta = () => useQuery({ staleTime: REPUNCH_STALE_MS, queryKey: ['d2c-repunch', 'meta'], queryFn: ({ signal }) => getRepunchMeta(signal) })

export const useRepunchFilters = () => {
  const [range, setRange] = useState<{ from: string; to: string }>({ from: '', to: '' })
  const [values, setValues] = useState<Partial<Record<RepunchFilterKey, string[]>>>({})
  const filters: RepunchFilters = { ...range, values }
  const set = (k: RepunchFilterKey, v: string[]) => setValues((old) => ({ ...old, [k]: v }))
  const clear = () => { setRange({ from: '', to: '' }); setValues({}) }
  const active = !!range.from || Object.values(values).some((v) => v?.length)
  return { filters, setRange, set, clear, active }
}

export const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(1)}%`)
const rate = (part: number, whole: number) => (whole ? part / whole : null)
/** Delivered share of the settled ones (delivered + RTO): moving / no AWB left out, as his console. */
export const settledRate = (r: { delivered: number; rto: number }) => rate(r.delivered, r.delivered + r.rto)

