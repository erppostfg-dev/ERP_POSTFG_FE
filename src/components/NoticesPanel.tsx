import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AtSign, ChevronDown, Eye, ExternalLink, Loader2, Mail, Megaphone, Reply, Search, Send, ShieldAlert, Undo2, Users, X } from 'lucide-react'
import { useLocation } from 'react-router'
import {
  noticeGroups, noticeGroupsKey, noticePeople, noticePeopleKey, noticeReads, sendNotice, takeBackNotice,
  type MyNotices, type Notice, type NoticePickPerson, type NoticeSend,
} from '../api/notices'
import { NOTICE_DEFAULT_KEEP_DAYS, NOTICE_INDENT, NOTICE_KEEP_DAYS, NOTICE_PICK as P, NOTICE_REVEAL_OUT_MS, NOTICE_TEXT_MAX, NOTICES_TEXT as T } from '../constants/notices'
import { istDateTime } from '../lib/time'
import { useLeaving } from '../lib/useLeaving'
import { errorText } from '../lib/friendlyError'

/*
 * The notices part of the bell (2026-11-10; v2 2026-12-09). Send form: "To" = several picks (admin / developer: Everyone,
 * roles, PO Overview teams; everyone: people), searched by NAME only (no emails anywhere), the message box grows as you
 * type, "@" opens a name list (the mentioned person gets it too, with "mentioned you"), Important (+ email for admin /
 * developer), Keep for 1 / 2 / 7 days. A row: who -> whom, Important / mentioned tags, @names highlighted, Reply
 * (sender only), Take back (first 5 minutes), Seen by (sender). Not a chat: no threads.
 */

const hoursLeft = (n: Notice) => Math.max(0, Math.floor((Date.parse(n.expiresAt) - Date.now()) / 3_600_000))
const initial = (name: string) => name.trim().slice(0, 1).toUpperCase() || '?'
const BOX = 'w-full resize-none rounded-md border border-line bg-surface px-2.5 py-2 text-[13px] leading-5 text-ink-900 outline-none transition-[border-color,box-shadow] duration-200 focus:border-primary focus:ring-2 focus:ring-primary/15'
const MAX_BOX_PX = 320

/** Re-renders every `ms` while `on` (take-back countdown). */
function useTick(on: boolean, ms = 15_000) {
  const [, set] = useState(0)
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => set((x) => x + 1), ms)
    return () => clearInterval(t)
  }, [on, ms])
}

/** "just now", "5 min ago", "2 h ago", "today 14:05", "yesterday 14:05", "8 Dec 14:05" (Indian time). */
const noticeAgo = (iso: string): string => {
  const min = Math.floor((Date.now() - Date.parse(iso)) / 60_000)
  if (min < 1) return T.JUST_NOW
  if (min < 60) return T.MIN_AGO(min)
  if (min < 6 * 60) return T.H_AGO(Math.floor(min / 60))
  const at = istDateTime(iso)
  const time = at.slice(11)
  const day = (ms: number) => istDateTime(new Date(ms).toISOString()).slice(0, 10)
  if (at.slice(0, 10) === day(Date.now())) return T.TODAY_AT(time)
  if (at.slice(0, 10) === day(Date.now() - 86_400_000)) return T.YESTERDAY_AT(time)
  return `${new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }).format(new Date(iso))} ${time}`
}

/** A round picture with the sender's first letter (own colour per person); POST_FG itself = the megaphone. */
function NoticeAvatar({ person, size = 'md' }: { person: { id: number; name: string }; size?: 'md' | 'lg' }) {
  const box = size === 'lg' ? 'size-[22px] text-[11px]' : 'size-5 text-[10.5px]'
  if (person.id === 0) return <span className={`${box} flex shrink-0 items-center justify-center rounded-full bg-primary text-white`}><Megaphone className="size-3" /></span>
  return (
    <span aria-hidden className={`${box} flex shrink-0 select-none items-center justify-center rounded-full font-bold text-white`} style={{ backgroundColor: `hsl(${(person.id * 47) % 360} 52% 46%)` }}>
      {initial(person.name)}
    </span>
  )
}

