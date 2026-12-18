/*
 * Notices (2026-11-10, user: "I add a person and a message, they get a notification and it stays 2 days; not a chat").
 * Shown in the top-bar bell above Feedback's notifications. POST_FG constants/notices.ts.
 * v2 (2026-12-09): sound, roles / teams / people + @mentions, names only, bigger, important + urgent email, seen by,
 * 1 / 2 / 7 days, take back in 5 minutes.
 */
export const NOTICES_ENDPOINT = '/notices'
/** 10 s (was 30, user 2026-12-09: "why not immediate"); the server answers from memory (no DB query per ask). Keeps going in a hidden tab so pop-ups come (Chrome slows a long-hidden tab to ~1 / min; instant = Web Push, C14). */
export const NOTICES_REFRESH_MS = 10_000
export const NOTICE_TEXT_MAX = 500
/** Closing animations (index.css): the bell panel (pf-bell-out) and the Send / Reply boxes (pf-reveal-out). */
export const NOTICE_BELL_OUT_MS = 280
/** The notice card sliding out to the right after OK (index.css pf-toast-away transition). */
export const NOTICE_CARD_OUT_MS = 400
export const NOTICE_REVEAL_OUT_MS = 180
/** How long a notice stays (the server allows these); default 2. */
export const NOTICE_KEEP_DAYS = [1, 2, 7] as const
export const NOTICE_DEFAULT_KEEP_DAYS = 2
/** The per-browser sound switch (localStorage; ON when never set). */
export const NOTICE_SOUND_KEY = 'postfg:notice-sound'
/** 'Later' on the turn-on-notifications bar hides it this long (per browser). */
export const NOTICE_ASK_LATER_KEY = 'postfg:notify-ask-later'
export const NOTICE_ASK_LATER_MS = 24 * 3_600_000
/** At most this many system pop-ups at once; more new notices = one "n new notices" pop-up. */
export const NOTICE_POPUP_MAX = 3
/** Web Push (2026-12-16): turned on in this browser (localStorage) + the service worker file next to index.html (public/). */
export const NOTICE_PUSH_KEY = 'postfg:notice-push'
export const NOTICE_PUSH_SW = 'notice-sw.js'
/** Picker keys: 'everyone', 'role:<key>', 'team:<key>', 'user:<id>'. */
export const NOTICE_PICK = { EVERYONE: 'everyone', ROLE: 'role:', TEAM: 'team:', USER: 'user:' } as const

