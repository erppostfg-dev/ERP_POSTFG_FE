import { SO_DECIDER_ROLES, SO_DECIDER_TEAM, SO_OPEN_STATUSES } from '../constants/poReview'
import type { SoRecord } from '../api/poReview'

/** Cancel / re-punch decisions (2026-12-16): the COPT team or admin / developer (the server checks again). */
export const canDecideSo = (u: { roles: string[]; team: string | null } | undefined): boolean =>
  !!u && (u.roles.some((r) => (SO_DECIDER_ROLES as readonly string[]).includes(r)) || u.team === SO_DECIDER_TEAM)

/** The old code still waits for its Uniware cancel. */
export const soWaiting = (r: SoRecord | null | undefined): r is SoRecord => !!r && r.action === 'repunch' && (SO_OPEN_STATUSES as readonly string[]).includes(r.status)
