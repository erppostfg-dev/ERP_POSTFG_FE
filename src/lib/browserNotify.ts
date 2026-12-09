import { NOTICE_ASK_LATER_KEY, NOTICE_ASK_LATER_MS } from '../constants/notices'

/*
 * Windows / Mac notifications for notices (2026-12-09, user: "ask them for notification access, they must give it,
 * send the system's notification sound, use the browser notifications"). Backlog C14 option 1: works while POST_FG is
 * open in any tab (also minimised / behind other windows); the computer shows its own pop-up with ITS OWN sound
 * (Windows on a PC, Apple's on a Mac). Allow is kept by the browser for this site for good ("always"); it cannot be
 * forced, so the app keeps asking (a bar) until it is allowed, and explains how to unblock it when blocked.
 * Not yet: pop-ups with POST_FG fully closed (Web Push, C14 option 2).
 */

export type NotifyState = 'unsupported' | 'default' | 'granted' | 'denied'

export const notifyState = (): NotifyState => {
  if (typeof window === 'undefined' || !('Notification' in window) || !window.isSecureContext) return 'unsupported'
  return Notification.permission
}

/** Must be called from a click (browser rule). */
export const askNotifyPermission = async (): Promise<NotifyState> => {
  if (notifyState() === 'unsupported') return 'unsupported'
  try { return await Notification.requestPermission() } catch { return notifyState() }
}

/** "Later" on the bar: hidden for a day (per browser). */
export const askLaterActive = (): boolean => {
  try { return Date.now() - Number(localStorage.getItem(NOTICE_ASK_LATER_KEY) ?? 0) < NOTICE_ASK_LATER_MS } catch { return false }
}
export const setAskLater = (): void => {
  try { localStorage.setItem(NOTICE_ASK_LATER_KEY, String(Date.now())) } catch { /* bar comes back on reload */ }
}

/**
 * One system pop-up (with the system's sound). tag = the notice id, so several open POST_FG tabs show it once.
 * Important ones stay until clicked (where the system allows). Click = back to POST_FG + onClick.
 */
export const showSystemNotice = (o: { id: string; title: string; body: string; important: boolean; onClick: () => void; silent?: boolean }): boolean => {
  if (notifyState() !== 'granted') return false
  try {
    const n = new Notification(o.title, { body: o.body, tag: `postfg-notice-${o.id}`, requireInteraction: o.important, silent: o.silent ?? false })
    n.onclick = () => { window.focus(); o.onClick(); n.close() }
    return true
  } catch {
    return false
  }
}
