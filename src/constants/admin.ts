/* Users & Roles page (2026-10-15). */

export const ADMIN_ENDPOINT = {
  USERS: '/admin/users',
  USER_OPTIONS: '/admin/users/options',
  USER: (id: number) => `/admin/users/${id}`,
  WELCOME: (id: number) => `/admin/users/${id}/welcome-email`,
  ROLES: '/admin/roles',
  ROLE_PAGES: '/admin/roles/pages',
  ROLE: (key: string) => `/admin/roles/${encodeURIComponent(key)}`,
  // Server: disk + local cleanup (2026-11-04; developers only)
  SERVER: '/admin/server',
  SERVER_CLEANUP: '/admin/server/cleanup',
  // Monitor: CloudWatch logs + metrics (2026-11-05; developers only)
  MONITOR_ACCESS: '/admin/monitor/access',
  MONITOR_OVERVIEW: (window: string) => `/admin/monitor/overview?window=${encodeURIComponent(window)}`,
  MONITOR_PEAK: (at: string) => `/admin/monitor/peak?at=${encodeURIComponent(at)}`,
  MONITOR_ERRORS: (window: string) => `/admin/monitor/errors?window=${encodeURIComponent(window)}`,
  MONITOR_ERRORS_COUNT: '/admin/monitor/errors/count',
  /** People & Errors (2026-12-01). */
  MONITOR_PEOPLE: (window: string) => `/admin/monitor/people?window=${encodeURIComponent(window)}`,
  MONITOR_PERSON: (id: number, window: string, errorsOnly: boolean, quiet: boolean) =>
    `/admin/monitor/people/${id}?window=${encodeURIComponent(window)}&errorsOnly=${errorsOnly}&quiet=${quiet}`,
  MONITOR_ERROR_REQUEST: (id: string) => `/admin/monitor/errors/request/${encodeURIComponent(id)}`,
  CLIENT_ERRORS: '/client-errors',
  // Users & Roles -> Email (2026-10-30; POST_FG routes/mail-lists.routes.ts)
  MAIL_LISTS: '/admin/mail-lists',
  MAIL_LIST: (key: string) => `/admin/mail-lists/${encodeURIComponent(key)}`,
  MAIL_RECIPIENTS: (key: string) => `/admin/mail-lists/${encodeURIComponent(key)}/recipients`,
  MAIL_RECIPIENT: (key: string, id: number) => `/admin/mail-lists/${encodeURIComponent(key)}/recipients/${id}`,
  MAIL_HISTORY: (key: string) => `/admin/mail-lists/${encodeURIComponent(key)}/history`,
  MAIL_TEST: (key: string) => `/admin/mail-lists/${encodeURIComponent(key)}/test`,
  // Data sync: PEPIMS -> prod + dev -> prod, one way (2026-11-17; developers only)
  DATA_SYNC: '/admin/data-sync',
  DATA_SYNC_RUN: (job: 'pepims' | 'dev-copy') => `/admin/data-sync/${job}`,
  DATA_SYNC_NIGHTLY: '/admin/data-sync/nightly',
  // Uniware Item Master -> SKUs (backend modules/uniware-sku-sync, 2026-12-02; admins + developers)
  UNIWARE_SKU_SYNC: '/admin/data-sync/uniware-skus',
} as const

/** Only this role sees Admin > Server (2026-11-04; POST_FG ROLES.DEVELOPER). */
export const DEVELOPER_ROLE = 'developer'

export const ACCESS_LABEL: Record<string, string> = { none: 'Hidden', viewer: 'View', editor: 'Edit' }
export const ACCESS_LEVELS = ['none', 'viewer', 'editor'] as const

