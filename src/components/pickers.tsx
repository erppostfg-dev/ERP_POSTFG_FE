import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { treeRows, type TreeOption, type TreeRow } from '../lib/treeOptions'

/*
 * Our own dropdown list and calendar (2026-10-14): the browser's <select> list and date picker can't be animated, so
 * these open with a short fade-and-drop and close the same way (.pf-pop-in / .pf-pop-out in index.css), and look like
 * the rest of the app. Both close on Esc and on a click outside. Values: a string ('' = empty); dates YYYY-MM-DD.
 */

/** Time of the open / close animation (ms), the same as .pf-pop-* in index.css. */
const POP_MS = 150
/** Lists longer than this get a search box. */
const SEARCH_FROM = 10
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

const boxCls = (open: boolean) =>
  `flex h-9 w-full items-center gap-2 rounded-[var(--radius)] border bg-surface px-3 text-left text-[13px] outline-none transition-[border-color,box-shadow] duration-200 ease-out ${open ? 'border-primary ring-2 ring-primary/15' : 'border-line hover:border-ink-400'}`

/** Open / close state with a closing animation and outside-click / Esc closing. */
export function usePopover() {
  const [open, setOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = () => {
    if (!open || leaving) return
    setLeaving(true)
    setTimeout(() => { setOpen(false); setLeaving(false) }, POP_MS)
  }
  const toggle = () => (open ? close() : setOpen(true))
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close() }
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true) }
  })
  return { open, leaving, ref, close, toggle, setOpen }
}

/** The floating panel under a field. */
export function Pop({ leaving, children, className = '' }: { leaving: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={`absolute left-0 z-40 mt-1 origin-top rounded-[var(--radius)] border border-line bg-surface p-1 shadow-lg ${leaving ? 'pf-pop-out' : 'pf-pop-in'} ${className}`}>
      {children}
    </div>
  )
}

