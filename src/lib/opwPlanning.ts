import type { OpwMfgRequest } from '../api/poWorking'
import { OPW_PLANNING_TEXT as P } from '../constants/poWorking'

/* Open PO Working planning requests (2026-12-17): shared by the SKU short drawer and the Planning requests tab. */

const num = (v: number) => v.toLocaleString('en-IN')
const fmtShort = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '—')

export type PlanningState = 'open' | 'planned' | 'cannot' | 'cancelled'

export const planningState = (x: OpwMfgRequest): PlanningState => (
  x.status === 'cancelled' ? 'cancelled' : x.planningStatus === 'planned' ? 'planned' : x.planningStatus === 'cannot' ? 'cannot' : 'open')

/** What planning said (or that they have not yet), as a badge. */
export const planningBadge = (x: OpwMfgRequest): { tone: 'neutral' | 'ok' | 'crit' | 'info'; text: string } => {
  const s = planningState(x)
  return s === 'cancelled' ? { tone: 'neutral', text: P.STATUS.cancelled }
    : s === 'planned' ? { tone: 'ok', text: P.STATUS.planned(num(x.plannedQty ?? x.qty), fmtShort(x.plannedDate ?? null)) }
      : s === 'cannot' ? { tone: 'crit', text: P.STATUS.cannot }
        : { tone: 'info', text: P.STATUS.open }
}