export const ADMIN_TEXT = {
  THEME: 'Mode',
  THEME_DARK: 'Uses dark mode',
  THEME_LIGHT: 'Uses light mode (or never switched)',
  TITLE: 'Users & Roles',
  SUB: 'Add people, give them a role (which pages they can open, view or edit), a PO Overview team and facilities. They get a welcome email and sign in with Google.',
  ADD_USER: 'Add user',
  FIXED_ROLES: 'Roles are a fixed list. To add a new role, ask the developer (it is added with a migration).',
  SYSTEM_ROLE: 'Built-in role: Edit on every page, new pages included. It cannot be changed here.',
  /** Admin / developer have every special permission whatever is saved (2026-12-02: Admin's pages became editable). */
  CAPABILITY_ALWAYS_ON: 'Always on',
  /** A new page starts Hidden for every role except Developer (2026-12-02, user). */
  NEW_PAGE_HIDDEN: 'A new page starts Hidden for every role (Developer always has Edit).',
  /** Developers only: a sidebar page the backend's page list does not have = hidden for everyone. */
  PAGES_MISSING: (labels: string) => `Not in the backend page list, so hidden for everyone: ${labels}. Add it to PAGES in POST_FG src/constants/auth.ts.`,
  NO_ADMIN_PAGE: 'Users & Roles stays with admins and developers; it cannot be given to a role.',
  EMAIL_NOT_SENT: 'Not sent',
  ADDED: (email: string, emailed: boolean) => `${email} added.${emailed ? ' The welcome email is on its way.' : ''}`,
  SAVED: 'Saved.',
  RESENT: (email: string) => `Welcome email sent to ${email}.`,
} as const

/** Users & Roles -> Email (2026-10-30): who gets each mail the ERP sends. */
export const RECIPIENT_KINDS = ['to', 'cc', 'bcc'] as const
export const RECIPIENT_KIND_LABEL: Record<(typeof RECIPIENT_KINDS)[number], string> = { to: 'To', cc: 'CC', bcc: 'BCC' }
export const EMAIL_TEXT = {
  TAB: 'Email',
  SUB: 'Every mail the ERP sends, and who gets it. Anyone can be added (any email address) as To, CC or BCC; pause a person to skip them without removing them. New mails appear here when they are added to the ERP.',
  ADD: 'Add recipient',
  NOBODY: 'Nobody gets this mail yet.',
  OFF: 'Switched off: nobody gets this mail.',
  TEST_ME: 'Send test to me',
  TEST_LIST: 'Send test to the list',
  HISTORY: 'History',
  NO_HISTORY: 'No changes yet.',
  ADDED: (email: string) => `${email} added.`,
  REMOVED: (email: string) => `${email} removed.`,
  TESTED: (to: string[]) => `Test sent to ${to.join(', ')}.`,
} as const

/**
 * Users & Roles -> Settings (2026-10-22, user: "keep it as tabs so we can add more later"): one inner tab per group of
 * settings. Add a new group here and its component in pages/Admin.tsx SettingsTab.
 */
export const SETTINGS_SECTIONS = [
  { key: 'po-verify', label: 'PO verification', hint: 'Verify POs against the original before the Uniware CSV, per channel' },
  { key: 'po-intake', label: 'PO intake', hint: 'Which channels are processed and how many POs a day' },
  { key: 'notices', label: 'Notices', hint: 'Short notes people send each other in the bell (kept 2 days)' },
  { key: 'bulk-orders', label: 'Bulk Orders', hint: 'Bulk Orders portal: proof of payment check per order type' },
  { key: 'open-po-working', label: 'Open PO Working', hint: 'The planning team email (To / CC, text, when), who hears about requests in the bell, and picklists in Uniware' },
  { key: 'facility', label: 'Facility', hint: 'Per channel: pick the warehouse a PO ships from (this PO only)' },
  { key: 'sale-orders', label: 'Sale orders', hint: 'Re-punch / Cancel of sale orders: on or off, and whether each needs approval' },
  // DUMMY group (pages/SettingsDummy.tsx): only to see the layout; nothing is saved. (Notifications became the Email tab.)
  { key: 'review-rules', label: 'PO review rules', hint: 'Dummy: tolerances and approval', dummy: true },
] as const
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['key']

