import { NOTICE_ASK_LATER_KEY, NOTICE_ASK_LATER_MS } from '../constants/notices'

const APP_COLOUR = '#4f46e5'
const POPUP_TEXT_MAX = 180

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
/**
 * The pop-up's picture (user 2026-12-09: "format the pop-up part"): the sender's circle with their first letter in the
 * same colour as in the app (hue = id x 47), POST FG itself = "P" in the app colour. Drawn once per person (canvas ->
 * PNG data URL, kept in memory). Windows shows it on the left of the pop-up.
 */
const icons = new Map<number, string>()
export const personIcon = (person: { id: number; name: string }): string | undefined => {
  const hit = icons.get(person.id)
  if (hit) return hit
  try {
    const c = document.createElement('canvas')
    c.width = c.height = 96
    const g = c.getContext('2d')
    if (!g) return undefined
    g.fillStyle = person.id === 0 ? APP_COLOUR : `hsl(${(person.id * 47) % 360} 52% 46%)`
    g.beginPath()
    g.arc(48, 48, 48, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#ffffff'
    g.font = 'bold 46px "Segoe UI", system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(person.id === 0 ? 'P' : (person.name.trim().slice(0, 1).toUpperCase() || '?'), 48, 51)
    const url = c.toDataURL('image/png')
    icons.set(person.id, url)
    return url
  } catch {
    return undefined
  }
}

/** Text for the pop-up: one line, cut at a word near max with "…". */
export const popupText = (text: string, max = POPUP_TEXT_MAX): string => {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  const cut = flat.slice(0, max)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).trimEnd()}…`
}

export const showSystemNotice = (o: { id: string; title: string; body: string; important: boolean; onClick: () => void; silent?: boolean; icon?: string }): boolean => {
  if (notifyState() !== 'granted') return false
  try {
    const n = new Notification(o.title, { body: o.body, tag: `postfg-notice-${o.id}`, requireInteraction: o.important, silent: o.silent ?? false, ...(o.icon ? { icon: o.icon } : {}) })
    n.onclick = () => { window.focus(); o.onClick(); n.close() }
    return true
  } catch {
    return false
  }
}
