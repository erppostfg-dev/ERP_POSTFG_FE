import { useState } from 'react'
import { PA_COLOR, paStageColor } from '../../../../constants/planningAnalytics'
import { SR_TEXT } from '../../../../constants/stockReport'
import { isOutPart, type Stack } from '../../../../lib/stockReport'

/*
 * Horizontal stacked bars (Planning Analytics > Stock report, 2026-12-17): one bar per row, one part per stock type in
 * its stage colour (paStageColor: --pa-* in index.css, light and dark), rows not in the totals as striped grey parts after them (shown
 * apart, never in the number on the right). Hover a bar for its parts; click = onPick. Used for groups, SKUs, locations.
 */

const STRIPES = `repeating-linear-gradient(45deg, ${PA_COLOR.out} 0 3px, transparent 3px 6px)`
const partFill = (p: string) => (isOutPart(p) ? STRIPES : paStageColor(p))

export function Swatch({ part }: { part: string }) {
  return <span aria-hidden className="inline-block size-2.5 shrink-0 rounded-[3px] border border-line/60" style={{ background: partFill(part) }} />
}

export default function StackedBars({ rows, labelOf, partLabel, format, onPick, empty }: {
  rows: Stack[]
  labelOf?: (key: string) => { label: string; sub?: string }
  partLabel: (part: string) => string
  format: (v: number) => string
  onPick?: (key: string) => void
  empty: string
}) {
  const [tip, setTip] = useState<{ i: number; x: number; y: number } | null>(null)
  if (!rows.length) return <div className="py-8 text-center text-[12.5px] text-ink-400">{empty}</div>
  const pos = (v: number) => Math.max(0, v)
  const max = Math.max(1, ...rows.map((r) => r.parts.reduce((t, p) => t + pos(p.value), 0)))
  const legend = [...new Set(rows.flatMap((r) => r.parts.filter((p) => p.value > 0).map((p) => p.key)))]
    .sort((a, b) => Number(isOutPart(a)) - Number(isOutPart(b)))
  const hovered = tip ? rows[tip.i] : null

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-ink-600">
        {legend.map((p) => <span key={p} className="inline-flex items-center gap-1.5"><Swatch part={p} />{partLabel(p)}</span>)}
      </div>
      <div className="space-y-1.5" onMouseLeave={() => setTip(null)}>
        {rows.map((r, i) => {
          const l = labelOf?.(r.key) ?? { label: r.key }
          return (
            <button key={r.key} type="button" disabled={!onPick} onClick={() => onPick?.(r.key)}
              onMouseMove={(e) => setTip({ i, x: e.clientX, y: e.clientY })} onFocus={(e) => { const b = e.currentTarget.getBoundingClientRect(); setTip({ i, x: b.left + b.width / 2, y: b.bottom }) }} onBlur={() => setTip(null)}
              className={`grid w-full grid-cols-[minmax(90px,180px)_1fr_auto] items-center gap-2.5 rounded px-1 py-0.5 text-left text-[12px] ${onPick ? 'cursor-pointer hover:bg-alt' : 'cursor-default'}`}>
              <span className="min-w-0 truncate text-ink-900" title={l.sub ? `${l.label} · ${l.sub}` : l.label}>
                {l.label}{l.sub && <span className="ml-1 text-ink-400">{l.sub}</span>}
              </span>
              <span className="flex h-4 overflow-hidden rounded-[3px] bg-alt">
                {r.parts.map((p) => p.value > 0 && (
                  <span key={p.key} className="h-full transition-[width] duration-300" style={{ width: `${(pos(p.value) / max) * 100}%`, background: partFill(p.key) }} />
                ))}
              </span>
              <span className="tnum whitespace-nowrap text-right text-ink-900">
                {format(r.counted)}{r.out > 0 && <span className="ml-1 text-ink-400">+{format(r.out)}</span>}
              </span>
            </button>
          )
        })}
      </div>
      {hovered && tip && (
        <div className="pointer-events-none fixed z-50 max-w-[300px] rounded-md border border-line bg-surface px-3 py-2 text-[11.5px] shadow-lg"
          style={{ left: Math.min(tip.x + 14, window.innerWidth - 310), top: Math.min(tip.y + 14, window.innerHeight - 160) }}>
          <div className="mb-1 font-semibold text-ink-900">{(labelOf?.(hovered.key) ?? { label: hovered.key }).label}</div>
          {hovered.parts.map((p) => (
            <div key={p.key} className={`flex items-center justify-between gap-4 ${isOutPart(p.key) ? 'text-ink-400' : 'text-ink-600'}`}>
              <span className="inline-flex items-center gap-1.5"><Swatch part={p.key} />{partLabel(p.key)}</span>
              <span className="tnum">{format(p.value)}</span>
            </div>
          ))}
          {hovered.parts.length > 1 && <div className="mt-1 flex justify-between gap-4 border-t border-line pt-1 font-semibold text-ink-900"><span>{SR_TEXT.COUNTED}</span><span className="tnum">{format(hovered.counted)}</span></div>}
        </div>
      )}
    </div>
  )
}
