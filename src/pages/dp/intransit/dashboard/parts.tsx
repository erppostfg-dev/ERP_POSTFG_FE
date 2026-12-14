import type { ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { DASH_TEXT } from '../../../../constants/intransit'
import type { DashRollup } from '../../../../lib/sheet35'
import { errText } from '../shared'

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

/** A titled block inside a Card, as the other In-transit cards. */
export function Block({ title, sub, right, children }: { title: string; sub?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-ink-900">{title}</h2>
          {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
        </div>
        {right}
      </div>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  )
}
