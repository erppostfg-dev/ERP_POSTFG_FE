import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { Check, ChevronDown, Info, Search } from 'lucide-react'
import { Pop, usePopover } from '../../components/pickers'

/** Lists longer than this get a search box. */
const SEARCH_FROM = 10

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

/** One choice of an OpwSelect: the value saved + the text shown. */
export type OpwOption = { value: string; label: string }

/**
 * Open PO Working dropdown (2026-12-08, user: "if there is any dropdown make it smooth; the All warehouses dropdown is not
 * good, the text and the design should blend"): replaces the browser's own select. A field-like button with a turning
 * arrow, a soft list that eases open / closed, the picked one marked, search for long lists, arrow keys + Enter + Esc.
 */
export function OpwSelect({ value, options: raw, onChange, placeholder = '—', emptyLabel, disabled, className = '', label }: {
  /** choices; a plain string = value and text */
  value: string; options: readonly (string | OpwOption)[]; onChange: (v: string) => void
  /** text when nothing is picked */ placeholder?: string
  /** when set, a first row that empties the value (e.g. "All warehouses") */ emptyLabel?: string
  disabled?: boolean; className?: string; label?: string
}) {
  const p = usePopover()
  const options = useMemo(() => raw.map((o) => (typeof o === 'string' ? { value: o, label: o } : o)), [raw])
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const list = useMemo<OpwOption[]>(() => {
    const f = q.trim().toLowerCase()
    const shown = f ? options.filter((o) => o.label.toLowerCase().includes(f)) : options
    return emptyLabel !== undefined && !f ? [{ value: '', label: emptyLabel }, ...shown] : shown
  }, [options, q, emptyLabel])
  useEffect(() => { if (p.open) { setQ(''); setActive(Math.max(0, list.findIndex((o) => o.value === value))) } }, [p.open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' }) }, [active])
  const picked = options.find((o) => o.value === value)
  const shownText = picked?.label ?? (value === '' && emptyLabel !== undefined ? emptyLabel : value || placeholder)
  const muted = !picked && !(value === '' && emptyLabel !== undefined) && !value
  const pick = (v: string) => { onChange(v); p.close() }
  const onKey = (e: KeyboardEvent) => {
    if (disabled) return
    if (!p.open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); p.setOpen(true); return }
    if (!p.open) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(list.length - 1, i + 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
    if (e.key === 'Enter' && list[active]) { e.preventDefault(); pick(list[active].value) }
  }
  const isOpen = p.open && !p.leaving
  return (
    <div ref={p.ref} className={`opw-select ${className}`} onKeyDown={onKey}>
      <button type="button" disabled={disabled} aria-haspopup="listbox" aria-expanded={isOpen} aria-label={label} onClick={p.toggle} className="opw-select-btn" data-open={isOpen ? '' : undefined}>
        <span className={`min-w-0 flex-1 truncate ${muted ? 'text-ink-400' : ''}`}>{shownText}</span>
        <ChevronDown className="opw-select-arrow size-4 shrink-0" />
      </button>
      {p.open && (
        <Pop leaving={p.leaving} className="opw-select-pop w-full min-w-[220px]">
          {options.length > SEARCH_FROM && (
            <label className="opw-select-search">
              <Search className="size-3.5 shrink-0 text-ink-400" />
              <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setActive(0) }} placeholder="Search…" />
            </label>
          )}
          <div ref={listRef} role="listbox" className="max-h-64 overflow-y-auto overscroll-contain">
            {list.length === 0 && <div className="px-2.5 py-2 text-[12.5px] text-ink-400">No match</div>}
            {list.map((o, i) => (
              <button type="button" role="option" aria-selected={o.value === value} key={o.value || '__empty'} data-i={i}
                data-active={i === active ? '' : undefined} onMouseEnter={() => setActive(i)} onClick={() => pick(o.value)} className="opw-select-opt">
                <span className={`min-w-0 flex-1 truncate ${o.value === '' ? 'text-ink-600' : ''}`}>{o.label}</span>
                {o.value === value && <Check className="size-3.5 shrink-0 text-primary" />}
              </button>
            ))}
          </div>
        </Pop>
      )}
    </div>
  )
}

/*
 * Attention design (2026-12-08, user: "now it all looks like text all over; the user must see what he needs based on every
 * text he has to read"): what needs a person comes first and loud (OpwAttention), totals are one quiet line (OpwSummary),
 * explanations fold away (OpwHelp), headings stand out (OpwHeading); rows with nothing to do fade in the tables.
 */

