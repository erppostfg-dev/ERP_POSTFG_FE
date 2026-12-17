/*
 * POST FG notices: the computer's pop-up even when POST FG is CLOSED (Web Push, 2026-12-16, backlog C14 option 2).
 * The server (POST_FG modules/notices/push.service.ts) sends each notice to the browser's push service; the browser
 * wakes this worker, which shows the pop-up. Plain JS on purpose (served as is, next to index.html; no build step).
 * Same rule as the page (components/NotificationBell.tsx):
 *   POST FG is the active window       -> no pop-up (the page shows its corner card + tone)
 *   open but behind / another window   -> a SILENT pop-up (the page plays its tone)
 *   minimised, hidden or closed         -> the pop-up with the computer's own sound
 * tag = the notice id, so the page and this worker never show the same notice twice. Click = POST FG (the open tab, or
 * a new one) on the notice's link.
 */
const TAG = (id) => `postfg-notice-${id}`
const APP_COLOUR = '#4f46e5'

/** The sender's circle with their first letter (same colours as in the app); POST FG itself = "P". */
async function iconFor(from) {
  try {
    if (typeof OffscreenCanvas === 'undefined') return undefined
    const c = new OffscreenCanvas(96, 96)
    const g = c.getContext('2d')
    if (!g) return undefined
    g.fillStyle = from ? `hsl(${(from.id * 47) % 360} 52% 46%)` : APP_COLOUR
    g.beginPath()
    g.arc(48, 48, 48, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#ffffff'
    g.font = 'bold 46px "Segoe UI", system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(from ? (from.name.trim().slice(0, 1).toUpperCase() || '?') : 'P', 48, 51)
    const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())
    let s = ''
    for (const b of bytes) s += String.fromCharCode(b)
    return `data:image/png;base64,${btoa(s)}`
  } catch {
    return undefined
  }
}

/** POST FG windows only (another app on the same site is not POST FG). */
async function postfgWindows() {
  const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  return all.filter((w) => w.url.startsWith(self.registration.scope))
}

self.addEventListener('install', () => { self.skipWaiting() })
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()) })

const FALLBACK = { id: 'unread', title: 'POST FG', body: 'You have a new notice: open the bell.', link: null, important: false, from: null }

self.addEventListener('push', (event) => {
  // a push the worker cannot read still shows something (the browser expects a pop-up for every push)
  let d = FALLBACK
  try {
    const j = event.data ? event.data.json() : null
    if (j && typeof j.title === 'string') d = j
  } catch { d = FALLBACK }
  event.waitUntil((async () => {
    let active = false
    let visible = false
    try {
      const wins = await postfgWindows()
      active = wins.some((w) => w.focused)
      visible = wins.some((w) => w.visibilityState === 'visible')
    } catch { /* unknown = treat as closed: pop-up with sound */ }
    const options = {
      body: d.body || '', tag: TAG(d.id), data: { link: d.link || null },
      requireInteraction: Boolean(d.important) && !active, silent: visible || active,
    }
    // the browser wants a pop-up for every push: when POST FG is the active window it is shown silently and closed at once
    try {
      await self.registration.showNotification(d.title, { ...options, icon: await iconFor(d.from) })
    } catch {
      await self.registration.showNotification(d.title, options)
    }
    if (active) {
      try { for (const n of await self.registration.getNotifications({ tag: TAG(d.id) })) n.close() } catch { /* stays shown */ }
    }
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const link = event.notification.data ? event.notification.data.link : null
  const target = link ? new URL(link.replace(/^\//, ''), self.registration.scope).href : self.registration.scope
  event.waitUntil((async () => {
    try {
      const wins = await postfgWindows()
      const w = wins.find((x) => x.focused) || wins[0]
      if (w) {
        await w.focus()
        w.postMessage({ type: 'postfg-notice-open', link })
        return
      }
    } catch { /* open a new tab instead */ }
    await self.clients.openWindow(target)
  })())
})
