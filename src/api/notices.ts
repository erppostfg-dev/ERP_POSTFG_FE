import { api } from './client'
import { NOTICES_ENDPOINT } from '../constants/notices'

/*
 * Notices (2026-11-10, POST_FG /notices): one-way notes in the bell. Types = POST_FG notices.service.
 * v2 (2026-12-09): to roles / teams / people + @mentions, important + urgent email, seen by, 1 / 2 / 7 days, take back.
 * Names only: the server never sends emails here.
 */
export interface NoticePerson { id: number; name: string }
/** A person in the Send form: name + their roles (tells two people with the same name apart). */
export interface NoticePickPerson extends NoticePerson { sub: string }
export interface NoticeGroup { key: string; label: string; people: number }
export interface NoticeGroups { roles: NoticeGroup[]; teams: NoticeGroup[] }
export interface Notice {
  id: string; from: NoticePerson
  /** 'everyone', the one person it went to, or null for a group notice (toLabel says who). */
  to: 'everyone' | NoticePerson | null
  toLabel: string
  text: string; link: string | null
  /** A reply: the start of the notice it answers. */
  replyQuote: string | null
  /** I sent it; otherwise I received it. */
  sent: boolean
  /** Received, not to everyone, not from POST_FG: I may reply (to the sender only). */
  canReply: boolean
  mentionedMe: boolean
  mentions: NoticePerson[]
  important: boolean
  /** Important + also emailed to whoever has not seen it after 15 minutes. */
  email: boolean
  emailedAt: string | null
  read: boolean; createdAt: string; expiresAt: string
  /** Mine: may be taken back until then. */
  takeBackUntil: string | null
}
export interface MyNotices {
  enabled: boolean; canSendEveryone: boolean; canSendGroups: boolean; canEmail: boolean
  unread: number; items: Notice[]
  /** A send that asked for an email past today's limit: sent in the app only. */
  emailLimitReached?: boolean
}
export interface NoticeOptions { link?: string; important?: boolean; email?: boolean; keepDays?: number }
export type NoticeSend =
  | ({ text: string; to?: 'everyone'; toRoles?: string[]; toTeams?: string[]; toUsers?: number[]; mentions?: number[] } & NoticeOptions)
  | { replyToId: string; text: string; link?: string }
export interface NoticeReads { total: number; seen: (NoticePerson & { at: string })[]; notSeen: NoticePerson[] }

export const noticesKey = ['notices', 'mine'] as const
export const noticePeopleKey = ['notices', 'people'] as const
export const noticeGroupsKey = ['notices', 'groups'] as const
export const noticeSettingsKey = ['notices', 'settings'] as const
export const myNotices = (signal?: AbortSignal) => api<MyNotices>(NOTICES_ENDPOINT, { signal })
export const sendNotice = (body: NoticeSend) => api<MyNotices>(NOTICES_ENDPOINT, { method: 'POST', body: JSON.stringify(body) })
/** Opened the bell: everything received so far counts as read. */
export const markNoticesSeen = () => api<MyNotices>(`${NOTICES_ENDPOINT}/seen`, { method: 'POST', body: '{}' })
export const noticePeople = (signal?: AbortSignal) => api<NoticePickPerson[]>(`${NOTICES_ENDPOINT}/people`, { signal })
/** Admin / developer: roles + PO Overview teams with their people counts. */
export const noticeGroups = (signal?: AbortSignal) => api<NoticeGroups>(`${NOTICES_ENDPOINT}/groups`, { signal })
/** Sender (or admin / developer): who has seen it. */
export const noticeReads = (id: string, signal?: AbortSignal) => api<NoticeReads>(`${NOTICES_ENDPOINT}/${encodeURIComponent(id)}/reads`, { signal })
/** Sender, first 5 minutes: take it back (gone for everyone). */
export const takeBackNotice = (id: string) => api<MyNotices>(`${NOTICES_ENDPOINT}/${encodeURIComponent(id)}`, { method: 'DELETE' })
/** Admin / developer: the ON / OFF switch. */
export const noticeSettings = (signal?: AbortSignal) => api<{ enabled: boolean }>(`${NOTICES_ENDPOINT}/settings`, { signal })
export const saveNoticeSettings = (enabled: boolean) => api<{ enabled: boolean }>(`${NOTICES_ENDPOINT}/settings`, { method: 'PUT', body: JSON.stringify({ enabled }) })

/** Web Push (2026-12-16): pop-ups with POST FG closed, per browser. enabled = the server has its keys. */
export interface NoticePushConfig { enabled: boolean; publicKey: string | null; mine: number }
export const noticePushKey = ['notices', 'push'] as const
export const pushConfig = (signal?: AbortSignal) => api<NoticePushConfig>(`${NOTICES_ENDPOINT}/push`, { signal })
export const savePushSubscription = (sub: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
  api<NoticePushConfig>(`${NOTICES_ENDPOINT}/push`, { method: 'POST', body: JSON.stringify(sub) })
export const deletePushSubscription = (endpoint: string) =>
  api<NoticePushConfig>(`${NOTICES_ENDPOINT}/push`, { method: 'DELETE', body: JSON.stringify({ endpoint }) })
/** A pop-up to every browser of mine (it comes even with POST FG closed). */
export const testPush = () => api<{ sent: number }>(`${NOTICES_ENDPOINT}/push/test`, { method: 'POST', body: '{}' })