/**
 * Who sent it, to whom, when (user 2026-12-09: "format it well: who sent, when, in proportion"): picture | name + time
 * on one line | "to ..." + tags under it. The message goes under, lined up with the name.
 */
export function NoticeHead({ n, size = 'md' }: { n: Notice; size?: 'md' | 'lg' }) {
  useTick(true, 30_000)
  const who = n.sent ? T.YOU : n.from.name
  const to = n.sent || n.to === null || n.to === 'everyone' ? n.toLabel : T.TO_YOU
  // the circle sits ON the name line, the same height as the name (user 2026-12-09: "align it with the sender's name");
  // "to ..." and the message start under the name (NOTICE_INDENT)
  return (
    <div>
      <div className="flex items-center gap-2">
        <NoticeAvatar person={n.from} size={size} />
        <span className={`min-w-0 flex-1 truncate font-semibold leading-5 text-ink-900 ${size === 'lg' ? 'text-[14px]' : 'text-[13.5px]'}`}>{who}</span>
        <span title={istDateTime(n.createdAt)} className="shrink-0 text-[11.5px] tabular-nums text-ink-400">{noticeAgo(n.createdAt)}</span>
      </div>
      <div className={`mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-600 ${NOTICE_INDENT[size]}`}>
        <span className="truncate">{T.TO_LINE(to)}</span>
        {n.important && <span className="inline-flex items-center gap-0.5 rounded-full bg-crit-soft px-2 py-px text-[10.5px] font-semibold text-crit"><ShieldAlert className="size-3" />{T.IMPORTANT_TAG}</span>}
        {n.mentionedMe && <span className="inline-flex items-center gap-0.5 rounded-full bg-primary-soft px-2 py-px text-[10.5px] font-semibold text-primary"><AtSign className="size-3" />{T.MENTIONED}</span>}
        {n.sent && n.email && <span className="inline-flex items-center gap-0.5 rounded-full bg-alt px-2 py-px text-[10.5px] font-semibold text-ink-600"><Mail className="size-3" />{T.EMAIL_TAG(Boolean(n.emailedAt))}</span>}
      </div>
    </div>
  )
}

/** The text with each @mentioned name highlighted. */
export function NoticeText({ n, className = '' }: { n: Pick<Notice, 'text' | 'mentions'>; className?: string }) {
  const names = n.mentions.map((m) => `@${m.name}`).filter(Boolean).sort((a, b) => b.length - a.length)
  if (!names.length) return <div className={`whitespace-pre-wrap break-words ${className}`}>{n.text}</div>
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = n.text.split(new RegExp(`(${names.map(esc).join('|')})`, 'g'))
  return (
    <div className={`whitespace-pre-wrap break-words ${className}`}>
      {parts.map((p, i) => (names.includes(p) ? <span key={i} className="rounded bg-primary-soft px-0.5 font-semibold text-primary">{p}</span> : p))}
    </div>
  )
}

/**
 * The message box: grows with the text (5 lines to MAX_BOX_PX), "@" + letters opens the people list (arrows / Enter /
 * click; Esc closes); a pick writes "@Name " and reports the person.
 */