export const NOTICES_TEXT = {
  SECTION: 'Notices',
  FEEDBACK_SECTION: 'Feedback',
  SEND: 'Send notice',
  SEND_TITLE: 'Send a notice',
  TO: 'To',
  PICK: 'Pick who it goes to',
  EVERYONE: 'Everyone',
  EVERYONE_SUB: 'all people in POST FG',
  SEARCH: 'Search a name, role or team…',
  SEARCH_PEOPLE: 'Search a name…',
  ADD_MORE: 'Add more…',
  SHOW_LIST: 'Show the list',
  HIDE_LIST: 'Hide the list',
  NO_MATCH: 'No one matches',
  LOADING: 'Loading…',
  GROUP_ROLES: 'Roles',
  GROUP_TEAMS: 'Teams (PO Overview)',
  GROUP_PEOPLE: 'People',
  ROLE_SUB: (n: number) => `role · ${n} ${n === 1 ? 'person' : 'people'}`,
  TEAM_SUB: (n: number) => `team · ${n} ${n === 1 ? 'person' : 'people'}`,
  ONCE_NOTE: 'Someone in two picked groups gets it once.',
  REMOVE: 'Remove',
  MESSAGE: 'Message',
  PLACEHOLDER: 'Write the notice. Type @ to mention someone (they get it too).',
  LINK_PAGE: 'Add a link to this page',
  IMPORTANT: 'Important',
  IMPORTANT_SUB: 'red, its own sound, stays on screen until OK',
  EMAIL: 'Also email who has not seen it in 15 min',
  KEEP: 'Keep for',
  KEEP_DAYS: (d: number) => `${d} day${d === 1 ? '' : 's'}`,
  EMAIL_LIMIT: 'Sent in the app only: today\'s urgent email limit (20) is used up.',
  SENDING: 'Sending…',
  SENT: 'Sent',
  CANCEL: 'Cancel',
  REPLY: 'Reply',
  REPLY_TO: (name: string) => `Reply to ${name}`,
  REPLY_PLACEHOLDER: 'Your reply (goes to them only)',
  OPEN_LINK: 'Open page',
  YOU_TO: (to: string) => `You → ${to}`,
  FROM_TO: (from: string, to: string) => `${from} → ${to}`,
  RE: (quote: string) => `Re: ${quote}`,
  GONE_IN: (h: number) => (h >= 24 ? `gone in ${Math.round(h / 24)} day${Math.round(h / 24) === 1 ? '' : 's'}` : h >= 1 ? `gone in ${h} h` : 'gone soon'),
  COUNT: (n: number, max: number) => `${n} / ${max}`,
  OFF: 'Notices are switched off by the admin.',
  NEW_FROM: (name: string) => `Notice from ${name}`,
  IMPORTANT_FROM: (name: string) => `Important notice from ${name}`,
  MENTIONED: 'mentioned you',
  YOU: 'You',
  TO_YOU: 'you',
  TO_LINE: (to: string) => `to ${to}`,
  JUST_NOW: 'just now',
  MIN_AGO: (m: number) => `${m} min ago`,
  H_AGO: (h: number) => `${h} h ago`,
  TODAY_AT: (t: string) => `today ${t}`,
  YESTERDAY_AT: (t: string) => `yesterday ${t}`,
  CARD_NEW: 'New notice',
  CARD_IMPORTANT: 'Important notice',
  IMPORTANT_TAG: 'Important',
  EMAIL_TAG: (sent: boolean) => (sent ? 'emailed' : 'email in 15 min'),
  TAKE_BACK: (min: number) => `Take back (${min} min left)`,
  TAKE_BACK_SECONDS: 'Take back (<1 min left)',
  SEEN_BY: 'Seen by',
  SEEN_COUNT: (seen: number, total: number) => `Seen by ${seen} of ${total}`,
  NOT_SEEN_YET: 'Not seen yet',
  NOBODY: 'nobody',
  TEST_SOUND: 'Test sound',
  ASK_TITLE: 'Turn on notifications',
  ASK_TEXT: 'Get a Windows / Mac pop-up with its sound when someone sends you a notice, even when POST FG is behind other windows.',
  ASK_ALLOW: 'Turn on',
  ASK_LATER: 'Later',
  ASK_BLOCKED_TITLE: 'Notifications are blocked for POST FG',
  ASK_BLOCKED_TEXT: 'Click the lock / settings icon left of the address bar, set Notifications to Allow, then reload the page.',
  NOTIFY_ON: 'Pop-ups on',
  NOTIFY_OFF: 'Pop-ups off',
  NOTIFY_TEST_TITLE: 'POST FG notices',
  NOTIFY_TEST_BODY: 'Pop-ups are on. New notices will show like this, with your computer’s sound.',
  /** Pop-up title: "Pavan", "Pavan → COPT team", "Important · Pavan → Everyone". */
  POPUP_TITLE: (from: string, group: string | null, important: boolean) => `${important ? 'Important · ' : ''}${from}${group ? ` → ${group}` : ''}`,
  POPUP_MENTIONED: '@ mentioned you ·',
  POPUP_MANY: (n: number) => `${n} new notices in POST FG`,
  /** Web Push strip in the bell (2026-12-16). */
  PUSH_OFF: 'Get pop-ups even when POST FG is closed (Chrome / Edge open)',
  PUSH_ON: 'Pop-ups when POST FG is closed: on in this browser',
  PUSH_BLOCKED: 'Pop-ups are blocked for this site: allow Notifications from the lock icon left of the address bar',
  PUSH_TURN_ON: 'Turn on',
  PUSH_TURN_OFF: 'Turn off',
  PUSH_TEST: 'Test',
  PUSH_TEST_SENT: (n: number) => (n ? 'Sent: close POST FG to see it come' : 'No browser of yours is on'),
  PUSH_FAILED: 'Could not turn it on: try again',
  POPUP_MANY_BODY: 'Open the bell to read them.',
  SOUND_ON: 'Sound on (click to mute)',
  SOUND_OFF: 'Sound off (click to turn on)',
  /** 2026-12-02 corner card: unread notices stay on screen until OK. */
  CARD_COUNT: (i: number, n: number) => `${i} of ${n}`,
  NEXT: 'Next',
  OK: 'OK',
  SETTINGS_TITLE: 'Notices in the bell',
  SETTINGS_SUB: 'People send short notices to people they pick or @mention; admins and developers can also send to roles, PO Overview teams or everyone (each person gets one notice), mark it Important and email it to whoever has not seen it in 15 minutes (at most 20 a day). The sender picks 1, 2 or 7 days, sees who has seen it and may take it back in the first 5 minutes. A new notice rings once (each person can mute it in the bell). Replies go to the sender only. OFF hides "Send notice" and the notices for everyone.',
  SAVED: (on: boolean) => `Notices switched ${on ? 'ON' : 'OFF'} for everyone.`,
} as const
/** Where the lines under the sender's name start in a notice: circle (20 / 22 px) + gap 8 px. */
export const NOTICE_INDENT = { md: 'pl-7', lg: 'pl-[1.875rem]' } as const