/** One item of the attention strip. count 0 = calm ("None"); onClick filters the list to those rows. */
export type OpwAttentionItem = { key: string; tone: OpwTone; icon: ReactNode; value: string; count: number; label: string; hint?: string; onClick?: () => void; active?: boolean }

/** "Needs your attention": the few numbers a person must act on, big and coloured; nothing to do = a calm tile with a tick. */
export function OpwAttention({ title = 'Needs your attention', items, aside }: { title?: string; items: OpwAttentionItem[]; aside?: ReactNode }) {
  const clear = items.every((i) => i.count === 0)
  return (
    <section className="opw-attn" data-clear={clear ? '' : undefined}>
      <div className="opw-attn-head">
        <span className="opw-attn-title">{clear ? <Check className="size-4" /> : <span className="opw-attn-pulse" />}{clear ? 'All clear: nothing needs you right now' : title}</span>
        {aside && <span className="opw-attn-aside">{aside}</span>}
      </div>
      <div className="opw-attn-grid">
        {items.map((i) => {
          const calm = i.count === 0
          const body = (
            <>
              <span className="opw-attn-icon">{calm ? <Check /> : i.icon}</span>
              <span className="min-w-0">
                <span className="opw-attn-value tnum">{calm ? 'None' : i.value}</span>
                <span className="opw-attn-label">{i.label}</span>
                {i.hint && !calm && <span className="opw-attn-hint">{i.hint}</span>}
              </span>
            </>
          )
          return i.onClick && !calm ? (
            <button key={i.key} type="button" onClick={i.onClick} aria-pressed={!!i.active} className="opw-attn-item" data-tone={i.tone}>
              {body}<span className="opw-attn-go">{i.active ? 'Showing' : 'Show'}<ChevronDown className="size-3.5 -rotate-90" /></span>
            </button>
          ) : (
            <div key={i.key} className="opw-attn-item" data-tone={calm ? 'neutral' : i.tone} data-calm={calm ? '' : undefined}>{body}</div>
          )
        })}
      </div>
    </section>
  )
}

/** Totals that are good to know but need no action: one quiet line of value + label pairs. */
export function OpwSummary({ items }: { items: { label: string; value: ReactNode; title?: string }[] }) {
  return (
    <div className="opw-summary">
      {items.map((i) => <span key={i.label} title={i.title}><span className="opw-summary-v tnum">{i.value}</span> {i.label}</span>)}
    </div>
  )
}

/** An explanation folded behind "How this works" (or another label); opens and closes smoothly. */
export function OpwHelp({ label = 'How this works', children, className = '' }: { label?: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={`opw-help ${className}`} data-open={open ? '' : undefined}>
      <button type="button" className="opw-help-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Info className="size-3.5" />{label}<ChevronDown className="opw-help-arrow size-3.5" />
      </button>
      <div className="opw-help-body"><div className="min-h-0 overflow-hidden"><div className="opw-help-text">{children}</div></div></div>
    </div>
  )
}

/** A section heading people find at a glance: title, a quiet line under it, something on the right. */
export function OpwHeading({ title, sub, right, tone }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; tone?: OpwTone }) {
  return (
    <div className="opw-heading" data-tone={tone}>
      <div className="min-w-0"><h3>{title}</h3>{sub && <div className="opw-heading-sub">{sub}</div>}</div>
      {right && <div className="ml-auto shrink-0">{right}</div>}
    </div>
  )
}

/** One chip of an OpwChipRow: key = the value it filters on ('' allowed, e.g. No warehouse). */
export interface OpwChipItem { key: string; label: string; count: number; dashed?: boolean; title?: string }

/**
 * A filter row of chips on ONE line (Open PO Working rollout 3, 2026-12-16): All + the items (already in their order),
 * as many as fit the width, the rest behind '+N more' (popover with a search box and every hidden chip). Several may be
 * picked (OR inside the row); All = none picked. A picked chip always stays on the line, even one picked from the popover.
 * Recounts on resize. Shared by the PO level rows (warehouse, channel, recommended) and, later, the other tabs.
 */