function MessageBox({ value, onChange, people, onMention, placeholder, focus }: {
  value: string; onChange: (v: string) => void; people: NoticePickPerson[]; onMention?: (p: NoticePickPerson) => void
  placeholder: string; focus?: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [q, setQ] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_BOX_PX)}px`
  }, [value])
  const options = useMemo(() => {
    if (q === null || !onMention) return []
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return people.filter((p) => words.every((w) => p.name.toLowerCase().includes(w))).slice(0, 6)
  }, [q, people, onMention])
  const look = (text: string, caret: number) => {
    const m = /(^|\s)@([^\s@]{0,30})$/.exec(text.slice(0, caret))
    setQ(m ? m[2] : null)
    setActive(0)
  }
  const pick = (p: NoticePickPerson) => {
    const el = ref.current
    const caret = el?.selectionStart ?? value.length
    const before = value.slice(0, caret).replace(/@([^\s@]{0,30})$/, `@${p.name} `)
    const next = (before + value.slice(caret)).slice(0, NOTICE_TEXT_MAX)
    onChange(next)
    onMention?.(p)
    setQ(null)
    setTimeout(() => { el?.focus(); el?.setSelectionRange(before.length, before.length) }, 0)
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!options.length) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, options.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(options[active]) }
    else if (e.key === 'Escape') { e.stopPropagation(); setQ(null) }
  }
  return (
    <div className="relative">
      <textarea ref={ref} value={value} rows={5} maxLength={NOTICE_TEXT_MAX} placeholder={placeholder} autoFocus={focus}
        onChange={(e) => { onChange(e.target.value); look(e.target.value, e.target.selectionStart) }}
        onClick={(e) => look(e.currentTarget.value, e.currentTarget.selectionStart)} onKeyDown={onKey} onBlur={() => setTimeout(() => setQ(null), 150)}
        className={`${BOX} min-h-[6.5rem] overflow-y-auto`} />
      {options.length > 0 && (
        <div role="listbox" className="pf-pop-in absolute left-2 right-2 top-full z-20 mt-1 rounded-md border border-line bg-surface p-1 shadow-lg">
          {options.map((p, i) => (
            <button key={p.id} type="button" role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); pick(p) }}
              className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[12.5px] ${i === active ? 'bg-primary-soft' : ''}`}>
              <AtSign className="size-3.5 shrink-0 text-primary" />
              <span className="min-w-0 flex-1 truncate"><span className="font-semibold text-ink-900">{p.name}</span>{p.sub && <span className="ml-1.5 text-ink-400">{p.sub}</span>}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

interface Option { key: string; label: string; sub: string; group: string }

