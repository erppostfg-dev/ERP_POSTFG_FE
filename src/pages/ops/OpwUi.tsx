import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

/*
 * Open PO Working look (2026-12-08, user: "the UI was not smooth, the colours are not good in dark and light mode; make the
 * spacing, the tags and all the text good"; then "make the transitions smooth; opening and closing smooth"). Small parts
 * every OPW tab shares; their styles are the .opw-* classes in index.css, built from the theme tokens only, so light and
 * dark both work and nothing outside Open PO Working changes. Motion: tabs / switches slide their marker, lists fade when
 * a filter changes, drawers / dialogs ease in and out (index.css .opw overrides), drawer sections rise in one by one.
 */

export type OpwTone = 'ok' | 'warn' | 'crit' | 'info' | 'neutral' | 'primary'

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Places a marker (tab underline / switch thumb) under the active item and lets it slide (motion starts after the first placement). */
function useSlider(value: string, deps: string, atBottom = false) {
  const wrap = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const w = wrap.current
    const t = thumb.current
    if (!w || !t) return
    const place = () => {
      const el = w.querySelector<HTMLElement>(`[data-k="${CSS.escape(value)}"]`)
      if (!el) { t.style.opacity = '0'; return }
      t.style.opacity = '1'
      t.style.width = `${el.offsetWidth}px`
      t.style.transform = `translate(${el.offsetLeft}px, ${atBottom ? el.offsetTop + el.offsetHeight - 1 : el.offsetTop}px)`
    }
    place()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    ro?.observe(w)
    const id = requestAnimationFrame(() => w.setAttribute('data-ready', ''))
    return () => { ro?.disconnect(); cancelAnimationFrame(id) }
  }, [value, deps, atBottom])
  return { wrap, thumb }
}

/** The page's tabs with an underline that slides to the picked tab. */
export function OpwTabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { key: T; label: string; count?: number }[] }) {
  const { wrap, thumb } = useSlider(value, tabs.map((t) => `${t.key}${t.count ?? ''}`).join('|'), true)
  return (
    <div ref={wrap} className="opw-tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.key} data-k={t.key} type="button" role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}>
          {t.label}
          {typeof t.count === 'number' && <span className="opw-count">{t.count.toLocaleString('en-IN')}</span>}
        </button>
      ))}
      <span ref={thumb} className="opw-tabs-bar" aria-hidden />
    </div>
  )
}

/** A segmented switch (windows, units, views) whose thumb slides to the picked option. */
export function OpwSeg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { key: T; label: ReactNode; count?: number; disabled?: boolean }[] }) {
  const { wrap, thumb } = useSlider(value, options.map((o) => `${o.key}${o.count ?? ''}`).join('|'))
  return (
    <div ref={wrap} className="opw-seg" role="group">
      <span ref={thumb} className="opw-seg-thumb" aria-hidden />
      {options.map((o) => (
        <button key={o.key} data-k={o.key} type="button" aria-pressed={value === o.key} disabled={o.disabled} onClick={() => onChange(o.key)}>
          {o.label}
          {o.count !== undefined && <span className="opw-count">{o.count.toLocaleString('en-IN')}</span>}
        </button>
      ))}
    </div>
  )
}

/** Fades its content softly whenever `dep` changes (a filter / warehouse / window picked), without remounting the table. */
export function OpwFade({ dep, children, className = '' }: { dep: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (reducedMotion()) return
    ref.current?.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 280, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' })
  }, [dep])
  return <div ref={ref} className={className}>{children}</div>
}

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