/** A single-choice dropdown (search box for long lists, arrow keys + Enter, a "—" row to empty it). */
export function SelectBox({ value, options, onChange, placeholder = '—', allowEmpty = true }: {
  value: string; options: readonly string[]; onChange: (v: string) => void; placeholder?: string; allowEmpty?: boolean
}) {
  const p = usePopover()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const list = useMemo(() => {
    const f = q.trim().toLowerCase()
    const shown = f ? options.filter((o) => o.toLowerCase().includes(f)) : [...options]
    return allowEmpty && !f ? ['', ...shown] : shown
  }, [options, q, allowEmpty])
  useEffect(() => { if (p.open) { setQ(''); setActive(Math.max(0, list.indexOf(value))) } }, [p.open]) // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (v: string) => { onChange(v); p.close() }
  const onKey = (e: KeyboardEvent) => {
    if (!p.open && (e.key === 'ArrowDown' || e.key === 'Enter')) { e.preventDefault(); p.setOpen(true); return }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(list.length - 1, i + 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
    if (e.key === 'Enter' && list[active] !== undefined) { e.preventDefault(); pick(list[active]) }
  }
  return (
    <div ref={p.ref} className="relative" onKeyDown={onKey}>
      <button type="button" onClick={p.toggle} className={boxCls(p.open)}>
        <span className={`min-w-0 flex-1 truncate ${value ? 'text-ink-900' : 'text-ink-400'}`}>{value || placeholder}</span>
        <ChevronDown className={`size-3.5 shrink-0 text-ink-400 transition-transform duration-150 ${p.open && !p.leaving ? 'rotate-180' : ''}`} />
      </button>
      {p.open && (
        <Pop leaving={p.leaving} className="w-full min-w-[200px]">
          {options.length > SEARCH_FROM && (
            <label className="mb-1 flex items-center gap-2 border-b border-line px-2 pb-1.5 pt-1">
              <Search className="size-3.5 text-ink-400" />
              <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setActive(0) }} placeholder="Search…" className="w-full bg-transparent text-[13px] outline-none" />
            </label>
          )}
          <div className="max-h-60 overflow-y-auto">
            {list.length === 0 && <div className="px-2 py-1.5 text-[12.5px] text-ink-400">No match</div>}
            {list.map((o, i) => (
              <button type="button" key={o || '__empty'} onMouseEnter={() => setActive(i)} onClick={() => pick(o)}
                className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] ${i === active ? 'bg-alt' : ''} ${o ? 'text-ink-900' : 'text-ink-400'}`}>
                <span className="min-w-0 flex-1 truncate">{o || '— (empty)'}</span>
                {o === value && o && <Check className="size-3.5 text-primary" />}
              </button>
            ))}
          </div>
        </Pop>
      )}
    </div>
  )
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const todayIso = () => { const t = new Date(); return iso(t.getFullYear(), t.getMonth(), t.getDate()) }
const shown = (v: string) => { const [y, m, d] = v.split('-'); return `${d}-${m}-${y}` }

/** A date field with our calendar: click anywhere to open it, the icon at the end, Today / Clear. */
export function DatePicker({ value, onChange, placeholder = 'Pick a date', className = '' }: {
  value: string; onChange: (v: string) => void; placeholder?: string; className?: string
}) {
  const p = usePopover()
  const start = value || todayIso()
  const [view, setView] = useState({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 })
  useEffect(() => { if (p.open) { const s = value || todayIso(); setView({ y: Number(s.slice(0, 4)), m: Number(s.slice(5, 7)) - 1 }) } }, [p.open]) // eslint-disable-line react-hooks/exhaustive-deps
  const first = new Date(view.y, view.m, 1)
  const lead = (first.getDay() + 6) % 7 // Monday first
  const days = new Date(view.y, view.m + 1, 0).getDate()
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  const move = (n: number) => setView((v) => { const d = new Date(v.y, v.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() } })
  const pick = (v: string) => { onChange(v); p.close() }
  const today = todayIso()
  return (
    <div ref={p.ref} className="relative">
      <button type="button" onClick={p.toggle} className={`${boxCls(p.open)} ${className}`}>
        <span className={`min-w-0 flex-1 truncate ${value ? 'text-ink-900' : 'text-ink-400'}`}>{value ? shown(value) : placeholder}</span>
        {value && <X className="size-3.5 shrink-0 text-ink-400 hover:text-ink-900" onClick={(e) => { e.stopPropagation(); onChange('') }} />}
        <Calendar className="size-3.5 shrink-0 text-ink-400" />
      </button>
      {p.open && (
        <Pop leaving={p.leaving} className="w-[264px] p-2">
          <div className="mb-1 flex items-center justify-between">
            <button type="button" onClick={() => move(-1)} className="rounded p-1 text-ink-600 hover:bg-alt"><ChevronLeft className="size-4" /></button>
            <div className="text-[13px] font-semibold text-ink-900">{MONTHS[view.m]} {view.y}</div>
            <button type="button" onClick={() => move(1)} className="rounded p-1 text-ink-600 hover:bg-alt"><ChevronRight className="size-4" /></button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] text-ink-400">
            {WEEKDAYS.map((w) => <div key={w} className="py-1">{w}</div>)}
          </div>
          <div key={`${view.y}-${view.m}`} className="pf-tab-in grid grid-cols-7 gap-0.5 text-center text-[12.5px]">
            {cells.map((d, i) => {
              if (d === null) return <div key={`e${i}`} />
              const v = iso(view.y, view.m, d)
              const on = v === value
              return (
                <button type="button" key={v} onClick={() => pick(v)}
                  className={`h-8 rounded transition-colors ${on ? 'bg-primary font-semibold text-white' : v === today ? 'font-semibold text-primary hover:bg-alt' : 'text-ink-900 hover:bg-alt'}`}>{d}</button>
              )
            })}
          </div>
          <div className="mt-1 flex justify-between border-t border-line pt-1.5 text-[12px]">
            <button type="button" onClick={() => pick('')} className="rounded px-2 py-1 text-ink-600 hover:bg-alt">Clear</button>
            <button type="button" onClick={() => pick(today)} className="rounded px-2 py-1 font-semibold text-primary hover:bg-alt">Today</button>
          </div>
        </Pop>
      )}
    </div>
  )
}

/** One month of days to click, with its own month arrows (DateRangePicker's From and To sides). */
function MonthGrid({ title, value, lo, hi, min, max, onPick, startIso }: {
  title: string; value: string; lo: string; hi: string; min?: string; max?: string; onPick: (v: string) => void; startIso: string
}) {
  const [view, setView] = useState({ y: Number(startIso.slice(0, 4)), m: Number(startIso.slice(5, 7)) - 1 })
  const first = new Date(view.y, view.m, 1)
  const lead = (first.getDay() + 6) % 7
  const days = new Date(view.y, view.m + 1, 0).getDate()
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  const move = (n: number) => setView((v) => { const d = new Date(v.y, v.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() } })
  const today = todayIso()
  return (
    <div className="w-[248px]">
      <div className="mb-1 flex items-center justify-between text-[12px]">
        <span className="font-semibold uppercase tracking-wide text-ink-600">{title}</span>
        <span className={value ? 'font-semibold text-ink-900' : 'text-ink-400'}>{value ? shown(value) : 'not set'}</span>
      </div>
      <div className="mb-1 flex items-center justify-between">
        <button type="button" onClick={() => move(-1)} className="rounded p-1 text-ink-600 hover:bg-alt"><ChevronLeft className="size-4" /></button>
        <div className="text-[13px] font-semibold text-ink-900">{MONTHS[view.m]} {view.y}</div>
        <button type="button" onClick={() => move(1)} className="rounded p-1 text-ink-600 hover:bg-alt"><ChevronRight className="size-4" /></button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] text-ink-400">
        {WEEKDAYS.map((w) => <div key={w} className="py-1">{w}</div>)}
      </div>
      <div key={`${view.y}-${view.m}`} className="pf-tab-in grid grid-cols-7 gap-0.5 text-center text-[12.5px]">
        {cells.map((d, i) => {
          if (d === null) return <div key={`e${i}`} />
          const v = iso(view.y, view.m, d)
          const off = (!!min && v < min) || (!!max && v > max)
          const end = v === value
          const inside = !!lo && !!hi && v > lo && v < hi
          return (
            <button type="button" key={v} disabled={off} onClick={() => onPick(v)}
              className={`h-8 rounded transition-colors disabled:cursor-not-allowed disabled:text-ink-300 ${end ? 'bg-primary font-semibold text-white' : inside ? 'bg-primary-soft text-primary' : v === today ? 'font-semibold text-primary hover:bg-alt' : 'text-ink-900 hover:bg-alt'}`}>{d}</button>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Quick picks of the two-click range (2026-12-16, Open PO Working rollout 4): relative to today, Monday-first weeks.
 * Overdue = every day before today (open start).
 */
const RANGE_PRESETS: { key: string; label: string; range: (today: string) => [string, string] }[] = [
  { key: 'overdue', label: 'Overdue', range: (t) => ['', addDaysIso(t, -1)] },
  { key: 'today', label: 'Today', range: (t) => [t, t] },
  { key: 'tomorrow', label: 'Tomorrow', range: (t) => [addDaysIso(t, 1), addDaysIso(t, 1)] },
  { key: 'next7', label: 'Next 7 days', range: (t) => [t, addDaysIso(t, 6)] },
  { key: 'week', label: 'This week', range: (t) => { const wd = (new Date(`${t}T00:00:00`).getDay() + 6) % 7; return [addDaysIso(t, -wd), addDaysIso(t, 6 - wd)] } },
  { key: 'month', label: 'This month', range: (t) => { const y = Number(t.slice(0, 4)); const m = Number(t.slice(5, 7)) - 1; return [iso(y, m, 1), iso(y, m, new Date(y, m + 1, 0).getDate())] } },
]
function addDaysIso(v: string, n: number) { const d = new Date(`${v}T00:00:00`); d.setDate(d.getDate() + n); return iso(d.getFullYear(), d.getMonth(), d.getDate()) }
const shortDay = (v: string) => new Date(`${v}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
/** '12 Dec – 18 Dec', one day = '12 Dec', open ends '… – 18 Dec' (rollout 4). */
const rangeText = (from: string, to: string) => (from && from === to ? shortDay(from) : `${from ? shortDay(from) : '…'} – ${to ? shortDay(to) : '…'}`)

/**
 * The two-click range (Open PO Working rollout 4): one calendar of two months side by side; the first click sets the
 * start, the second the end (an earlier second click swaps them; the same day twice = that one day); quick picks on the
 * left. Days between are shaded while choosing.
 */
function TwoClickRange({ from, to, onChange, onDone }: { from: string; to: string; onChange: (from: string, to: string) => void; onDone: () => void }) {
  const today = todayIso()
  const start = from || to || today
  const [view, setView] = useState({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 })
  const [pending, setPending] = useState<string | null>(null)
  const [hover, setHover] = useState('')
  const move = (n: number) => setView((v) => { const d = new Date(v.y, v.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() } })
  const pick = (v: string) => {
    if (pending === null) { setPending(v); onChange(v, '') ; return }
    const [a, b] = v < pending ? [v, pending] : [pending, v]
    setPending(null); onChange(a, b)
  }
  const lo = pending !== null ? (hover && hover < pending ? hover : pending) : from
  const hi = pending !== null ? (hover && hover > pending ? hover : pending) : to
  const month = (y: number, m: number) => {
    const lead = (new Date(y, m, 1).getDay() + 6) % 7
    const days = new Date(y, m + 1, 0).getDate()
    const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)] as (number | null)[]
    return (
      <div className="w-[232px]">
        <div className="mb-1 text-center text-[13px] font-semibold text-ink-900">{MONTHS[m]} {y}</div>
        <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] text-ink-400">{WEEKDAYS.map((w) => <div key={w} className="py-1">{w}</div>)}</div>
        <div className="grid grid-cols-7 gap-y-0.5 text-center text-[12.5px]" onMouseLeave={() => setHover('')}>
          {cells.map((d, i) => {
            if (d === null) return <div key={`e${i}`} />
            const v = iso(y, m, d)
            const end = v === lo || v === hi
            const inside = !!lo && !!hi && v > lo && v < hi
            return (
              <button type="button" key={v} onClick={() => pick(v)} onMouseEnter={() => setHover(v)}
                className={`h-8 transition-colors ${end ? 'rounded bg-primary font-semibold text-white' : inside ? 'bg-primary-soft text-primary' : v === today ? 'rounded font-semibold text-primary hover:bg-alt' : 'rounded text-ink-900 hover:bg-alt'}`}>{d}</button>
            )
          })}
        </div>
      </div>
    )
  }
  const next = new Date(view.y, view.m + 1, 1)
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <div className="flex flex-row flex-wrap gap-1 sm:w-[118px] sm:flex-col sm:border-r sm:border-line sm:pr-3">
        {RANGE_PRESETS.map((q) => {
          const [a, b] = q.range(today)
          const on = a === from && b === to && pending === null
          return (
            <button type="button" key={q.key} onClick={() => { setPending(null); onChange(a, b) }}
              className={`rounded-md px-2 py-1.5 text-left text-[12.5px] transition-colors ${on ? 'bg-primary-soft font-semibold text-primary' : 'text-ink-600 hover:bg-alt hover:text-ink-900'}`}>{q.label}</button>
          )
        })}
      </div>
      <div>
        <div className="relative flex gap-4">
          <button type="button" onClick={() => move(-1)} className="absolute -top-0.5 left-0 rounded p-1 text-ink-600 hover:bg-alt" aria-label="Previous month"><ChevronLeft className="size-4" /></button>
          <button type="button" onClick={() => move(1)} className="absolute -top-0.5 right-0 rounded p-1 text-ink-600 hover:bg-alt" aria-label="Next month"><ChevronRight className="size-4" /></button>
          <div key={`${view.y}-${view.m}`} className="pf-tab-in flex flex-col gap-4 sm:flex-row">
            {month(view.y, view.m)}
            <div className="hidden sm:block">{month(next.getFullYear(), next.getMonth())}</div>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-[12px]">
          <span className="text-ink-400">{pending !== null ? 'Now pick the end day' : from || to ? rangeText(from, to) : 'Pick the start day'}</span>
          <span className="flex gap-1">
            <button type="button" onClick={() => { setPending(null); onChange('', '') }} className="rounded px-2 py-1 text-ink-600 hover:bg-alt">Clear</button>
            <button type="button" onClick={() => { if (pending !== null) { setPending(null); onChange(pending, pending) } onDone() }} className="rounded bg-primary px-3 py-1 font-semibold text-white hover:opacity-90">Done</button>
          </span>
        </div>
      </div>
    </div>
  )
}

/**
 * A from - to date range in ONE field (2026-11-03, user: "when I click one, two come side by side"): the field opens
 * two calendars next to each other, From on the left and To on the right, each with its own month; the days between
 * are shaded, To cannot be before From. Values YYYY-MM-DD ('' = open end). Done closes it; Clear empties both.
 */
export function DateRangePicker({ from, to, onChange, placeholder = 'From → To', className = '', presets = false }: {
  from: string; to: string; onChange: (from: string, to: string) => void; placeholder?: string; className?: string
  /** 2026-12-16 (Open PO Working rollout 4): one two-month calendar, two clicks, quick picks; off = From and To calendars as before. */
  presets?: boolean
}) {
  const p = usePopover()
  const text = from || to ? (presets ? rangeText(from, to) : `${from ? shown(from) : '…'} → ${to ? shown(to) : '…'}`) : placeholder
  const today = todayIso()
  return (
    <div ref={p.ref} className="relative">
      <button type="button" onClick={p.toggle} className={`${boxCls(p.open)} ${className}`}>
        <span className={`min-w-0 flex-1 truncate ${from || to ? 'text-ink-900' : 'text-ink-400'}`}>{text}</span>
        {(from || to) && <X className="size-3.5 shrink-0 text-ink-400 hover:text-ink-900" onClick={(e) => { e.stopPropagation(); onChange('', '') }} />}
        <Calendar className="size-3.5 shrink-0 text-ink-400" />
      </button>
      {p.open && (
        <Pop leaving={p.leaving} className="w-max p-3">
          {presets ? <TwoClickRange from={from} to={to} onChange={onChange} onDone={p.close} /> : <>
          <div className="flex flex-col gap-4 sm:flex-row">
            <MonthGrid title="From" value={from} lo={from} hi={to} max={to || undefined} startIso={from || today} onPick={(v) => onChange(v, to)} />
            <div className="hidden w-px bg-line sm:block" />
            <MonthGrid title="To" value={to} lo={from} hi={to} min={from || undefined} startIso={to || from || today} onPick={(v) => onChange(from, v)} />
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-[12px]">
            <button type="button" onClick={() => onChange('', '')} className="rounded px-2 py-1 text-ink-600 hover:bg-alt">Clear</button>
            <button type="button" onClick={p.close} className="rounded bg-primary px-3 py-1 font-semibold text-white hover:opacity-90">Done</button>
          </div>
          </>}
        </Pop>
      )}
    </div>
  )
}

export interface OptionGroup {
  label: string
  items: { value: string; label: string }[]
  /** Folded until its title is clicked (user, 2026-10-22: API / Email are rarely used, keep them inside). */
  collapsible?: boolean
}

/**
 * A single-choice dropdown with groups (2026-10-22, Manual Upload channels: Recent, then API / Email folded): the same
 * look and open / close animation as SelectBox. A search box on top looks through every group (groups with a match
 * open by themselves); a folded group opens / closes smoothly on a click of its title; arrow keys + Enter move through
 * the items that are showing. Empty groups are left out.
 */
export function GroupedSelect({ value, groups, onChange, placeholder = '—', emptyLabel }: {
  value: string; groups: OptionGroup[]; onChange: (v: string) => void; placeholder?: string
  /** 2026-11-25: an empty choice on top (e.g. '— None —'): picking it clears the value. Left out = none offered. */
  emptyLabel?: string
}) {
  const p = usePopover()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [active, setActive] = useState(0)
  const f = q.trim().toLowerCase()
  const shown = groups
    .map((g) => ({ ...g, items: f ? g.items.filter((it) => it.label.toLowerCase().includes(f)) : g.items }))
    .filter((g) => g.items.length)
  // Searching opens every group with a match; otherwise a folded group shows only when opened.
  const isOpen = (g: OptionGroup) => !g.collapsible || !!f || open.has(g.label)
  const visible = shown.flatMap((g) => (isOpen(g) ? g.items : []))
  const all = groups.flatMap((g) => g.items)
  useEffect(() => {
    if (!p.open) return
    setQ('')
    // The picked channel's folded group opens with the list, so the tick is in view.
    const home = groups.find((g) => g.collapsible && g.items.some((it) => it.value === value))
    setOpen(home ? new Set([home.label]) : new Set())
    setActive(0)
  }, [p.open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setActive(0), [f])
  const current = all.find((it) => it.value === value)
  const pick = (v: string) => { onChange(v); p.close() }
  const toggleGroup = (label: string) => setOpen((s) => { const x = new Set(s); if (x.has(label)) x.delete(label); else x.add(label); return x })
  const onKey = (e: KeyboardEvent) => {
    if (!p.open && (e.key === 'ArrowDown' || e.key === 'Enter')) { e.preventDefault(); p.setOpen(true); return }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(visible.length - 1, i + 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
    if (e.key === 'Enter' && visible[active]) { e.preventDefault(); pick(visible[active].value) }
  }
  let n = 0
  return (
    <div ref={p.ref} className="relative" onKeyDown={onKey}>
      <button type="button" onClick={p.toggle} className={boxCls(p.open)}>
        <span className={`min-w-0 flex-1 truncate ${current ? 'text-ink-900' : 'text-ink-400'}`}>{current?.label ?? placeholder}</span>
        <ChevronDown className={`size-3.5 shrink-0 text-ink-400 transition-transform duration-150 ${p.open && !p.leaving ? 'rotate-180' : ''}`} />
      </button>
      {p.open && (
        <Pop leaving={p.leaving} className="w-full min-w-[260px]">
          <label className="mb-1 flex items-center gap-2 border-b border-line px-2 pb-1.5 pt-1">
            <Search className="size-3.5 text-ink-400" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="w-full bg-transparent text-[13px] outline-none" />
            {q && <X className="size-3.5 shrink-0 cursor-pointer text-ink-400 hover:text-ink-900" onClick={() => setQ('')} />}
          </label>
          <div className="max-h-80 overflow-y-auto">
            {emptyLabel && !f && (
              <button type="button" onClick={() => pick('')} className={`flex w-full items-center rounded px-2 py-1.5 text-left text-[12.5px] italic hover:bg-alt ${value ? 'text-ink-400' : 'font-semibold text-primary'}`}>{emptyLabel}</button>
            )}
            {!shown.length && <div className="px-2 py-1.5 text-[12.5px] text-ink-400">No match</div>}
            {shown.map((g, gi) => {
              const expanded = isOpen(g)
              const items = g.items.map((it) => {
                const i = expanded ? n++ : -1
                return (
                  <button type="button" key={`${g.label}:${it.value}`} onMouseEnter={() => i >= 0 && setActive(i)} onClick={() => pick(it.value)}
                    className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] text-ink-900 transition-colors duration-100 ${i === active ? 'bg-alt' : ''} ${g.collapsible ? 'pl-5' : ''}`}>
                    <span className="min-w-0 flex-1 truncate">{it.label}</span>
                    {it.value === value && <Check className="size-3.5 shrink-0 text-primary" />}
                  </button>
                )
              })
              return (
                <div key={g.label} className={gi ? 'mt-1 border-t border-line pt-1' : ''}>
                  {g.collapsible ? (
                    <button type="button" onClick={() => toggleGroup(g.label)}
                      className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-600 hover:bg-alt">
                      <ChevronRight className={`size-3.5 transition-transform duration-200 ${expanded ? 'rotate-90' : ''}`} />
                      <span className="flex-1">{g.label}</span>
                      <span className="rounded-full bg-alt px-1.5 text-[10px] text-ink-400">{g.items.length}</span>
                    </button>
                  ) : g.label ? (
                    <div className="px-2 pb-0.5 pt-1 text-[10.5px] font-semibold uppercase tracking-wide text-ink-400">{g.label}</div>
                  ) : null}
                  {/* Height animates from 0 to its content: grid rows 0fr -> 1fr. */}
                  <div className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                    <div className="overflow-hidden">{items}</div>
                  </div>
                </div>
              )
            })}
          </div>
        </Pop>
      )}
    </div>
  )
}

/**
 * A single-choice dropdown of main rows with their children folded under them (2026-11-12, Bulk Orders warehouse:
 * main = mother warehouse, children = its child warehouses). Main rows and children can both be picked; the arrow on a
 * main row opens / closes its children smoothly. The search box looks through every row: a main row shows when it or
 * one of its children matches, and opens by itself when a child matches. The picked child's main row opens with the list.
 */
export function TreeSelect({ value, options, onChange, placeholder = '—', searchPlaceholder = 'Search…', noMatch = 'No match' }: {
  value: string; options: TreeOption[]; onChange: (v: string) => void; placeholder?: string; searchPlaceholder?: string; noMatch?: string
}) {
  const p = usePopover()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [active, setActive] = useState(0)
  const f = q.trim().toLowerCase()
  const shown = useMemo(() => treeRows(options, q), [options, q])
  const isOpen = (r: TreeRow) => r.childHit || open.has(r.main.value)
  const visible = shown.flatMap((r) => [r.main, ...(isOpen(r) ? r.children : [])])
  useEffect(() => {
    if (!p.open) return
    setQ('')
    const mine = options.find((o) => o.value === value)
    setOpen(mine?.parent ? new Set([mine.parent]) : new Set())
    setActive(0)
  }, [p.open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setActive(0), [f])
  const current = options.find((o) => o.value === value)
  const pick = (v: string) => { onChange(v); p.close() }
  const toggle = (v: string) => setOpen((s) => { const x = new Set(s); if (x.has(v)) x.delete(v); else x.add(v); return x })
  const onKey = (e: KeyboardEvent) => {
    if (!p.open && (e.key === 'ArrowDown' || e.key === 'Enter')) { e.preventDefault(); p.setOpen(true); return }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(visible.length - 1, i + 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
    if (e.key === 'ArrowRight' && visible[active] && shown.some((r) => r.main.value === visible[active].value && r.total > 0)) { e.preventDefault(); setOpen((s) => new Set(s).add(visible[active].value)) }
    if (e.key === 'ArrowLeft' && visible[active] && open.has(visible[active].value)) { e.preventDefault(); toggle(visible[active].value) }
    if (e.key === 'Enter' && visible[active]) { e.preventDefault(); pick(visible[active].value) }
  }
  const row = (o: TreeOption, i: number, child: boolean) => (
    <button type="button" key={o.value} onMouseEnter={() => setActive(i)} onClick={() => pick(o.value)}
      className={`flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] transition-colors duration-100 ${i === active ? 'bg-alt' : ''} ${child ? 'pl-8' : ''}`}>
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-mono ${child ? 'text-ink-600' : 'font-semibold text-ink-900'}`}>{o.label}</span>
        {o.sub && <span className="block truncate text-[11.5px] text-ink-400">{o.sub}</span>}
      </span>
      {o.value === value && <Check className="size-3.5 shrink-0 text-primary" />}
    </button>
  )
  let n = 0
  return (
    <div ref={p.ref} className="relative" onKeyDown={onKey}>
      <button type="button" onClick={p.toggle} className={boxCls(p.open)}>
        <span className={`min-w-0 flex-1 truncate ${current ? 'text-ink-900' : 'text-ink-400'}`}>
          {current ? <><span className="font-mono">{current.label}</span>{current.sub ? <span className="text-ink-400"> · {current.sub}</span> : null}</> : placeholder}
        </span>
        <ChevronDown className={`size-3.5 shrink-0 text-ink-400 transition-transform duration-150 ${p.open && !p.leaving ? 'rotate-180' : ''}`} />
      </button>
      {p.open && (
        <Pop leaving={p.leaving} className="w-full min-w-[300px]">
          <label className="mb-1 flex items-center gap-2 border-b border-line px-2 pb-1.5 pt-1">
            <Search className="size-3.5 text-ink-400" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchPlaceholder} className="w-full bg-transparent text-[13px] outline-none" />
            {q && <X className="size-3.5 shrink-0 cursor-pointer text-ink-400 hover:text-ink-900" onClick={() => setQ('')} />}
          </label>
          <div className="max-h-80 overflow-y-auto">
            {!shown.length && <div className="px-2 py-1.5 text-[12.5px] text-ink-400">{noMatch}</div>}
            {shown.map((r) => {
              const expanded = isOpen(r)
              const mi = n++
              const children = r.children.map((c) => row(c, expanded ? n++ : -1, true))
              return (
                <div key={r.main.value}>
                  <div className="flex items-center">
                    {r.total ? (
                      <button type="button" aria-label="Show child warehouses" onClick={() => toggle(r.main.value)}
                        className="flex shrink-0 items-center gap-0.5 rounded px-1 py-1.5 text-ink-400 hover:bg-alt hover:text-ink-900">
                        <ChevronRight className={`size-3.5 transition-transform duration-200 ${expanded ? 'rotate-90' : ''}`} />
                        <span className="rounded-full bg-alt px-1.5 text-[10px]">{r.total}</span>
                      </button>
                    ) : <span className="w-[42px] shrink-0" />}
                    {row(r.main, mi, false)}
                  </div>
                  {r.total > 0 && (
                    // Height animates from 0 to its content: grid rows 0fr -> 1fr.
                    <div className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                      <div className="flex flex-col overflow-hidden">{children}</div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </Pop>
      )}
    </div>
  )
}