/** "To": several picks as chips; a search box lists Everyone / roles / teams (admin / developer) and people, by name. */
function RecipientPicker({ options, loading, value, onChange }: { options: Option[]; loading: boolean; value: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  // the list opens on focus / typing / the arrow, folds on a click outside, Esc or the arrow (user 2026-12-09: "always expanded, put something to minimise")
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  const input = useRef<HTMLInputElement>(null)
  const byKey = useMemo(() => new Map(options.map((o) => [o.key, o])), [options])
  const list = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return options.filter((o) => !value.includes(o.key) && words.every((w) => o.label.toLowerCase().includes(w)))
  }, [options, q, value])
  const add = (key: string) => { onChange(key === P.EVERYONE ? [P.EVERYONE] : [...value.filter((v) => v !== P.EVERYONE), key]); setQ(''); setActive(0); setOpen(false) }
  const remove = (key: string) => onChange(value.filter((v) => v !== key))
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, list.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Enter' && list[active]) { e.preventDefault(); add(list[active].key) }
    else if (e.key === 'Backspace' && !q && value.length) remove(value[value.length - 1])
    else if (e.key === 'Escape' && (q || open)) { e.stopPropagation(); setQ(''); setOpen(false) }
  }
  const icon = (key: string, label: string, on: boolean) => key === P.EVERYONE || key.startsWith(P.ROLE) || key.startsWith(P.TEAM)
    ? <Users className={`size-3.5 shrink-0 ${on ? 'text-white' : 'text-primary'}`} />
    : <span className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${on ? 'bg-white/25 text-white' : 'bg-alt text-ink-600'}`}>{initial(label)}</span>
  let lastGroup = ''
  return (
    <div ref={box} className="rounded-md border border-line bg-surface transition-[border-color,box-shadow] duration-200 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
      <div className={`flex flex-wrap items-center gap-1.5 border-b px-2 py-1.5 transition-colors duration-300 ${open ? 'border-line' : 'border-transparent'}`}>
        {value.map((k) => {
          const o = byKey.get(k)
          return (
            <span key={k} className="pf-pop-in inline-flex max-w-full items-center gap-1 rounded-full bg-primary py-0.5 pl-1 pr-1.5 text-[12px] font-semibold text-white">
              {icon(k, o?.label ?? k, true)}<span className="truncate">{o?.label ?? k}</span>
              <button type="button" aria-label={`${T.REMOVE} ${o?.label ?? k}`} onClick={() => remove(k)} className="rounded-full p-0.5 hover:bg-white/20"><X className="size-3" /></button>
            </span>
          )
        })}
        <span className="flex min-w-[10rem] flex-1 items-center gap-1.5">
          <Search className="size-3.5 shrink-0 text-ink-400" />
          <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setActive(0); setOpen(true) }} onFocus={() => setOpen(true)} onKeyDown={onKey}
            placeholder={value.length ? T.ADD_MORE : options.some((o) => o.group !== T.GROUP_PEOPLE) ? T.SEARCH : T.SEARCH_PEOPLE} aria-label={T.TO}
            className="h-7 w-full bg-transparent text-[13px] text-ink-900 outline-none" />
          <button type="button" onClick={() => setOpen((v) => !v)} aria-label={open ? T.HIDE_LIST : T.SHOW_LIST} title={open ? T.HIDE_LIST : T.SHOW_LIST}
            className="rounded p-1 text-ink-400 transition-colors hover:bg-alt hover:text-ink-900">
            <ChevronDown className={`size-4 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
          </button>
        </span>
      </div>
      {/* smooth fold (user 2026-12-09: "too fast, make it smooth"): height + fade over 320 ms, always in the page */}
      <div aria-hidden={!open} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${open ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0'}`}>
        <div className="min-h-0 overflow-hidden">
        <div className="max-h-[5.75rem] overflow-y-auto overscroll-contain p-1" role="listbox">
          {loading && <div className="px-2 py-2 text-[12px] text-ink-400">{T.LOADING}</div>}
          {!loading && !list.length && <div className="px-2 py-2 text-[12px] text-ink-400">{T.NO_MATCH}</div>}
          {list.map((o, i) => {
            const head = o.group !== lastGroup ? o.group : ''
            lastGroup = o.group
            return (
              <div key={o.key}>
                {head && <div className="px-2 pb-0.5 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-ink-400">{head}</div>}
                <button type="button" role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => add(o.key)}
                  className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[12.5px] transition-colors duration-100 ${i === active ? 'bg-primary-soft' : ''}`}>
                  {icon(o.key, o.label, false)}
                  <span className="min-w-0 flex-1 truncate"><span className="font-semibold text-ink-900">{o.label}</span>{o.sub && <span className="ml-1.5 text-ink-400">{o.sub}</span>}</span>
                </button>
              </div>
            )
          })}
        </div>
        </div>
      </div>
    </div>
  )
}

/** Counter + error + Cancel / Send under a message box. */
function SendBar({ count, busy, ok, error, onSend, onCancel, children }: {
  count: number; busy: boolean; ok: boolean; error: string | null; onSend: () => void; onCancel: () => void; children?: ReactNode
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[12px] text-ink-600">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">{children}</div>
        <span className="tabular-nums text-ink-400">{T.COUNT(count, NOTICE_TEXT_MAX)}</span>
      </div>
      {error && <div className="pf-tab-in rounded-md bg-crit-soft px-2 py-1.5 text-[12px] text-crit">{error}</div>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-md px-3 py-1.5 text-[12.5px] font-semibold text-ink-600 transition-colors hover:bg-alt">{T.CANCEL}</button>
        <button type="button" disabled={!ok || busy} onClick={onSend}
          className="pf-press inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[12.5px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50">
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}{busy ? T.SENDING : T.SEND}
        </button>
      </div>
    </>
  )
}

const Check = ({ checked, onChange, children, title }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; title?: string }) => (
  <label title={title} className="inline-flex cursor-pointer items-center gap-1.5">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-primary" />{children}
  </label>
)

export function NoticeSendForm({ nb, onSent, onCancel }: { nb: MyNotices; onSent: (b: MyNotices) => void; onCancel: () => void }) {
  const location = useLocation()
  const people = useQuery({ queryKey: noticePeopleKey, queryFn: ({ signal }) => noticePeople(signal), staleTime: 5 * 60_000 })
  const groups = useQuery({ queryKey: noticeGroupsKey, queryFn: ({ signal }) => noticeGroups(signal), staleTime: 5 * 60_000, enabled: nb.canSendGroups })
  const [to, setTo] = useState<string[]>([])
  const [text, setText] = useState('')
  const [mentioned, setMentioned] = useState<NoticePickPerson[]>([])
  const [withLink, setWithLink] = useState(false)
  const [important, setImportant] = useState(false)
  const [email, setEmail] = useState(false)
  const [keepDays, setKeepDays] = useState<number>(NOTICE_DEFAULT_KEEP_DAYS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const options = useMemo<Option[]>(() => [
    ...(nb.canSendEveryone ? [{ key: P.EVERYONE, label: T.EVERYONE, sub: T.EVERYONE_SUB, group: T.GROUP_ROLES }] : []),
    ...(groups.data?.roles ?? []).map((r) => ({ key: P.ROLE + r.key, label: r.label, sub: T.ROLE_SUB(r.people), group: T.GROUP_ROLES })),
    ...(groups.data?.teams ?? []).map((t) => ({ key: P.TEAM + t.key, label: `${t.label} team`, sub: T.TEAM_SUB(t.people), group: T.GROUP_TEAMS })),
    ...(people.data ?? []).map((p) => ({ key: P.USER + p.id, label: p.name, sub: p.sub, group: T.GROUP_PEOPLE })),
  ], [nb.canSendEveryone, groups.data, people.data])
  // a mention whose "@Name" was deleted from the text no longer counts
  const mentions = mentioned.filter((p) => text.includes(`@${p.name}`))
  const send = async () => {
    if (!to.length && !mentions.length) return setError(T.PICK)
    setBusy(true)
    setError(null)
    try {
      const of = (prefix: string) => to.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length))
      const body: NoticeSend = {
        text: text.trim(),
        ...(to.includes(P.EVERYONE) ? { to: 'everyone' as const } : {}),
        toRoles: of(P.ROLE), toTeams: of(P.TEAM), toUsers: of(P.USER).map(Number), mentions: mentions.map((p) => p.id),
        important, email: important && email, keepDays,
        ...(withLink ? { link: location.pathname + location.search } : {}),
      }
      onSent(await sendNotice(body))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const groupsPicked = to.some((k) => k === P.EVERYONE || k.startsWith(P.ROLE) || k.startsWith(P.TEAM))
  return (
    <div className="space-y-2.5 border-b border-line bg-alt/40 px-4 py-3">
      <div className="text-[13px] font-semibold text-ink-900">{T.SEND_TITLE}</div>
      <RecipientPicker options={options} loading={people.isLoading || groups.isLoading} value={to} onChange={(v) => { setTo(v); setError(null) }} />
      {groupsPicked && <div className="text-[11.5px] text-ink-400">{T.ONCE_NOTE}</div>}
      <MessageBox value={text} onChange={setText} people={people.data ?? []} placeholder={T.PLACEHOLDER}
        onMention={(p) => setMentioned((m) => (m.some((x) => x.id === p.id) ? m : [...m, p]))} />
      <SendBar count={text.length} busy={busy} ok={text.trim().length > 0} error={error} onSend={() => void send()} onCancel={onCancel}>
        <Check checked={important} onChange={(v) => { setImportant(v); if (!v) setEmail(false) }} title={T.IMPORTANT_SUB}>
          <ShieldAlert className={`size-3.5 ${important ? 'text-crit' : 'text-ink-400'}`} />{T.IMPORTANT}
        </Check>
        {nb.canEmail && important && (
          <Check checked={email} onChange={setEmail}><Mail className="size-3.5 text-ink-400" />{T.EMAIL}</Check>
        )}
        <label className="inline-flex items-center gap-1.5">{T.KEEP}
          <select value={keepDays} onChange={(e) => setKeepDays(Number(e.target.value))} className="rounded border border-line bg-surface px-1 py-0.5 text-[12px] text-ink-900">
            {NOTICE_KEEP_DAYS.map((d) => <option key={d} value={d}>{T.KEEP_DAYS(d)}</option>)}
          </select>
        </label>
        <Check checked={withLink} onChange={setWithLink}>{T.LINK_PAGE}</Check>
      </SendBar>
    </div>
  )
}

/** Sender: Seen by n of m, then the names (seen with the time, not seen yet). Read only when opened. */
function SeenBy({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['notices', 'reads', id], queryFn: ({ signal }) => noticeReads(id, signal), staleTime: 30_000 })
  if (q.isLoading) return <div className="mt-1.5 text-[11.5px] text-ink-400">{T.LOADING}</div>
  if (q.error || !q.data) return <div className="mt-1.5 text-[11.5px] text-crit">{errorText(q.error)}</div>
  const r = q.data
  return (
    <div className="pf-tab-in mt-1.5 rounded-md border border-line bg-alt/50 px-2.5 py-2 text-[12px]">
      <div className="font-semibold text-ink-900">{T.SEEN_COUNT(r.seen.length, r.total)}</div>
      <div className="mt-1 text-ink-600">{r.seen.length ? r.seen.map((p) => `${p.name} (${istDateTime(p.at)})`).join(', ') : T.NOBODY}</div>
      {r.notSeen.length > 0 && <div className="mt-1 text-ink-400"><span className="font-semibold">{T.NOT_SEEN_YET}:</span> {r.notSeen.map((p) => p.name).join(', ')}</div>}
    </div>
  )
}

export function NoticeRow({ n, fresh, onSent, onOpenLink }: { n: Notice; fresh: boolean; onSent: (b: MyNotices) => void; onOpenLink: (link: string) => void }) {
  const box = useLeaving(NOTICE_REVEAL_OUT_MS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reply, setReply] = useState('')
  const [seenOpen, setSeenOpen] = useState(false)
  const backLeft = n.takeBackUntil ? Date.parse(n.takeBackUntil) - Date.now() : 0
  useTick(backLeft > 0)
  const sendReply = async () => {
    setBusy(true)
    setError(null)
    try {
      onSent(await sendNotice({ replyToId: n.id, text: reply.trim() }))
      setReply('')
      box.hide()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const takeBack = async () => {
    setError(null)
    try { onSent(await takeBackNotice(n.id)) } catch (e) { setError(errorText(e)) }
  }
  return (
    <div className={`border-b border-line px-4 py-3 transition-colors duration-500 last:border-b-0 ${n.important ? 'border-l-2 border-l-crit' : ''} ${fresh ? 'bg-primary-soft/40' : ''}`}>
      <NoticeHead n={n} />
      <div className={`min-w-0 ${NOTICE_INDENT.md}`}>
        {n.replyQuote && <div className="mt-1.5 truncate border-l-2 border-line pl-2 text-[11.5px] italic text-ink-400">{T.RE(n.replyQuote)}</div>}
        <NoticeText n={n} className="mt-1.5 text-[13px] leading-[1.45rem] text-ink-900" />
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-ink-400">
          <span title={istDateTime(n.expiresAt)}>{T.GONE_IN(hoursLeft(n))}</span>
          {n.link && (
            <button type="button" onClick={() => onOpenLink(n.link!)} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
              <ExternalLink className="size-3" />{T.OPEN_LINK}
            </button>
          )}
          {n.canReply && !box.shown && (
            <button type="button" onClick={box.show} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"><Reply className="size-3" />{T.REPLY}</button>
          )}
          {n.sent && (
            <button type="button" onClick={() => setSeenOpen((v) => !v)} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"><Eye className="size-3" />{T.SEEN_BY}</button>
          )}
          {backLeft > 0 && (
            <button type="button" onClick={() => void takeBack()} className="inline-flex items-center gap-1 font-semibold text-crit hover:underline">
              <Undo2 className="size-3" />{backLeft < 60_000 ? T.TAKE_BACK_SECONDS : T.TAKE_BACK(Math.ceil(backLeft / 60_000))}
            </button>
          )}
        </div>
        {seenOpen && <SeenBy id={n.id} />}
        {error && !box.shown && <div className="pf-tab-in mt-1.5 rounded-md bg-crit-soft px-2 py-1.5 text-[12px] text-crit">{error}</div>}
        {box.shown && (
          <div className={box.leaving ? 'pf-reveal-out' : 'pf-reveal'}>
            <div>
              <div className="space-y-2 pt-2">
                <MessageBox focus value={reply} onChange={setReply} people={[]} placeholder={T.REPLY_PLACEHOLDER} />
                <SendBar count={reply.length} busy={busy} ok={reply.trim().length > 0} error={error} onSend={() => void sendReply()} onCancel={box.hide} />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
