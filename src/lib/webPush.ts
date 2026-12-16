import { deletePushSubscription, savePushSubscription } from '../api/notices'
import { NOTICE_PUSH_KEY, NOTICE_PUSH_SW } from '../constants/notices'

/*
 * Web Push (2026-12-16, backlog C14 option 2): pop-ups for notices even with POST FG CLOSED (Chrome / Edge running).
 * Turn on = the browser's permission + a subscription from its push service (public/notice-sw.js shows the pop-ups)
 * saved on the server; turn off = removed in both. "On in this browser" is remembered here, so a subscription the browser
 * dropped (reset, key change) is made again by itself on the next POST FG load.
 */

const BASE = import.meta.env.BASE_URL
export type PushState = 'unsupported' | 'off' | 'on' | 'denied'

/** Last known state in this tab (the bell's own pop-ups step aside while it is 'on'). */
let current: PushState = 'off'
const known = (s: PushState): PushState => { current = s; return s }
export const isPushOn = (): boolean => current === 'on'

export const pushSupported = (): boolean =>
  typeof window !== 'undefined' && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const remembered = (): boolean => { try { return localStorage.getItem(NOTICE_PUSH_KEY) === '1' } catch { return false } }
const remember = (on: boolean) => { try { if (on) localStorage.setItem(NOTICE_PUSH_KEY, '1'); else localStorage.removeItem(NOTICE_PUSH_KEY) } catch { /* asked again next time */ } }

const toBytes = (b64url: string): Uint8Array<ArrayBuffer> => {
  const s = atob((b64url + '='.repeat((4 - (b64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(s.length))
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i)
  return out
}
const sameKey = (sub: PushSubscription, key: Uint8Array) => {
  const k = sub.options.applicationServerKey
  if (!k) return false
  const a = new Uint8Array(k)
  return a.length === key.length && a.every((v, i) => v === key[i])
}

const registration = () => navigator.serviceWorker.register(`${BASE}${NOTICE_PUSH_SW}`, { scope: BASE })

/** Subscribe (or reuse this browser's subscription when made with the same server key) and save it on the server. */
const subscribe = async (publicKey: string): Promise<void> => {
  const reg = await registration()
  const key = toBytes(publicKey)
  let sub = await reg.pushManager.getSubscription()
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe()
    sub = null
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  const j = sub.toJSON()
  await savePushSubscription({ endpoint: sub.endpoint, keys: { p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '' } })
}

export const pushState = async (): Promise<PushState> => {
  if (!pushSupported()) return known('unsupported')
  if (Notification.permission === 'denied') return known('denied')
  if (!remembered() || Notification.permission !== 'granted') return known('off')
  const reg = await navigator.serviceWorker.getRegistration(BASE)
  return known((await reg?.pushManager.getSubscription()) ? 'on' : 'off')
}

/** From a click (browser rule): ask, subscribe, save. */
export const turnOnPush = async (publicKey: string): Promise<PushState> => {
  if (!pushSupported()) return 'unsupported'
  const p = await Notification.requestPermission()
  if (p !== 'granted') return p === 'denied' ? 'denied' : 'off'
  await subscribe(publicKey)
  remember(true)
  return known('on')
}

export const turnOffPush = async (): Promise<PushState> => {
  remember(false)
  known('off')
  if (!pushSupported()) return 'unsupported'
  const sub = await (await navigator.serviceWorker.getRegistration(BASE))?.pushManager.getSubscription()
  if (sub) {
    await deletePushSubscription(sub.endpoint).catch(() => undefined)
    await sub.unsubscribe().catch(() => false)
  }
  return 'off'
}

/**
 * Each POST FG load (when it was turned on here): the server row refreshed, or made again when the browser / server lost
 * it. Never asks for permission (only when already allowed).
 */
export const syncPush = async (publicKey: string): Promise<PushState> => {
  if (!pushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  if (!remembered() || Notification.permission !== 'granted') return known('off')
  try {
    await subscribe(publicKey)
  } catch {
    // the server could not save it (or the push service refused): this tab shows its own pop-ups as before
    return known('off')
  }
  return known('on')
}
