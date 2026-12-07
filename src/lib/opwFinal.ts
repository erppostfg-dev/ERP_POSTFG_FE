import type { OpwFinal } from '../api/poWorking'
import { useAuth } from '../auth/AuthContext'
import { ACCESS } from '../constants/auth'
import { PATHS } from '../constants/pages'
import { OPW_EDIT_ROLES, OPW_FINAL_TEXT as F } from '../constants/poWorking'

/* Open PO Working step 7 (2026-12-07): shared bits of the final actions (pages/ops/OpwFinalAction.tsx + POWorking.tsx). */

/** React Query keys the final actions refresh. */
export const OPW_KEYS = {
  OPEN: ['po-working', 'open-pos'],
  ENGINE: ['po-working', 'engine-status'],
  LOG: (uid: number) => ['po-working', 'final-log', uid],
  ACCURACY: ['po-working', 'accuracy'],
  SETTINGS: ['po-working', 'settings'],
} as const

/** May this person take final actions? (editor of the page, or admin / developer; roles come with step 10). */
export function useCanEditOpw(): boolean {
  const auth = useAuth()
  return (auth.status === 'signedIn' && auth.user.roles.some((x) => OPW_EDIT_ROLES.includes(x))) || auth.accessFor(PATHS.PO_WORKING) === ACCESS.EDITOR
}

/** Decision state of a row, for the filter: one value (a flag wins over accepted / overridden). */
export const finalState = (f: OpwFinal | null): string =>
  !f ? F.STATE.NONE : f.stale ? F.STATE.STALE : f.holdPassed ? F.STATE.HOLD_PASSED : f.isOverride ? F.STATE.OVERRIDDEN : F.STATE.ACCEPTED
