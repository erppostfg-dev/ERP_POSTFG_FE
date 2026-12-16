import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Check, X } from 'lucide-react'

/*
 * Smooth UI (2026-12-16, user: "no ups and downs when clicking; ticking checkboxes makes the UI shift left, right, up or
 * down"). Things that come and go float ABOVE the page instead of being put into it, so nothing on the page moves:
 *  - SelectionBar: the actions for ticked rows, at the bottom of the screen; slides up on the first tick, away on Clear.
 *  - FloatingNote: the result of an action ("Done", "Could not ..."), a small card at the top right; fades by itself.
 */

/** Keeps showing the last content while the bar slides away (so it does not go blank mid-animation). */
const useLast = <T,>(value: T, keep: boolean) => {
  const last = useRef(value)
  if (keep) last.current = value
  return keep ? value : last.current
}

export function SelectionBar({ count, onClear, children, note, clearLabel = 'Clear' }: {
  /** Rows ticked; 0 = the bar is hidden. */
  count: number
  onClear: () => void
  /** The page's buttons for the ticked rows. */
  children?: ReactNode
  /** Warnings / a remark box / a confirm step, shown above the buttons inside the bar. */
  note?: ReactNode
  clearLabel?: string
}) {
  const open = count > 0
  // Room under the last rows while the bar is up (added at the bottom, so nothing above moves).
  useEffect(() => {
    if (!open) return
    document.body.classList.add('pf-bar-open')
    return () => document.body.classList.remove('pf-bar-open')
  }, [open])
  const shownCount = useLast(count, open)
  const shownChildren = useLast(children, open)
  const shownNote = useLast(note, open)
  if (typeof document === 'undefined') return null
  return createPortal(
    <div aria-hidden={!open}
      className={`pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4 transition-[transform,opacity] duration-300 ease-out ${open ? 'translate-y-0 opacity-100' : 'translate-y-[calc(100%+1rem)] opacity-0'}`}>
      <div className={`flex max-w-[min(1100px,100%)] flex-col gap-2 rounded-[var(--radius-card)] border border-line bg-surface px-3 py-2.5 text-[12.5px] shadow-xl ${open ? 'pointer-events-auto' : ''}`}>
        {shownNote && <div className="space-y-2">{shownNote}</div>}
        <div className="flex flex-wrap items-center gap-2">
          <span className="tnum rounded-full bg-primary-soft px-2.5 py-1 font-semibold text-primary">{shownCount} selected</span>
          <button type="button" onClick={onClear} tabIndex={open ? 0 : -1} className="rounded-md px-2 py-1 text-ink-600 transition-colors hover:bg-alt hover:text-ink-900">{clearLabel}</button>
          <span className="mx-1 h-5 w-px bg-line" />
          {shownChildren}
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** A warning line inside the SelectionBar. */
export function BarWarn({ children }: { children: ReactNode }) {
  return <div className="flex items-center gap-2 rounded-md bg-warn-soft px-2.5 py-1.5 text-warn"><AlertTriangle className="size-4 shrink-0" />{children}</div>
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