export function OpwChipRow({ label, items, value, onChange, allCount, allLabel = 'All', moreLabel = (n: number) => `+${n} more` }: {
  label: string; items: OpwChipItem[]; value: string[]; onChange: (v: string[]) => void; allCount: number
  allLabel?: string; moreLabel?: (n: number) => string
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [widths, setWidths] = useState<number[]>([])
  const pop = usePopover()
  const [q, setQ] = useState('')
  useEffect(() => { if (pop.open) setQ('') }, [pop.open])
  const sig = items.map((i) => `${i.key}:${i.count}`).join('|')
  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el); setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  useLayoutEffect(() => {
    const m = measureRef.current
    if (m) setWidths([...m.children].map((c) => (c as HTMLElement).offsetWidth))
  }, [sig, label, allCount])
  // widths: [label, All, ...items, more]
  const GAP = 8
  const shown = useMemo(() => {
    if (!widths.length || !width) return items.map((_, i) => i)
    const [labelW, allW, ...rest] = widths
    const moreW = rest[rest.length - 1] ?? 80
    const itemW = rest.slice(0, items.length)
    const fixed = labelW + allW + 2 * GAP
    const total = fixed + itemW.reduce((a, w) => a + w + GAP, 0)
    if (total <= width) return items.map((_, i) => i)
    let room = width - fixed - moreW - GAP
    const keep = new Set<number>()
    // picked chips first (they always stay), then the rest in order while they fit
    items.forEach((it, i) => { if (value.includes(it.key)) { keep.add(i); room -= itemW[i] + GAP } })
    items.forEach((it, i) => { if (!keep.has(i) && itemW[i] + GAP <= room) { keep.add(i); room -= itemW[i] + GAP } else if (!keep.has(i)) room = -1 })
    return [...keep].sort((a, b) => a - b)
  }, [widths, width, items, value])
  const hidden = items.filter((_, i) => !shown.includes(i))
  const toggle = (k: string) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k])
  const needle = q.trim().toLowerCase()
  const inPop = needle ? hidden.filter((h) => h.label.toLowerCase().includes(needle)) : hidden
  const chip = (it: OpwChipItem) => (
    <OpwChip key={it.key || '-'} on={value.includes(it.key)} onClick={() => toggle(it.key)} count={it.count} dashed={it.dashed} title={it.title}>{it.label}</OpwChip>
  )
  return (
    <div ref={boxRef} className="relative min-w-0">
      {/* hidden copy used only to measure each chip's width */}
      <div ref={measureRef} aria-hidden className="pointer-events-none invisible absolute left-0 top-0 flex gap-2 whitespace-nowrap">
        <OpwLabel className="mr-1">{label}</OpwLabel>
        <OpwChip on={false} onClick={() => undefined} count={allCount}>{allLabel}</OpwChip>
        {items.map((it) => <OpwChip key={it.key || '-'} on={false} onClick={() => undefined} count={it.count} dashed={it.dashed}>{it.label}</OpwChip>)}
        <button type="button" className="opw-chip">{moreLabel(items.length)}</button>
      </div>
      <div className="flex flex-nowrap items-center gap-2 whitespace-nowrap">
        <OpwLabel className="mr-1">{label}</OpwLabel>
        <OpwChip on={value.length === 0} onClick={() => onChange([])} count={allCount}>{allLabel}</OpwChip>
        {shown.map((i) => chip(items[i]))}
        {hidden.length > 0 && (
          <div ref={pop.ref} className={`relative ${pop.open ? 'z-[44]' : 'z-[42]'}`}>
            <button type="button" onClick={pop.toggle} aria-expanded={pop.open} className="opw-chip">
              {moreLabel(hidden.length)}<ChevronDown className={`size-3 transition-transform duration-200 ${pop.open ? 'rotate-180' : ''}`} />
            </button>
            {pop.open && (
              <Pop leaving={pop.leaving} className="!left-auto right-0 max-h-80 w-64 overflow-y-auto p-1.5">
                <div className="sticky -top-1.5 z-10 -mx-1.5 -mt-1.5 mb-1 border-b border-line bg-surface p-1.5">
                  <div className="flex items-center gap-1.5 rounded-md border border-line px-2 focus-within:border-primary">
                    <Search className="size-3.5 shrink-0 text-ink-400" />
                    <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="h-7 min-w-0 flex-1 bg-transparent text-[13px] outline-none" />
                  </div>
                </div>
                {inPop.length === 0 && <div className="px-2 py-3 text-center text-[12.5px] text-ink-400">No match</div>}
                {inPop.map((it) => (
                  <button type="button" key={it.key || '-'} onClick={() => toggle(it.key)} title={it.title}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-alt">
                    <span className={`flex size-4 shrink-0 items-center justify-center rounded border ${value.includes(it.key) ? 'border-primary bg-primary text-white' : 'border-line'}`}>
                      {value.includes(it.key) && <Check className="size-3" />}
                    </span>
                    <span className={`min-w-0 flex-1 truncate ${it.dashed ? 'italic text-ink-600' : 'text-ink-900'}`}>{it.label}</span>
                    <span className="tnum text-[11.5px] text-ink-400">{it.count.toLocaleString('en-IN')}</span>
                  </button>
                ))}
              </Pop>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