/** Admin > Server (2026-11-04; developers only): disk + local cleanup. */
export const SERVER_TEXT = {
  TAB: 'Server',
  SUB: 'The server disk where POs are worked on, and the cleanup that removes local copies once they are safe in S3 (S3 keeps everything). Developers only.',
  DISK: 'Server disk',
  USED: 'used',
  FREE: (free: string, total: string) => `${free} free of ${total}`,
  THRESHOLDS: (warn: number, err: number) => `Checked every hour: a warning in the server log at ${warn}% used, an error at ${err}%.`,
  NO_DISK: 'The server could not read its disk size.',
  CLEANUP: 'Local cleanup',
  ON: 'Switched on',
  OFF: 'Switched off',
  NO_S3: 'S3 off: nothing is removed',
  OFF_HINT: 'LOCAL_CLEANUP_ENABLED is not true on this server: nothing is removed by itself and the disk keeps filling. Set it to true in the server settings (SSM) and restart, or run it here now.',
  RULE_FINISHED: (h: number) => `Finished POs (completed / rejected / not a PO): their local copy goes ${h} h after they finished.`,
  RULE_STALE: (d: number) => `Failed (or dismissed), in review or waiting for approval for ${d} days: the local copy goes too (review, approval and Try again read S3).`,
  RULE_S3: 'Never removed unless every file is confirmed in S3 (else it is uploaded again and removed on a later run).',
  RULE_EVERY: (h: number) => `Runs every ${h} h by itself when switched on.`,
  LAST_RUN: 'Last run',
  NEVER: 'Not run yet on this server.',
  REMOVED: (n: number, size: string) => `removed ${n} folder(s), ${size}`,
  WOULD_REMOVE: (n: number, size: string) => `check only: would remove ${n} folder(s), ${size}`,
  KEPT: (n: number, size: string) => `kept ${n} (${size})`,
  CHECK: 'Check now (removes nothing)',
  CHECKING: 'Checking…',
  RUN: 'Run cleanup now',
  RUNNING: 'Cleaning…',
} as const

/** Admin > Monitor (2026-11-05; developers only): the server's CloudWatch logs + metrics, read with the EC2's own role. */
// 30d (2026-12-01): prod logs are kept 30 days
export const MONITOR_WINDOWS = ['1h', '24h', '7d', '30d'] as const
export type MonitorWindow = (typeof MONITOR_WINDOWS)[number]
/** Admin > Data sync (2026-11-17, user: "nightly ~1 AM IST until I say; one way only; a tab for developers"). */
export const DATA_SYNC_TEXT = {
  TAB: 'Data sync',
  SUB: 'One way only: PEPIMS → this database and dev → this database. Nothing is ever written into PEPIMS or dev. Developers only.',
  NOT_HERE: (db: string, target: string) => `This server's database is ${db}: the jobs write only into ${target}, so they run only on prod.`,
  NIGHTLY: 'Every night',
  NIGHTLY_HINT: (at: string) => `At ${at} IST: Sync from PEPIMS, then Copy from dev. A server that was down at that time catches up until 07:00 IST.`,
  NIGHTLY_ON: 'ON', NIGHTLY_OFF: 'OFF',
  TURN_OFF: 'Turn off', TURN_ON: 'Turn on',
  LAST_NIGHT: (d: string | null) => (d ? `Last nightly run: ${d}` : 'Not run at night yet'),
  CHANGED: (by: string | null, at: string) => `Switched by ${by ?? 'someone'} at ${at}`,
  JOBS: {
    pepims: { TITLE: 'Sync from PEPIMS', WHAT: 'New and changed POs, lines and change logs of PEPIMS come in. PEPIMS is only read.', BUTTON: 'Sync from PEPIMS now' },
    devCopy: { TITLE: 'Copy from dev', WHAT: 'New and changed work of dev (POs, uploads, reviews, approvals, History, users, masters) comes in. Dev is only read.', BUTTON: 'Copy from dev now' },
  },
  RUNNING: 'Running…',
  NEVER: 'Never run',
  LAST: (at: string, by: string | null) => `Last run ${at}${by ? ` · ${by}` : ''}`,
  FAILED: (why: string) => `Failed: ${why}`,
  STARTED: 'Started: the result shows here when it ends.',
  SUMMARY: {
    read: 'PEPIMS POs read', inserted: 'new', linked: 'linked', updated: 'updated', unchanged: 'unchanged', conflicts: 'kept ours', logsAdded: 'History lines',
    posLinked: 'dev POs matched', posAdded: 'dev POs added', posUpdated: 'dev-only POs updated', linesAdded: 'lines added', usersAdded: 'users added', history: 'History rows', uploads: 'uploads copied / updated', rowsWritten: 'rows written in all', prodOwnKept: "prod's own rows kept (not overwritten)",
  } as Record<string, string>,
} as const
export const DATA_SYNC_REFRESH_MS = 10_000

