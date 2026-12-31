import { SO_DECIDER_ROLES, SO_DECIDER_TEAM, SO_OPEN_STATUSES, SO_TEXT } from '../constants/poReview'
import { useQuery } from '@tanstack/react-query'
import { getSoSettings, type SoRecord, type SoSettings } from '../api/poReview'

/** Cancel / re-punch decisions (2026-12-16): the COPT team or admin / developer (the server checks again). */
export const canDecideSo = (u: { roles: string[]; team: string | null } | undefined): boolean =>
  !!u && (u.roles.some((r) => (SO_DECIDER_ROLES as readonly string[]).includes(r)) || u.team === SO_DECIDER_TEAM)

/** The old code still waits for its Uniware cancel. */
export const soWaiting = (r: SoRecord | null | undefined): r is SoRecord => !!r && r.action === 'repunch' && (SO_OPEN_STATUSES as readonly string[]).includes(r.status)

/** Sale order state chips (2026-12-16 polish): the Check column's chip look, so the column blends with the table. */
export const SO_CHIP = 'inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[11px] font-semibold leading-none'
export const SO_CHIP_BTN = `pf-press ${SO_CHIP} transition-[filter,box-shadow] duration-150 hover:brightness-95 hover:shadow-[0_0_0_1px_currentColor] disabled:opacity-50`
/** The small round tick next to "Waiting for Uniware cancel" (COPT: cancelled in Uniware by hand). */
export const SO_TICK_BTN = 'pf-press grid size-6 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink-600 transition-colors hover:border-ok hover:bg-ok-soft hover:text-ok disabled:opacity-50'

/** Settings > Sale orders (2026-12-16), shared by every screen (one fetch, kept a minute; Settings saves refresh it). */
export const SO_SETTINGS_KEY = ['po-review', 'so-settings'] as const
export const useSoSettings = () => useQuery({ queryKey: SO_SETTINGS_KEY, queryFn: ({ signal }) => getSoSettings(signal), staleTime: 60_000 })
/** Create in Uniware switched off in Settings (2026-12-31): the reason typed ('' = none); null = not switched off. */
export const createOffOf = (s: SoSettings | undefined): string | null => (s && s.createOnServer && !s.createEnabled ? s.createReason ?? '' : null)
/** The action button's text for what is switched on; null = both off (no button). Not loaded yet = both. */
export const soButtonLabel = (s: SoSettings | undefined): string | null =>
  !s || (s.repunchEnabled && s.cancelEnabled) ? SO_TEXT.BUTTON : s.repunchEnabled ? SO_TEXT.BUTTON_REPUNCH : s.cancelEnabled ? SO_TEXT.BUTTON_CANCEL : null
