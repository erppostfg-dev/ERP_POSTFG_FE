import { useQuery } from '@tanstack/react-query'
import { BellRing } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { noticePushKey, pushConfig, testPush } from '../api/notices'
import { NOTICES_TEXT as NT } from '../constants/notices'
import { pushState, syncPush, turnOffPush, turnOnPush, type PushState } from '../lib/webPush'

/*
 * The bell's Web Push line (2026-12-16, backlog C14 option 2): "Get pop-ups even when POST FG is closed" Turn on / Test /
 * Turn off, per browser. Its own part on purpose (user: "if anything fails only that part fails"): it sits in its own
 * QuietBoundary in the bell, every browser / server call is caught, and a failure only shows a short note here; the
 * bell, the notices and the page's own pop-ups keep working. Hidden when the server has no push keys or the browser
 * cannot do it. Also: a click on a pop-up while POST FG is open opens its link here (message from public/notice-sw.js).
 */
export function NoticePushStrip({ onOpenBell }: { onOpenBell: () => void }) {
  const navigate = useNavigate()
  const navigateRef = useRef(navigate)
  navigateRef.current = navigate
  const openRef = useRef(onOpenBell)
  openRef.current = onOpenBell
  const cfg = useQuery({ queryKey: noticePushKey, queryFn: ({ signal }) => pushConfig(signal), staleTime: 5 * 60_000, retry: 1 })
  const [push, setPush] = useState<PushState>('off')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const publicKey = cfg.data?.publicKey ?? null

  useEffect(() => {
    if (!publicKey) return
    syncPush(publicKey).then(setPush).catch(() => pushState().then(setPush).catch(() => setPush('off')))
  }, [publicKey])
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(null), 6000)
    return () => clearTimeout(t)
  }, [msg])
  useEffect(() => {
    const sw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null
    if (!sw) return
    const onMsg = (e: MessageEvent<{ type?: string; link?: string | null } | null>) => {
      if (e.data?.type !== 'postfg-notice-open') return
      if (e.data.link) void navigateRef.current(e.data.link)
      else openRef.current()
    }
    sw.addEventListener('message', onMsg)
    return () => sw.removeEventListener('message', onMsg)
  }, [])

  const act = (fn: () => Promise<void>) => {
    setBusy(true)
    fn().catch(() => setMsg(NT.PUSH_FAILED)).finally(() => setBusy(false))
  }
  const turnOn = () => act(async () => {
    const s = await turnOnPush(publicKey ?? '')
    setPush(s)
    if (s === 'on') setMsg(NT.PUSH_TEST_SENT((await testPush()).sent))
  })
  const turnOff = () => act(async () => setPush(await turnOffPush()))
  const test = () => act(async () => setMsg(NT.PUSH_TEST_SENT((await testPush()).sent)))

  if (!cfg.data?.enabled || push === 'unsupported') return null
  return (
    <div className="flex items-center gap-2 border-b border-line bg-alt/50 px-3 py-1.5 text-[12px]">
      <BellRing className={`size-3.5 shrink-0 ${push === 'on' ? 'text-ok' : push === 'denied' ? 'text-crit' : 'text-ink-400'}`} />
      <span className="min-w-0 flex-1 text-ink-600">
        {push === 'on' ? NT.PUSH_ON : push === 'denied' ? NT.PUSH_BLOCKED : NT.PUSH_OFF}
        {msg && <span className="pf-tab-in ml-1.5 font-semibold text-ink-900">· {msg}</span>}
      </span>
      {push === 'on' && (
        <button type="button" disabled={busy} onClick={test}
          className="rounded-md px-1.5 py-0.5 font-semibold text-ink-600 transition-colors hover:bg-alt hover:text-ink-900 disabled:opacity-50">{NT.PUSH_TEST}</button>
      )}
      {push !== 'denied' && (
        <button type="button" disabled={busy || (push !== 'on' && !publicKey)} onClick={push === 'on' ? turnOff : turnOn}
          className={`pf-press rounded-md px-2 py-0.5 font-semibold transition-colors disabled:opacity-50 ${push === 'on' ? 'border border-line text-ink-600 hover:bg-alt' : 'bg-primary text-white hover:opacity-90'}`}>
          {push === 'on' ? NT.PUSH_TURN_OFF : NT.PUSH_TURN_ON}
        </button>
      )}
    </div>
  )
}
