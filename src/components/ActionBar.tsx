import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Check, X } from 'lucide-react'

/*
 * Smooth UI (2026-12-16, user: "no ups and downs when clicking; ticking checkboxes makes the UI shift"; the bar must stay
 * at the TOP, not float at the bottom):
 *  - ActionBar: one strip above the table that is ALWAYS there with the same height. Nothing ticked = a quiet hint;
 *    ticked = "n selected · Clear · the page's buttons". Only what is inside changes, so the table never moves.
 *    A confirm / remark step replaces the buttons inside the same strip (no new line).
 *  - FloatingNote: the result of an action as a small card at the top right that fades by itself (errors stay until
 *    closed), instead of a line pushed into the page.
 */

export function ActionBar({ count, onClear, children, aside, showCount = true, hint = 'Tick rows to act on several at once' }: {
  count: number
  onClear: () => void
  /** The page's buttons for the ticked rows (or its confirm / remark step). */
  children?: ReactNode
  /** Shown while nothing is ticked. */
  hint?: ReactNode
  /** Always at the right end, ticked or not (e.g. the 'already in Uniware' chip). */
  aside?: ReactNode
  /** false = the page shows 'n selected · Clear' elsewhere (beside Filters). */
  showCount?: boolean
}) {
  const on = count > 0
  return (
    <div className={`flex min-h-[52px] flex-wrap items-center gap-2 rounded-[var(--radius)] border px-3 py-1.5 text-[12.5px] transition-colors duration-200 ${on ? 'border-primary/30 bg-primary-soft/40' : 'border-dashed border-line'}`}>
      {on ? (
        <div key="on" className="pf-fade-in flex flex-wrap items-center gap-2">
          {showCount && (<>
            <span className="tnum rounded-full bg-primary-soft px-2.5 py-1 font-semibold text-primary">{count} selected</span>
            <button type="button" onClick={onClear} className="rounded-md px-2 py-1 text-ink-600 transition-colors hover:bg-alt hover:text-ink-900">Clear</button>
            <span className="mx-1 h-5 w-px bg-line" />
          </>)}
          {children}
        </div>
      ) : (
        <span key="off" className="pf-fade-in text-ink-400">{hint}</span>
      )}
      {aside && <div className="ml-auto">{aside}</div>}
    </div>
  )
}

/** A short warning inside the ActionBar row. */
export function BarWarn({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 rounded-md bg-warn-soft px-2 py-1 text-warn"><AlertTriangle className="size-3.5 shrink-0" />{children}</span>
}

/** Keeps showing the last value while a card fades away. */
const useLast = <T,>(value: T, keep: boolean) => {
  const last = useRef(value)
  if (keep) last.current = value
  return keep ? value : last.current
}

const NOTE_MS = 8000
export function FloatingNote({ text, tone = 'ok', onClose }: { text: string | null | undefined; tone?: 'ok' | 'warn' | 'crit'; onClose: () => void }) {
  const open = !!text
  const shown = useLast(text, open)
  const shownTone = useLast(tone, open)
  const [hover, setHover] = useState(false)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!open || hover || tone === 'crit') return
    const t = setTimeout(() => close.current(), NOTE_MS)
    return () => clearTimeout(t)
  }, [open, hover, text, tone])
  if (typeof document === 'undefined') return null
  const cls = shownTone === 'ok' ? 'border-ok/30 text-ok' : shownTone === 'warn' ? 'border-warn/40 text-warn' : 'border-crit/40 text-crit'
  return createPortal(
    <div aria-live="polite" aria-hidden={!open}
      className={`pointer-events-none fixed right-4 top-16 z-50 w-[min(420px,calc(100vw-2rem))] transition-[transform,opacity] duration-300 ease-out ${open ? 'translate-x-0 opacity-100' : 'translate-x-4 opacity-0'}`}>
      <div onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
        className={`flex items-start gap-2 rounded-[var(--radius-card)] border bg-surface px-3 py-2.5 text-[12.5px] shadow-lg ${cls} ${open ? 'pointer-events-auto' : ''}`}>
        {shownTone === 'ok' ? <Check className="mt-0.5 size-4 shrink-0" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" />}
        <span className="flex-1 text-ink-900">{shown}</span>
        <button type="button" onClick={onClose} tabIndex={open ? 0 : -1} className="text-ink-400 hover:text-ink-900"><X className="size-4" /></button>
      </div>
    </div>,
    document.body,
  )
}
