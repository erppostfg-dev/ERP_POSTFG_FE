import type { CSSProperties, ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { DASH_TEXT } from '../../../../constants/intransit'
import type { DashRollup } from '../../../../lib/sheet35'
import { errText } from '../../intransit/shared'

/* Small pieces of the In-transit Dashboard's panels. */

export function Note({ tone = 'muted', children }: { tone?: 'muted' | 'warn' | 'info'; children: ReactNode }) {
  const c = tone === 'warn' ? 'bg-warn-soft text-warn' : tone === 'info' ? 'bg-info-soft text-info' : 'bg-alt text-ink-600'
  return <div className={`rounded-[var(--radius)] px-3 py-2 text-[12.5px] ${c}`}>{children}</div>
}

/** Where a panel's Sheet35(2) figures stand: reading, failed, not available for this build. */
export function SheetNote({ roll, available, unavailable }: { roll: UseQueryResult<DashRollup>; available: boolean; unavailable: string }) {
  if (!available) return <Note>{unavailable}</Note>
  if (roll.isError) return <Note tone="warn">{DASH_TEXT.SHEET_FAILED(errText(roll.error))}</Note>
  if (!roll.data) return <Note>{DASH_TEXT.SHEET_LOADING}</Note>
  return null
}

/** A titled block inside a Card, as the other In-transit cards; color = a coloured top edge, tinted header and title dot. */
export function Block({ title, sub, right, color, children }: { title: string; sub?: ReactNode; right?: ReactNode; color?: string; children: ReactNode }) {
  return (
    <section className={`rounded-[var(--radius-card)] border border-line bg-surface p-4 ${color ? 'pa-card-accent pa-head-tint' : ''}`} style={color ? accent(color) : undefined}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink-900">{color && <Dot color={color} />}{title}</h2>
          {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
        </div>
        {right}
      </div>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  )
}

/** Inline style that gives an element its accent (--a, read by the .pa-* classes of index.css). */
export const accent = (color: string) => ({ '--a': color }) as CSSProperties

/** A small colour dot (a stage, a report, a ring part); out = striped grey (not counted). */
export function Dot({ color, out = false }: { color: string; out?: boolean }) {
  return <span aria-hidden className={`pa-dot ${out ? 'is-out' : ''}`} style={accent(color)} />
}

/** A segmented toggle whose pressed button takes the option's own colour (B2C / B2B / Both). */
export function ColorToggle<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { key: T; label: string; color: string }[] }) {
  return (
    <div className="pa-seg" role="group">
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={value === o.key} onClick={() => onChange(o.key)} style={accent(o.color)}
          className="inline-flex items-center gap-1.5">
          <Dot color={o.color} />{o.label}
        </button>
      ))}
    </div>
  )
}
