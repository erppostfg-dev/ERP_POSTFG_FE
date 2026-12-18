import type { ReactNode } from 'react'
import { Card } from '../../components/ui'
import { DateRangePicker } from '../../components/pickers'
import { MultiSelect } from '../../components/kit'
import type { RepunchMeta } from '../../api/d2cRepunch'
import { REPUNCH_FILTER_DEFS, REPUNCH_NONE, REPUNCH_READ_TEXT as T, type RepunchFilterKey } from '../../constants/d2cRepunch'
import type { useRepunchFilters } from './repunchState'
import { Label } from '../analytics/shared'

/* Shared parts of the D2C Repunching read pages (2026-12-17): dropdown values, the filter bar, small helpers. */

/** His snapshot checks after the last copy: quiet when all pass, a warning with each failed check otherwise. */
function HealthNote({ h }: { h: RepunchMeta['copy']['health'] }) {
  if (!h) return null
  const failed = h.checks.filter((c) => !c.ok)
  const tip = [...h.checks.map((c) => `${c.ok ? 'OK  ' : 'FAIL'} ${c.label}: ${c.detail}`), ...h.notes].join('\n')
  return failed.length
    ? <span className="ml-1 cursor-help text-warn" title={tip}>· {T.COPY_CHECKS_FAILED(failed.length, failed.map((c) => `${c.label} (${c.detail})`).join('; '))}</span>
    : <span className="ml-1 cursor-help text-ok" title={tip}>· {T.COPY_CHECKS_OK(h.checks.length)}</span>
}

function CopyNote({ meta }: { meta?: RepunchMeta }) {
  if (!meta) return null
  const when = meta.copy.lastRunAt ? new Date(meta.copy.lastRunAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : null
  return (
    <div className="text-[11px] text-ink-400">
      {meta.copy.error ? <span className="text-crit">{T.COPY_ERROR(meta.copy.error)}</span> : when ? T.COPY_AT(when, meta.copy.newestOrderDate) : T.COPY_NEVER}
      <HealthNote h={meta.copy.health} />
    </div>
  )
}

/** Date range (repunch created) + one dropdown per whitelisted filter; '(none)' offered where empties exist. */
export function FilterBar({ f, meta, right, keys }: {
  f: ReturnType<typeof useRepunchFilters>; meta?: RepunchMeta; right?: ReactNode; keys?: readonly RepunchFilterKey[]
}) {
  const defs = REPUNCH_FILTER_DEFS.filter((d) => !keys || keys.includes(d.key))
  return (
    <Card className="flex flex-wrap items-end gap-3 p-3">
      <div className="w-60">
        <Label>Repunched on</Label>
        <DateRangePicker from={f.filters.from} to={f.filters.to} onChange={(from, to) => f.setRange({ from: from || to, to: to || from })} />
      </div>
      {defs.map((d) => (
        <div key={d.key} className="w-44">
          <Label>{d.label}</Label>
          <MultiSelect value={f.filters.values[d.key] ?? []} onChange={(v) => f.set(d.key, v)}
            options={[...(meta?.options[d.key] ?? []), REPUNCH_NONE]} placeholder="All" />
        </div>
      ))}
      {f.active && <button type="button" onClick={f.clear} className="pb-1.5 text-[12px] text-primary hover:underline">Clear filters</button>}
      <div className="ml-auto flex flex-col items-end gap-1">{right}<CopyNote meta={meta} /></div>
    </Card>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-12 text-center text-[12.5px] text-ink-400">{children}</div>
}
