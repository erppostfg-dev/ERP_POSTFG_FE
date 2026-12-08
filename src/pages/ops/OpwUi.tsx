import type { ReactNode } from 'react'

/*
 * Open PO Working look (2026-12-08, user: "the UI was not smooth, the colours are not good in dark and light mode; make the
 * spacing, the tags and all the text good"). Small parts every OPW tab shares; their styles are the .opw-* classes in
 * index.css, built from the theme tokens only, so light and dark both work and nothing outside Open PO Working changes.
 */

export type OpwTone = 'ok' | 'warn' | 'crit' | 'info' | 'neutral' | 'primary'

/** A status tag: tinted fill, matching border, a dot; readable in light and dark. */
export function OpwBadge({ tone = 'neutral', dot = true, children }: { tone?: OpwTone; dot?: boolean; children: ReactNode }) {
  return <span className={`opw-pill${dot ? '' : ' no-dot'}`} data-tone={tone}>{children}</span>
}

/** A filter chip (warehouse, recommended action): soft accent when on, with its count. */
export function OpwChip({ on, onClick, count, dashed, title, children }: { on: boolean; onClick: () => void; count?: number; dashed?: boolean; title?: string; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} title={title} className={`opw-chip${dashed ? ' is-dashed' : ''}`}>
      {children}
      {count !== undefined && <span className="opw-count">{count.toLocaleString('en-IN')}</span>}
    </button>
  )
}

/** A segmented switch (windows, units, views). */
export function OpwSeg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { key: T; label: ReactNode; count?: number; disabled?: boolean }[] }) {
  return (
    <div className="opw-seg" role="group">
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={value === o.key} disabled={o.disabled} onClick={() => onChange(o.key)}>
          {o.label}
          {o.count !== undefined && <span className="opw-count">{o.count.toLocaleString('en-IN')}</span>}
        </button>
      ))}
    </div>
  )
}

/** A small uppercase label in front of a chip row / over a section. */
export const OpwLabel = ({ children, className = '' }: { children: ReactNode; className?: string }) => <span className={`opw-label ${className}`}>{children}</span>

/** One number tile of a stats strip. */
export function OpwStat({ label, value, tone = 'primary', hint }: { label: string; value: string; tone?: OpwTone; hint?: string }) {
  return (
    <div className="opw-stat" data-tone={tone}>
      <div className="opw-label flex items-center gap-1.5"><span className="opw-stat-dot" />{label}</div>
      <div className="opw-stat-value tnum">{value}</div>
      {hint && <div className="opw-stat-hint truncate" title={hint}>{hint}</div>}
    </div>
  )
}

/** A section heading inside a drawer. */
export const OpwSection = ({ title, children, aside }: { title: ReactNode; children: ReactNode; aside?: ReactNode }) => (
  <section className="mt-7 first:mt-0">
    <div className="mb-2.5 flex items-center gap-2"><h3 className="opw-label">{title}</h3>{aside && <span className="ml-auto">{aside}</span>}</div>
    {children}
  </section>
)

/** Loading placeholder rows, so a tab keeps its shape instead of a jumping "Loading…" line. */
export function OpwLoading({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading">
      <div className="opw-skel h-16" />
      {Array.from({ length: rows }, (_, i) => <div key={i} className="opw-skel h-9" style={{ opacity: 1 - i * 0.12 }} />)}
    </div>
  )
}

/** A calm empty / not-run state. */
export function OpwEmpty({ icon, title, sub }: { icon: ReactNode; title: string; sub: string }) {
  return (
    <div className="opw-empty">
      <div className="mb-3 grid size-11 place-items-center rounded-full bg-primary-soft text-primary">{icon}</div>
      <div className="text-[14.5px] font-semibold text-ink-900">{title}</div>
      <div className="mt-1 max-w-md text-[13px] leading-relaxed text-ink-600">{sub}</div>
    </div>
  )
}

/** A note line (info / warning / error) with the same look everywhere. */
export function OpwNote({ tone = 'info', icon, children }: { tone?: OpwTone; icon?: ReactNode; children: ReactNode }) {
  return <div className="opw-note" data-tone={tone}>{icon}<div className="min-w-0">{children}</div></div>
}