/** Admin > Data sync: the Uniware SKU sync card (2026-12-09). */
export const UNIWARE_SKU_SYNC_TEXT = {
  TITLE: 'Uniware SKUs',
  WHAT: 'New SKUs and their name, MRP, EAN, HSN, GST, brand, sizes, weight and shelf life come from Uniware\'s Item Master into PEP SKUs and the shared SKU list. Uniware is only read.',
  NIGHTLY: (at: string, on: boolean) => (on ? `Every day at ${at} IST (a server that was down catches up until 11:00 IST).` : 'The nightly run is off on this server.'),
  LAST_NIGHT: (d: string | null) => (d ? `Last nightly run: ${d}` : 'Not run at night yet'),
  OFF: 'Off', ON: 'On',
  MODE: { apply: 'writes changes', report: 'report only' } as Record<string, string>,
  APPLY_BLOCKED: (why: string) => `Sync now can only report here: ${why}.`,
  REPORT_BUTTON: 'Check now (report only)',
  APPLY_BUTTON: 'Sync now',
  STARTED: 'Started: the result shows here when it ends (about a minute).',
  NO_RUNS: 'No runs yet.',
  RUNS: 'Last runs',
  BY: (by: string) => (by === 'nightly' ? 'automatic' : by),
  SUMMARY: {
    skusAdded: 'new SKUs', skusUpdated: 'updated', skusDeactivated: 'set inactive', skusActivated: 'set active again',
    skusDetailsUpdated: 'new sizes / weight / shelf life', detailsFailed: 'details not read',
  } as Record<string, string>,
} as const

/** Admin > Monitor > People & Errors (2026-12-01): per person, from CloudWatch. */
export const PEOPLE_TEXT = {
  TITLE: 'People & Errors',
  SUB: 'Everyone active in this window: what they did and the errors they hit. Click a person for their timeline; click a line for every log line of that request.',
  SEARCH: 'Name, email, error code or page…',
  WITH_ERRORS: 'Only people with errors',
  COLS: ['Person', 'Requests', 'Errors seen', 'Server errors', 'Browser errors', 'Slow', 'Last error', 'Last seen'],
  LINE_COLS: ['Time (IST)', '', 'Page', 'What', 'Status', 'ms', 'Error'],
  ERRORS_ONLY: 'Errors only',
  SHOW_POLLING: 'Show background refreshes',
  POLLING_HINT: 'Screens re-read notifications, notices and sync status every few seconds; they are hidden unless they failed.',
  COPY: 'Copy for Claude',
  COPIED: 'Copied',
  COPY_HINT: 'Copies who, when, the failing lines and their request ids: paste it into the chat.',
  OK: 'OK', ERROR: 'Error', BROWSER: 'Browser',
  LOADING: 'Reading CloudWatch…',
  NONE: 'Nobody matches.',
  NO_LINES: 'Nothing in this window.',
} as const

