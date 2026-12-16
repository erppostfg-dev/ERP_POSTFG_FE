import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, BellRing, ExternalLink, Megaphone, Reply, Send, ShieldAlert, Volume2, VolumeX } from 'lucide-react'
import { useNavigate } from 'react-router'
import {
  feedbackNotifications, feedbackNotificationsKey, readFeedbackNotifications, type FeedbackNotification, type FeedbackNotifications,
} from '../api/feedback'
import { FEEDBACK_BELL_REFRESH_MS, FEEDBACK_BELL_TEXT as T } from '../constants/feedback'
import { markNoticesSeen, myNotices, noticePushKey, noticesKey, pushConfig, testPush, type MyNotices } from '../api/notices'
import { NOTICE_BELL_OUT_MS, NOTICE_INDENT, NOTICE_CARD_OUT_MS, NOTICE_POPUP_MAX, NOTICE_REVEAL_OUT_MS, NOTICES_REFRESH_MS, NOTICES_TEXT as NT } from '../constants/notices'
import { NoticeHead, NoticeRow, NoticeSendForm, NoticeText } from './NoticesPanel'
import { armNoticeSound, noticeSoundOn, playNoticeSound, setNoticeSoundOn } from '../lib/noticeSound'
import { askLaterActive, askNotifyPermission, notifyState, personIcon, popupText, setAskLater, showSystemNotice, type NotifyState } from '../lib/browserNotify'
import { pushState, syncPush, turnOffPush, turnOnPush, type PushState } from '../lib/webPush'
import { useLeaving } from '../lib/useLeaving'
import { PATHS, URL_PARAM } from '../constants/pages'
import { istDateTime } from '../lib/time'

/*
 * The bell in the top bar (2026-11-06, user: "if they are assigned or someone replied in the thread they get a
 * notification at the top icon with 1, 2"). The red count = unread notifications (9+ above 9). The list: newest 30;
 * a click opens the item on the Feedback page (?item=id), which marks its notifications read. Asks again every 30 s
 * and when the tab comes back into focus.
 * Notices (2026-11-10): short one-way notes people send (kept 2 days) sit ABOVE Feedback's in the same panel, with
 * "Send notice" on top. Opening the bell marks every notice read (no read receipts); the ones new at that moment stay
 * tinted while the panel is open.
 * 2026-12-02 (user: "they see only the number, nobody opens it"): unread notices show as a CARD in the bottom-right
 * corner (all of the text, sender, time, link), oldest first ("1 of 3", Next); it stays until OK (= read, like opening
 * the bell), comes back after a reload until then, never blocks the screen. Reply opens the bell.
 * 2026-12-09 (v2): a NEW unread notice rings once (important = its own louder chime; each person can mute it here, per
 * browser; browsers allow sound only after one click on the page); important notices come first on the card, in red;
 * "mentioned you"; the panel and the card are bigger; a send past the urgent-email limit says so.
 */

const line = (n: FeedbackNotification) =>
  n.kind === 'assigned' ? T.ASSIGNED(n.by.name) : n.kind === 'added' ? T.ADDED(n.by.name) : T.COMMENT(n.by.name)

