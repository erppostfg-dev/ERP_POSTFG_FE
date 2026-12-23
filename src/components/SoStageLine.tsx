import type { SoStageInfo } from '../api/poReview'
import { SO_PART_LABEL, SO_STAGE_TEXT as T } from '../constants/poReview'
import { istDateTime } from '../lib/time'

/** Re-punch v2 step 1 (2026-12-23): the sale order's stage in Uniware (order status, packages, where it was read) and who approves. */
export function SoStageLine({ s }: { s: SoStageInfo }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-900">
        <span className="font-semibold">{T.TITLE}</span>
        <span>{T.ORDER(s.soStatus)}</span>
        <span className="text-ink-600">{s.packages.length ? `${T.PACKAGES(s.packages.length)}: ${s.packages.map((p) => `${p.code} ${p.status}`).join(', ')}` : T.NO_PACKAGES}</span>
        <span className="text-[11.5px] text-ink-400">{T.SOURCE[s.source] ?? s.source} · {istDateTime(s.readAt)}</span>
      </div>
      {s.parts.length > 0 && <div className="text-ink-600">{T.APPROVES(s.parts.map((p) => SO_PART_LABEL[p]).join(' + '))}</div>}
    </div>
  )
}
