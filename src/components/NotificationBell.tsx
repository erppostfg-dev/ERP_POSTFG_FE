import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, ExternalLink, Megaphone, Reply, Send } from 'lucide-react'
import { useNavigate } from 'react-router'
import {
  feedbackNotifications, feedbackNotificationsKey, readFeedbackNotifications, type FeedbackNotification, type FeedbackNotifications,
} from '../api/feedback'
import { FEEDBACK_BELL_REFRESH_MS, FEEDBACK_BELL_TEXT as T } from '../constants/feedback'
import { markNoticesSeen, myNotices, noticesKey, type MyNotices } from '../api/notices'
import { NOTICE_BELL_OUT_MS, NOTICE_REVEAL_OUT_MS, NOTICES_REFRESH_MS, NOTICES_TEXT as NT } from '../constants/notices'
import { NoticeRow, NoticeSendForm } from './NoticesPanel'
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
 */

const line = (n: FeedbackNotification) =>
  n.kind === 'assigned' ? T.ASSIGNED(n.by.name) : n.kind === 'added' ? T.ADDED(n.by.name) : T.COMMENT(n.by.name)

export function NotificationBell() {
  // the panel opens with a drop + fade and closes the same way (index.css pf-bell-in / -out)
  const panel = useLeaving(NOTICE_BELL_OUT_MS)
  const open = panel.shown && !panel.leaving
  const setOpen = (v: boolean) => (v ? panel.show() : panel.hide())
  const sendBox = useLeaving(NOTICE_REVEAL_OUT_MS)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const bell = useQuery({
    queryKey: feedbackNotificationsKey, queryFn: ({ signal }) => feedbackNotifications(signal),
    refetchInterval: FEEDBACK_BELL_REFRESH_MS, refetchOnWindowFocus: true,
  })
  const notices = useQuery({
    queryKey: noticesKey, queryFn: ({ signal }) => myNotices(signal),
    refetchInterval: NOTICES_REFRESH_MS, refetchOnWindowFocus: true,
  })
  const nb = notices.data
  const unread = (bell.data?.unread ?? 0) + (nb?.unread ?? 0)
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
  const pending = nb?.enabled ? nb.items.filter((n) => !n.sent && !n.read).reverse() : []
  const [cardAt, setCardAt] = useState(0)
  const card = pending[Math.min(cardAt, pending.length - 1)]
  const okCard = () => {
    setCardAt(0)
    // shown read at once; a failed call brings it back on the next ask (every 30 s)
    if (nb) saveNotices({ ...nb, unread: 0, items: nb.items.map((n) => (n.sent ? n : { ...n, read: true })) })
    markNoticesSeen().then(saveNotices).catch(() => undefined)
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
        className={`relative flex size-8 items-center justify-center rounded-full text-ink-600 hover:bg-alt hover:text-ink-900 ${nb?.unread && !open ? 'pf-attn' : ''}`}>
        <Bell className="size-4" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-crit px-1 text-[10px] font-bold leading-none text-white tabular-nums">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {card && !panel.shown && (
        <div role="status" aria-live="polite"
          className="pf-pop-in fixed bottom-4 right-4 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-[var(--radius-card)] border border-primary/30 bg-surface p-3 text-left shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-primary">
              <Megaphone className="size-3.5 shrink-0" /><span className="truncate">{NT.NEW_FROM(card.from.name)}{card.to === 'everyone' ? ` ${NT.CARD_TO_ALL}` : ''}</span>
            </span>
            {pending.length > 1 && <span className="shrink-0 text-[11px] text-ink-400 tabular-nums">{NT.CARD_COUNT(Math.min(cardAt, pending.length - 1) + 1, pending.length)}</span>}
          </div>
          <div className="mt-0.5 text-[11px] text-ink-400">{istDateTime(card.createdAt)}</div>
          {card.replyQuote && <div className="mt-1 truncate text-[11.5px] text-ink-400">{NT.RE(card.replyQuote)}</div>}
          <p className="mt-1.5 max-h-48 overflow-y-auto whitespace-pre-wrap break-words text-[13px] text-ink-900">{card.text}</p>
          <div className="mt-2.5 flex items-center gap-2">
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
        <div className={`${panel.leaving ? 'pf-bell-out' : 'pf-bell-in'} absolute right-0 top-10 z-50 w-96 max-w-[calc(100vw-2rem)] rounded-[var(--radius-card)] border border-line bg-surface shadow-lg`}>
          <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
            <span className="text-[13px] font-semibold text-ink-900">{T.TITLE}{unread > 0 && <span className="ml-1.5 text-[11.5px] font-medium text-ink-400">{T.UNREAD(unread)}</span>}</span>
            {nb?.enabled && !sendBox.shown && (
              <button type="button" onClick={sendBox.show}
                className="pf-press inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-[11.5px] font-semibold text-white hover:opacity-90"><Send className="size-3" />{NT.SEND}</button>
            )}
          </div>
          {sendBox.shown && nb && (
            <div className={sendBox.leaving ? 'pf-reveal-out' : 'pf-reveal'}>
              <div><NoticeSendForm canSendEveryone={nb.canSendEveryone} onCancel={sendBox.hide} onSent={(b) => { saveNotices(b); sendBox.hide() }} /></div>
            </div>
          )}
          <div className="max-h-[28rem] overflow-y-auto">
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