export function NotificationBell() {
  // the panel opens with a drop + fade and closes the same way (index.css pf-bell-in / -out)
  const panel = useLeaving(NOTICE_BELL_OUT_MS)
  const open = panel.shown && !panel.leaving
  const setOpen = (v: boolean) => (v ? panel.show() : panel.hide())
  const setOpenRef = useRef(setOpen)
  setOpenRef.current = setOpen
  const sendBox = useLeaving(NOTICE_REVEAL_OUT_MS)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const navigateRef = useRef(navigate)
  navigateRef.current = navigate
  const queryClient = useQueryClient()
  const bell = useQuery({
    queryKey: feedbackNotificationsKey, queryFn: ({ signal }) => feedbackNotifications(signal),
    refetchInterval: FEEDBACK_BELL_REFRESH_MS, refetchOnWindowFocus: true,
  })
  const notices = useQuery({
    queryKey: noticesKey, queryFn: ({ signal }) => myNotices(signal),
    refetchInterval: NOTICES_REFRESH_MS, refetchIntervalInBackground: true, refetchOnWindowFocus: true,
  })
  const nb = notices.data
  // the sound: once per NEW unread notice (not for the ones already unread when the page opened)
  const [soundOn, setSoundOn] = useState(noticeSoundOn)
  const known = useRef<Set<string> | null>(null)
  useEffect(() => { armNoticeSound() }, [])
  useEffect(() => {
    if (!nb) return
    const unreadNow = nb.items.filter((n) => !n.sent && !n.read)
    if (known.current === null) {
      known.current = new Set(unreadNow.map((n) => n.id))
      return
    }
    const fresh = unreadNow.filter((n) => !known.current!.has(n.id))
    for (const n of fresh) known.current.add(n.id)
    if (!fresh.length) return
    // user 2026-12-09 ("sound not coming inside POST FG"):
    //   POST FG the active window          -> the page's tone (+ corner card), no pop-up
    //   visible but another window active  -> the page's tone + a SILENT pop-up (heard once, still seen)
    //   minimised / hidden                 -> the computer's pop-up with ITS OWN sound
    const visible = document.visibilityState === 'visible'
    const active = visible && document.hasFocus()
    const important = fresh.some((n) => n.important)
    if (!active && notifyState() === 'granted' && pushRef.current !== 'on') {
      const silent = visible
      const popups = fresh.length > NOTICE_POPUP_MAX
        ? [showSystemNotice({ id: `many-${fresh[0].id}`, title: NT.POPUP_MANY(fresh.length), body: NT.POPUP_MANY_BODY, important, silent, icon: personIcon({ id: 0, name: 'POST FG' }), onClick: () => setOpenRef.current(true) })]
        : fresh.map((n) => showSystemNotice({
          id: n.id, title: NT.POPUP_TITLE(n.from.name, n.to === null || n.to === 'everyone' ? n.toLabel : null, n.important),
          body: (n.mentionedMe ? `${NT.POPUP_MENTIONED} ` : '') + popupText(n.text), important: n.important, silent, icon: personIcon(n.from),
          onClick: () => { if (n.link) void navigateRef.current(n.link); else setOpenRef.current(true) },
        }))
      if (!visible && popups.every(Boolean)) return
    }
    // Web Push on + hidden: the service worker's pop-up already rang (computer's sound)
    if (pushRef.current === 'on' && !visible) return
    playNoticeSound(fresh.some((n) => n.important))
  }, [nb])
  const [notify, setNotify] = useState<NotifyState>(notifyState)
  // Web Push (2026-12-16): pop-ups with POST FG closed, per browser (lib/webPush, public/notice-sw.js)
  const pushCfg = useQuery({ queryKey: noticePushKey, queryFn: ({ signal }) => pushConfig(signal), staleTime: 5 * 60_000, enabled: nb?.enabled === true })
  const [push, setPush] = useState<PushState>('off')
  const pushRef = useRef<PushState>('off')
  pushRef.current = push
  const [pushBusy, setPushBusy] = useState(false)
  const [pushMsg, setPushMsg] = useState<string | null>(null)
  const publicKey = pushCfg.data?.publicKey ?? null
  useEffect(() => {
    if (!publicKey) return
    syncPush(publicKey).then(setPush).catch(() => void pushState().then(setPush))
  }, [publicKey])
  useEffect(() => {
    if (!pushMsg) return
    const t = setTimeout(() => setPushMsg(null), 6000)
    return () => clearTimeout(t)
  }, [pushMsg])
  // a click on the service worker's pop-up while POST FG is open: its link here (or the bell)
  useEffect(() => {
    const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null
    if (!sw) return
    const onMsg = (e: MessageEvent<{ type?: string; link?: string | null }>) => {
      if (e.data?.type !== 'postfg-notice-open') return
      if (e.data.link) void navigateRef.current(e.data.link)
      else setOpenRef.current(true)
    }
    sw.addEventListener('message', onMsg)
    return () => sw.removeEventListener('message', onMsg)
  }, [])
  const pushAct = (fn: () => Promise<unknown>) => {
    setPushBusy(true)
    fn().catch(() => setPushMsg(NT.PUSH_FAILED)).finally(() => setPushBusy(false))
  }
  const pushOn = () => pushAct(async () => {
    const s = await turnOnPush(publicKey ?? '')
    setPush(s)
    setNotify(notifyState())
    if (s === 'on') setPushMsg(NT.PUSH_TEST_SENT((await testPush()).sent))
  })
  const pushOff = () => pushAct(async () => setPush(await turnOffPush()))
  const pushTestNow = () => pushAct(async () => setPushMsg(NT.PUSH_TEST_SENT((await testPush()).sent)))
  const [askHidden, setAskHidden] = useState(askLaterActive)
  const turnOnPopups = async () => {
    const s = await askNotifyPermission()
    setNotify(s)
    if (s === 'granted') showSystemNotice({ id: `test-${Date.now()}`, title: NT.NOTIFY_TEST_TITLE, body: NT.NOTIFY_TEST_BODY, important: false, icon: personIcon({ id: 0, name: 'POST FG' }), onClick: () => undefined })
  }
  // someone allows / blocks from the browser's own settings: pick it up when they come back to the tab
  useEffect(() => {
    const again = () => setNotify(notifyState())
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [])
  const toggleSound = () => { setNoticeSoundOn(!soundOn); setSoundOn(!soundOn); if (!soundOn) playNoticeSound() }
  const [sendNote, setSendNote] = useState<string | null>(null)
  useEffect(() => {
    if (!sendNote) return
    const t = setTimeout(() => setSendNote(null), 8000)
    return () => clearTimeout(t)
  }, [sendNote])
  const unread = (bell.data?.unread ?? 0) + (nb?.unread ?? 0)
  // the badge keeps its last number while it fades out (never shows 0)
  const lastCount = useRef(0)
  if (unread > 0) lastCount.current = unread
  const shownCount = unread > 0 ? unread : lastCount.current
  const items = bell.data?.items ?? []
  // the notices that were new when the panel opened (they stay tinted; the server already counts them read)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const saveNotices = (b: MyNotices) => queryClient.setQueryData(noticesKey, b)
  const toggle = () => {
    if (open) return setOpen(false)
    setOpen(true)
    if (nb?.unread) {
      setFresh(new Set(nb.items.filter((n) => !n.read).map((n) => n.id)))
      markNoticesSeen().then(saveNotices).catch(() => undefined)
    } else setFresh(new Set())
  }

  // the corner card: unread notices received (oldest first) until OK; hidden while the bell panel is open
  const pending = nb?.enabled ? nb.items.filter((n) => !n.sent && !n.read).reverse().sort((a, b) => Number(b.important) - Number(a.important)) : []
  const [cardAt, setCardAt] = useState(0)
  const card = pending[Math.min(cardAt, pending.length - 1)]
  // OK: the card slides out to the right first, then the notices count as read
  const [cardLeaving, setCardLeaving] = useState(false)
  const okCard = () => {
    setCardLeaving(true)
    setTimeout(() => {
      setCardAt(0)
      // shown read at once; a failed call brings it back on the next ask
      if (nb) saveNotices({ ...nb, unread: 0, items: nb.items.map((n) => (n.sent ? n : { ...n, read: true })) })
      markNoticesSeen().then(saveNotices).catch(() => undefined)
      setCardLeaving(false)
    }, NOTICE_CARD_OUT_MS)
  }

  // outside click / Esc closes it (re-attached each render, as usePopover does, so it always sees the current state)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  })

  const save = (b: FeedbackNotifications) => queryClient.setQueryData(feedbackNotificationsKey, b)
  const openItem = (n: FeedbackNotification) => {
    setOpen(false)
    if (!n.read) readFeedbackNotifications({ itemId: n.itemId }).then(save).catch(() => undefined)
    void navigate(`${PATHS.FEEDBACK}?${URL_PARAM.ITEM}=${encodeURIComponent(n.itemId)}`)
  }

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={toggle} aria-label={unread ? `${T.TITLE}: ${T.UNREAD(unread)}` : T.TITLE} title={T.TITLE}
        className={`relative flex size-8 items-center justify-center rounded-full text-ink-600 transition-colors duration-300 hover:bg-alt hover:text-ink-900 ${nb?.unread && !open ? 'pf-attn' : ''}`}>
        <Bell className="size-4" />
        {/* fades / shrinks away instead of vanishing (user 2026-12-09: "flicker when I click the bell") */}
        <span aria-hidden={unread === 0}
          className={`absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-crit px-1 text-[10px] font-bold leading-none text-white tabular-nums transition-[opacity,transform] duration-300 ease-out ${unread > 0 ? 'scale-100 opacity-100' : 'scale-50 opacity-0'}`}>
          {shownCount > 9 ? '9+' : shownCount}
        </span>
      </button>
      {nb?.enabled && (notify === 'default' || notify === 'denied') && !askHidden && (
        <div role="status" className="pf-pop-in fixed left-1/2 top-3 z-[60] flex w-[36rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 items-start gap-3 rounded-[var(--radius-card)] border border-primary/30 bg-surface px-4 py-3 text-left shadow-lg">
          <BellRing className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-ink-900">{notify === 'denied' ? NT.ASK_BLOCKED_TITLE : NT.ASK_TITLE}</div>
            <div className="mt-0.5 text-[12.5px] leading-5 text-ink-600">{notify === 'denied' ? NT.ASK_BLOCKED_TEXT : NT.ASK_TEXT}</div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button type="button" onClick={() => { setAskLater(); setAskHidden(true) }} className="rounded-md px-2.5 py-1.5 text-[12.5px] font-semibold text-ink-600 hover:bg-alt">{NT.ASK_LATER}</button>
            {notify === 'default' && (
              <button type="button" onClick={() => void turnOnPopups()} className="pf-press rounded-md bg-primary px-3 py-1.5 text-[12.5px] font-semibold text-white hover:opacity-90">{NT.ASK_ALLOW}</button>
            )}
          </div>
        </div>
      )}
      {card && (
        <div role="status" aria-live="polite" aria-hidden={panel.shown || cardLeaving}
          className={`pf-toast-in fixed right-4 top-16 transition-[opacity,transform] duration-[400ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${panel.shown || cardLeaving ? 'pf-toast-away' : ''} z-50 w-[26rem] max-w-[calc(100vw-2rem)] rounded-[var(--radius-card)] border bg-surface p-4 text-left shadow-lg ${card.important ? 'border-crit/60 ring-2 ring-crit/15' : 'border-primary/30'}`}>
          <div className={`mb-3 flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide ${card.important ? 'text-crit' : 'text-primary'}`}>
            <span className="inline-flex items-center gap-1.5">{card.important ? <ShieldAlert className="size-3.5" /> : <Megaphone className="size-3.5" />}{card.important ? NT.CARD_IMPORTANT : NT.CARD_NEW}</span>
            {pending.length > 1 && <span className="font-medium normal-case tracking-normal text-ink-400 tabular-nums">{NT.CARD_COUNT(Math.min(cardAt, pending.length - 1) + 1, pending.length)}</span>}
          </div>
          <NoticeHead n={card} size="lg" />
          <div className={NOTICE_INDENT.lg}>
            {card.replyQuote && <div className="mt-1.5 truncate border-l-2 border-line pl-2 text-[11.5px] italic text-ink-400">{NT.RE(card.replyQuote)}</div>}
            <NoticeText n={card} className="mt-2 max-h-72 overflow-y-auto rounded-md bg-alt/60 px-3 py-2 text-[13.5px] leading-[1.5rem] text-ink-900" />
          </div>
          <div className={`mt-3 flex items-center gap-2 ${NOTICE_INDENT.lg}`}>
            {card.link && (
              <button type="button" onClick={() => void navigate(card.link!)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-primary hover:underline">
                <ExternalLink className="size-3" />{NT.OPEN_LINK}
              </button>
            )}
            {card.canReply && (
              <button type="button" onClick={toggle} className="inline-flex items-center gap-1 text-[12px] font-semibold text-ink-600 hover:text-ink-900">
                <Reply className="size-3" />{NT.REPLY}
              </button>
            )}
            <span className="flex-1" />
            {cardAt < pending.length - 1
              ? <button type="button" onClick={() => setCardAt((i) => i + 1)} className="pf-press rounded-md border border-line px-3 py-1 text-[12px] font-semibold text-ink-900 hover:bg-alt">{NT.NEXT}</button>
              : <button type="button" onClick={okCard} className="pf-press rounded-md bg-primary px-4 py-1 text-[12px] font-semibold text-white hover:opacity-90">{NT.OK}</button>}
          </div>
        </div>
      )}
      {panel.shown && (
        <div className={`${panel.leaving ? 'pf-bell-out' : 'pf-bell-in'} absolute right-0 top-10 z-50 w-[34rem] max-w-[calc(100vw-2rem)] rounded-[var(--radius-card)] border border-line bg-surface shadow-lg`}>
          <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
            <span className="text-[13px] font-semibold text-ink-900">{T.TITLE}{unread > 0 && <span className="ml-1.5 text-[11.5px] font-medium text-ink-400">{T.UNREAD(unread)}</span>}</span>
            <span className="flex items-center gap-1.5">
              {nb?.enabled && notify !== 'unsupported' && (
                <button type="button" onClick={() => (notify === 'granted' ? showSystemNotice({ id: `test-${Date.now()}`, title: NT.NOTIFY_TEST_TITLE, body: NT.NOTIFY_TEST_BODY, important: false, icon: personIcon({ id: 0, name: 'POST FG' }), onClick: () => undefined }) : notify === 'default' ? void turnOnPopups() : setAskHidden(false))}
                  title={notify === 'granted' ? NT.NOTIFY_ON : NT.NOTIFY_OFF}
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11.5px] font-semibold transition-colors hover:bg-alt ${notify === 'granted' ? 'text-ok' : 'text-crit'}`}>
                  <BellRing className="size-3.5" />{notify === 'granted' ? NT.NOTIFY_ON : NT.NOTIFY_OFF}
                </button>
              )}
              {nb?.enabled && (
                <button type="button" onClick={() => playNoticeSound(false, true)} title={NT.TEST_SOUND}
                  className="rounded-md px-1.5 py-1 text-[11.5px] font-semibold text-ink-400 transition-colors hover:bg-alt hover:text-ink-900">{NT.TEST_SOUND}</button>
              )}
              {nb?.enabled && (
                <button type="button" onClick={toggleSound} aria-label={soundOn ? NT.SOUND_ON : NT.SOUND_OFF} title={soundOn ? NT.SOUND_ON : NT.SOUND_OFF}
                  className="rounded-md p-1 text-ink-400 transition-colors hover:bg-alt hover:text-ink-900">{soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}</button>
              )}
              {nb?.enabled && !sendBox.shown && (
                <button type="button" onClick={sendBox.show}
                  className="pf-press inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[12px] font-semibold text-white hover:opacity-90"><Send className="size-3.5" />{NT.SEND}</button>
              )}
            </span>
          </div>
          {nb?.enabled && pushCfg.data?.enabled && push !== 'unsupported' && (
            <div className="flex items-center gap-2 border-b border-line bg-alt/50 px-3 py-1.5 text-[12px]">
              <BellRing className={`size-3.5 shrink-0 ${push === 'on' ? 'text-ok' : push === 'denied' ? 'text-crit' : 'text-ink-400'}`} />
              <span className="min-w-0 flex-1 text-ink-600">
                {push === 'on' ? NT.PUSH_ON : push === 'denied' ? NT.PUSH_BLOCKED : NT.PUSH_OFF}
                {pushMsg && <span className="pf-tab-in ml-1.5 font-semibold text-ink-900">· {pushMsg}</span>}
              </span>
              {push === 'on' && (
                <button type="button" disabled={pushBusy} onClick={pushTestNow}
                  className="rounded-md px-1.5 py-0.5 font-semibold text-ink-600 transition-colors hover:bg-alt hover:text-ink-900 disabled:opacity-50">{NT.PUSH_TEST}</button>
              )}
              {push !== 'denied' && (
                <button type="button" disabled={pushBusy || (push !== 'on' && !publicKey)} onClick={push === 'on' ? pushOff : pushOn}
                  className={`pf-press rounded-md px-2 py-0.5 font-semibold transition-colors disabled:opacity-50 ${push === 'on' ? 'border border-line text-ink-600 hover:bg-alt' : 'bg-primary text-white hover:opacity-90'}`}>
                  {push === 'on' ? NT.PUSH_TURN_OFF : NT.PUSH_TURN_ON}
                </button>
              )}
            </div>
          )}
          {sendNote && <div className="pf-tab-in border-b border-line bg-warn-soft px-4 py-1.5 text-[12px] text-ink-900">{sendNote}</div>}
          {sendBox.shown && nb && (
            <div className={sendBox.leaving ? 'pf-reveal-out' : 'pf-reveal'}>
              <div><NoticeSendForm nb={nb} onCancel={sendBox.hide} onSent={(b) => { saveNotices(b); sendBox.hide(); if (b.emailLimitReached) setSendNote(NT.EMAIL_LIMIT) }} /></div>
            </div>
          )}
          <div className="max-h-[36rem] overflow-y-auto">
            {!!nb?.items.length && (
              <>
                <div className="sticky top-0 z-10 border-b border-line bg-alt px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-400">{NT.SECTION}</div>
                {nb.items.map((n) => (
                  <NoticeRow key={n.id} n={n} fresh={fresh.has(n.id)} onSent={saveNotices} onOpenLink={(link) => { setOpen(false); void navigate(link) }} />
                ))}
              </>
            )}
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-alt px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-400">
              {NT.FEEDBACK_SECTION}
              {(bell.data?.unread ?? 0) > 0 && (
                <button type="button" onClick={() => void readFeedbackNotifications({}).then(save).catch(() => undefined)}
                  className="text-[11px] font-semibold normal-case tracking-normal text-primary hover:underline">{T.READ_ALL}</button>
              )}
            </div>
            {!items.length && <div className="px-3 py-6 text-center text-[12.5px] text-ink-400">{T.EMPTY}</div>}
            {items.map((n) => (
              <button key={n.id} type="button" onClick={() => openItem(n)}
                className={`flex w-full gap-2 border-b border-line px-3 py-2 text-left last:border-b-0 hover:bg-alt ${n.read ? '' : 'bg-primary-soft/40'}`}>
                <span className={`mt-1.5 size-1.5 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-primary'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] text-ink-900"><span className="font-semibold">{line(n)}</span> · #{n.itemId} {n.itemTitle}</span>
                  {n.text && <span className="mt-0.5 line-clamp-2 block text-[12px] text-ink-600">{n.text}</span>}
                  <span className="mt-0.5 block text-[11px] text-ink-400">{istDateTime(n.createdAt)}</span>
                </span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => { setOpen(false); void navigate(PATHS.FEEDBACK) }}
            className="w-full border-t border-line px-3 py-2 text-[12px] font-semibold text-primary hover:bg-alt">{T.OPEN_ALL}</button>
        </div>
      )}
    </div>
  )
}