export const MONITOR_TEXT = {
  TAB: 'Monitor',
  SUB: "This POST_FG only: the errors people saw, what failed in the background, browser errors, and the app's own health. From CloudWatch, developers only.",
  APP: 'POST_FG',
  ENV: (db: string) => (/prod/i.test(db) ? 'PROD' : /dev/i.test(db) ? 'DEV' : /test/i.test(db) ? 'TEST' : db),
  WINDOW: { '1h': 'Last hour', '24h': 'Last 24 hours', '7d': 'Last 7 days', '30d': 'Last 30 days' } as Record<MonitorWindow, string>,
  REFRESH: 'Refresh',
  UPDATED: (t: string) => `Updated ${t}`,
  NOT_ON_SERVER: 'Not on the server. The Monitor reads CloudWatch only with the server role (never laptop keys): open it on dev or prod.',
  ACCESS: 'AWS access (the server role)',
  ACCESS_OK: 'All reads allowed',
  ACCESS_MISSING: (n: number) => `${n} read${n === 1 ? '' : 's'} not allowed yet: ask the AWS admin to add ${n === 1 ? 'it' : 'them'} to the EC2 role`,
  PART_FAILED: 'Could not read this part',
  TILES: {
    SERVER: 'Errors people saw', BACKGROUND: 'Failed in the background', BROWSER: 'Browser errors', REQUESTS: 'Requests', SLOW: 'Slow requests',
  },
  ERRORS: 'Errors',
  ERRORS_SUB: 'The same problem is one row with its count. Click a row for the details and the full log of that request.',
  KINDS: { server: 'People saw', background: 'Background jobs', browser: 'Browser' } as Record<'server' | 'background' | 'browser', string>,
  KIND_HINT: {
    server: 'A request refused or failed on the server: what the person got, on which screen / API.',
    background: 'Jobs nobody clicked: Uniware sync, robots, OCR, Gmail, data sync, cleanups.',
    browser: "Errors the server never saw: a page crashed, the server couldn't be reached, a page file was missing after a deploy.",
  } as Record<'server' | 'background' | 'browser', string>,
  COLS: { WHAT: 'What happened', WHERE: 'Where', TIMES: 'Times', PEOPLE: 'People', LAST: 'Last seen', WHO: 'Last person' },
  NO_ERRORS: 'Nothing in this window. 🎉',
  DETAIL: { ERROR: 'Error', REASON: 'Why', FIX: 'How to fix', FIRST: 'First seen', REQUEST: 'Request', JOB: 'Job', STATUS: 'HTTP status', SHOW_LOG: 'Show the full log of this request', LOG_EMPTY: 'No log lines found (older than 7 days?).' },
  HEALTH: 'App health',
  HEALTH_SUB: "POST_FG's own process: requests, response time, memory and its database connections. Click a point to see what was running then.",
  CHARTS: {
    REQUESTS: 'Requests per 5 min (errors, slow)', LATENCY: 'Response time (avg / max ms)', APP_MEMORY: 'App memory (MB)', POOL: 'Database connections (waiting / free)',
  },
  NO_DATA: 'No data in this window.',
  ALERTS: 'All warnings (load hints and errors)',
  ALERT_ALL: 'All',
  ALERT_NONE: 'No warnings or errors in this window.',
  ALERT_NEWEST: (n: number) => `Newest ${n}`,
  PEAK: (t: string) => `What was running around ${t}`,
  PEAK_SUB: 'The 5 minutes before this point and 1 minute after.',
  PEAK_APIS: 'APIs (by slowest)',
  PEAK_JOBS: 'Background jobs',
  PEAK_RUNNING: 'Running at the health check',
  PEAK_ALERTS: 'Warnings + errors then',
  PEAK_NONE: 'Nothing logged.',
  CLOSE: 'Close',
  LOADING: 'Loading…',
} as const
