import { useEffect, useState } from 'react'

/*
 * Ring chart for a part-to-whole split (Analytics, 2026-12-15, user: "circles, smoother"; then "hover was bad and it
 * adjusts badly when the sidebar opens"). Plain SVG circles in a fixed viewBox, so it scales with its card at once (no
 * measuring / re-drawing while the sidebar slides). Hover a slice or a legend row: that slice grows a little, the rest
 * fade, and the centre shows its label, number and share (no floating box over the ring). Click = onPick. Colours by
 * meaning (Slice.color) or by position (SERIES), grey for Other; the legend always carries label, number and share.
 */

export type VizColor = 'blue' | 'orange' | 'aqua' | 'yellow' | 'violet' | 'pink' | 'green' | 'grey'
/** fill = any CSS colour (a page's own token, e.g. var(--pa-soh)); wins over color. */
export interface Slice { key: string; label: string; value: number; other?: boolean; color?: VizColor; fill?: string }

/** Default order for a plain share ring (checked: neighbours stay apart, also for colour-blind eyes). */
const SERIES: VizColor[] = ['blue', 'orange', 'aqua', 'yellow', 'violet']
const colorOf = (s: Slice, i: number) => (!s.other && s.fill) || `var(--color-viz-${s.other ? 'grey' : s.color ?? SERIES[i % SERIES.length]})`

const SIZE = 120
const R = 48
const W = 13
const GAP = 0.9 // % of the ring left empty between slices

export function Donut({ slices, format, center, centerSub, onPick, empty = 'Nothing in this period' }: {
  slices: Slice[]; format: (n: number) => string; center: string; centerSub: string; onPick?: (s: Slice) => void; empty?: string
}) {
  const [hover, setHover] = useState<string | null>(null)
  const [drawn, setDrawn] = useState(false)
  useEffect(() => { const id = requestAnimationFrame(() => setDrawn(true)); return () => cancelAnimationFrame(id) }, [])
  const total = slices.reduce((t, s) => t + s.value, 0)
  if (!total) return <div className="flex h-[168px] items-center justify-center text-[12.5px] text-ink-400">{empty}</div>

  const live = slices.filter((s) => s.value > 0)
  const gap = live.length > 1 ? GAP : 0
  let start = 0
  const arcs = slices.map((s, i) => {
    const pct = (s.value / total) * 100
    const arc = { s, i, pct, start, len: Math.max(pct - gap, s.value > 0 ? 0.4 : 0) }
    start += pct
    return arc
  })
  const hot = arcs.find((a) => a.s.key === hover)
  const pctText = (p: number) => (p >= 0.5 ? `${Math.round(p)}%` : '<1%')

  return (
    <div className="@container">
      <div className="flex flex-col items-center gap-4 @[380px]:flex-row">
        <div className="relative aspect-square w-[150px] shrink-0 @[380px]:w-[160px]">
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="size-full -rotate-90 overflow-visible" onMouseLeave={() => setHover(null)}>
            <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" style={{ stroke: 'var(--color-alt)', strokeWidth: W }} />
            {arcs.filter((a) => a.s.value > 0).map((a) => {
              const on = hover === a.s.key
              return (
                <circle key={a.s.key} cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" pathLength={100}
                  strokeDasharray={`${drawn ? a.len : 0} 100`} strokeDashoffset={-a.start}
                  onMouseEnter={() => setHover(a.s.key)} onClick={() => onPick?.(a.s)}
                  style={{
                    stroke: colorOf(a.s, a.i), strokeWidth: on ? W + 5 : W, opacity: hover && !on ? 0.3 : 1,
                    cursor: onPick ? 'pointer' : 'default',
                    transition: 'stroke-dasharray 700ms cubic-bezier(0.22, 1, 0.36, 1), stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1), stroke-width 180ms ease-out, opacity 180ms ease-out',
                  }}>
                  <title>{`${a.s.label}: ${format(a.s.value)} (${pctText(a.pct)})`}</title>
                </circle>
              )
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            {hot ? (
              <>
                <span className="tnum text-[17px] font-semibold leading-tight text-ink-900">{format(hot.s.value)}</span>
                <span className="tnum text-[11px] font-medium" style={{ color: colorOf(hot.s, hot.i) }}>{pctText(hot.pct)}</span>
                <span className="mt-0.5 line-clamp-2 text-[10px] leading-tight text-ink-400">{hot.s.label}</span>
              </>
            ) : (
              <>
                <span className="tnum text-[18px] font-semibold leading-tight text-ink-900">{center}</span>
                <span className="text-[10.5px] text-ink-400">{centerSub}</span>
              </>
            )}
          </div>
        </div>
        <ul className="w-full min-w-0 flex-1 space-y-0.5">
          {arcs.map((a) => (
            <li key={a.s.key}>
              <button type="button" disabled={!onPick || !a.s.value} onClick={() => onPick?.(a.s)}
                onMouseEnter={() => setHover(a.s.key)} onMouseLeave={() => setHover(null)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] transition-[background-color,opacity] duration-150 ${
                  hover && hover !== a.s.key ? 'opacity-45' : ''} ${hover === a.s.key ? 'bg-alt' : ''} ${onPick && a.s.value ? 'hover:bg-alt' : 'cursor-default'}`}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorOf(a.s, a.i) }} />
                <span className="min-w-0 flex-1 truncate text-ink-600" title={a.s.label}>{a.s.label}</span>
                <span className="tnum font-medium text-ink-900">{format(a.s.value)}</span>
                <span className="tnum w-10 text-right text-[11.5px] text-ink-400">{a.s.value ? pctText(a.pct) : '0%'}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
