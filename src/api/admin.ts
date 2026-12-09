import { api } from './client'
import { ADMIN_ENDPOINT } from '../constants/admin'

/* Users & Roles (POST_FG routes/admin.routes.ts, 2026-10-15): admin / developer only. */

export type AccessLevel = 'none' | 'viewer' | 'editor'

export type AdminUser = {
  id: number
  name: string
  email: string
  status: 'active' | 'inactive'
  roles: string[]
  team: string | null
  facilities: string[]
  addedBy: string | null
  createdAt: string | null
  lastLoginAt: string | null
  welcomeSentAt: string | null
  welcomeError: string | null
  /** light / dark mode the person picked (2026-11-26); null = never picked (light) */
  theme: 'light' | 'dark' | null
}

export type UserOptions = {
  roles: { key: string; label: string; description: string | null; isSystem: boolean }[]
  teams: { key: string; label: string }[]
  facilityScopedTeams: string[]
  facilities: { code: string; name: string | null }[]
  emailDomain: string
}

export type UserBody = { email?: string; name?: string; roles?: string[]; team?: string | null; facilities?: string[]; status?: 'active' | 'inactive'; sendEmail?: boolean }

/**
 * locked = page access cannot be changed (developer: Editor on every page, new ones too); capabilitiesAlwaysOn = every
 * special permission is on whatever the rows say (admin / developer). grants = every page of the list (2026-12-02).
 */
export type RoleItem = { key: string; label: string; description: string | null; isSystem: boolean; locked: boolean; capabilitiesAlwaysOn: boolean; users: number; grants: Record<string, AccessLevel> }
/** isCapability = a special permission (on = editor, off = none), e.g. "PO Review: edit all fields". */
export type RolePage = { slug: string; label: string; section: string; isSection: boolean; isCapability?: boolean; description?: string | null }
/** Roles are a fixed list (backend ROLE_CATALOG): only a role's page access can be changed here. */
export type RoleBody = { grants: Record<string, AccessLevel> }

const json = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) })

export const listUsers = (signal?: AbortSignal) => api<AdminUser[]>(ADMIN_ENDPOINT.USERS, { signal })
export const getUserOptions = (signal?: AbortSignal) => api<UserOptions>(ADMIN_ENDPOINT.USER_OPTIONS, { signal })
export const createUser = (body: UserBody) => api<AdminUser>(ADMIN_ENDPOINT.USERS, json('POST', body))
export const updateUser = (id: number, body: UserBody) => api<AdminUser>(ADMIN_ENDPOINT.USER(id), json('PATCH', body))
export const resendWelcome = (id: number) => api<{ sent: boolean; error: string | null }>(ADMIN_ENDPOINT.WELCOME(id), { method: 'POST' })

export const listRoles = (signal?: AbortSignal) => api<RoleItem[]>(ADMIN_ENDPOINT.ROLES, { signal })
export const getRolePages = (signal?: AbortSignal) => api<RolePage[]>(ADMIN_ENDPOINT.ROLE_PAGES, { signal })
export const updateRole = (key: string, body: RoleBody) => api<RoleItem>(ADMIN_ENDPOINT.ROLE(key), json('PATCH', body))

// ---- Email: mailing lists (POST_FG routes/mail-lists.routes.ts, 2026-10-30) ----

export type RecipientKind = 'to' | 'cc' | 'bcc'
export type MailRecipient = { id: number; email: string; kind: RecipientKind; paused: boolean; addedBy: string | null; addedAt: string; updatedAt: string }
/** One mail the ERP sends (catalog in the backend) and who gets it. */
export type MailList = { key: string; name: string; description: string; area: string; enabled: boolean; recipients: MailRecipient[] }
export type MailListChange = { at: string; by: string | null; what: string }
export type MailTestResult = { to: string[]; cc: string[]; bcc: string[] }

export const listMailLists = (signal?: AbortSignal) => api<MailList[]>(ADMIN_ENDPOINT.MAIL_LISTS, { signal })
export const setMailListEnabled = (key: string, enabled: boolean) => api<MailList>(ADMIN_ENDPOINT.MAIL_LIST(key), json('PUT', { enabled }))
export const addMailRecipient = (key: string, body: { email: string; kind: RecipientKind }) => api<MailList>(ADMIN_ENDPOINT.MAIL_RECIPIENTS(key), json('POST', body))
export const updateMailRecipient = (key: string, id: number, body: { kind?: RecipientKind; paused?: boolean }) =>
  api<MailList>(ADMIN_ENDPOINT.MAIL_RECIPIENT(key, id), json('PATCH', body))
export const removeMailRecipient = (key: string, id: number) => api<MailList>(ADMIN_ENDPOINT.MAIL_RECIPIENT(key, id), { method: 'DELETE' })
export const getMailListHistory = (key: string, signal?: AbortSignal) => api<MailListChange[]>(ADMIN_ENDPOINT.MAIL_HISTORY(key), { signal })
export const sendMailListTest = (key: string, onlyMe: boolean) => api<MailTestResult>(ADMIN_ENDPOINT.MAIL_TEST(key), json('POST', { onlyMe }))

/* Admin > Server (2026-11-04; developers only): GET /admin/server, POST /admin/server/cleanup { apply }. */
export type CleanupRun = { at: string; apply: boolean; folders: number; removed: number; removedBytes: number; keptBytes: number; kept: { reason: string; n: number }[] }
export type ServerView = {
  disk: { path: string; totalBytes: number; freeBytes: number; usedPct: number; at: string } | null
  thresholds: { warnPct: number; errorPct: number }
  cleanup: { enabled: boolean; s3: boolean; minAgeHours: number; staleDays: number; everyHours: number; last: CleanupRun | null }
}
export const getServer = (signal?: AbortSignal) => api<ServerView>(ADMIN_ENDPOINT.SERVER, { signal })
export const runServerCleanup = (apply: boolean) => api<ServerView & { run: CleanupRun | null }>(ADMIN_ENDPOINT.SERVER_CLEANUP, json('POST', { apply }))

/* Admin > Data sync (2026-11-17; developers only): GET /admin/data-sync, POST /admin/data-sync/pepims | dev-copy, PUT /admin/data-sync/nightly. */
export type DataSyncJob = 'pepims' | 'devCopy'
export type DataSyncRun = { startedAt: string | null; finishedAt: string | null; by: string | null; ok: boolean | null; error: string | null; summary: Record<string, number> | null }
export type DataSyncStatus = {
  database: string
  targetDb: string
  allowed: boolean
  running: DataSyncJob | null
  pepims: DataSyncRun
  devCopy: DataSyncRun
  nightly: { enabled: boolean; lastDate: string | null; changedBy: string | null; changedAt: string | null; atIst: string; timerOn: boolean }
}
export const getDataSync = (signal?: AbortSignal) => api<DataSyncStatus>(ADMIN_ENDPOINT.DATA_SYNC, { signal })
export const startDataSync = (job: DataSyncJob) => api<DataSyncStatus & { state: 'started' }>(ADMIN_ENDPOINT.DATA_SYNC_RUN(job === 'pepims' ? 'pepims' : 'dev-copy'), json('POST', {}))
export const setNightlyDataSync = (enabled: boolean) => api<DataSyncStatus>(ADMIN_ENDPOINT.DATA_SYNC_NIGHTLY, json('PUT', { enabled }))

/* Uniware SKU sync (backend 2026-12-02): GET /admin/data-sync/uniware-skus, POST { mode } (202; 409 running / apply not allowed here). */
export type UniwareSkuSyncMode = 'report' | 'apply'
export type UniwareSkuSyncRun = {
  id: number; mode: UniwareSkuSyncMode; status: 'running' | 'succeeded' | 'failed'; triggeredBy: string; databaseName: string
  startedAt: string; finishedAt: string | null; summary: Record<string, number> | null; error: string | null
}
export type UniwareSkuSyncStatus = {
  database: string; enabled: boolean; mode: UniwareSkuSyncMode
  /** Why apply can't run on this server (null = it can). */
  applyBlocked: string | null
  running: number | null
  nightly: { atIst: string; lastDate: string | null; timerOn: boolean }
  runs: UniwareSkuSyncRun[]
}
export const getUniwareSkuSync = (signal?: AbortSignal) => api<UniwareSkuSyncStatus>(ADMIN_ENDPOINT.UNIWARE_SKU_SYNC, { signal })
export const startUniwareSkuSync = (mode: UniwareSkuSyncMode) =>
  api<{ state: 'started'; runId: number; mode: UniwareSkuSyncMode }>(ADMIN_ENDPOINT.UNIWARE_SKU_SYNC, json('POST', { mode }))

/* Admin > Monitor (2026-11-05; developers only): GET /admin/monitor/access, /overview?window=, /peak?at=. */
export type MonitorPart<T> = { ok: boolean; error: string | null; data: T | null }
export type MonitorAccessCheck = { action: string; ok: boolean; error: string | null }
/** Which POST_FG this server is: its database (mcaff_postfg_dev / _prod) and log group. */
export type MonitorEnv = { database: string; logGroup: string }
export type MonitorAccess = { onServer: boolean; instanceId: string | null; logGroup: string; region: string; env: MonitorEnv; checks: MonitorAccessCheck[] }
export type HealthPoint = {
  t: string; rssMb: number | null; heapUsedMb: number | null; cpuPct: number | null; loopP99Ms: number | null; loopMaxMs: number | null
  requests: number | null; errors5xx: number | null; errors4xx: number | null; slow: number | null; avgMs: number | null; maxMs: number | null
  activeRequests: number | null; dbPoolSize: number | null; dbPoolFree: number | null; dbPoolWaiting: number | null; dbPoolMaxWaiting: number | null
  running: string[]
}
export type AlertRow = { t: string; level: string; code: string; source: string; msg: string; reason: string; fix: string; requestId: string; jobId: string; path: string; errorCode: string }
export type AlertCount = { code: string; level: string; count: number; last: string }
/* Only POST_FG itself since 2026-11-26 (user): no machine / shared-database metrics, no alarms. */
export type MonitorOverview = {
  onServer: boolean; window: string; from: string; to: string; env: MonitorEnv
  health: MonitorPart<HealthPoint[]>; alerts: MonitorPart<AlertRow[]>; alertCounts: MonitorPart<AlertCount[]>
}
export type PeakApi = { method: string; path: string; calls: number; avgMs: number; maxMs: number; dbQueries: number; kb: number }
export type PeakJob = { jobId: string; source: string; lines: number; from: string; to: string; firstMsg: string }
export type MonitorPeak = {
  at: string; from: string; to: string
  health: MonitorPart<HealthPoint | null>; apis: MonitorPart<PeakApi[]>; jobs: MonitorPart<PeakJob[]>; alerts: MonitorPart<AlertRow[]>
}
export const getMonitorAccess = (signal?: AbortSignal) => api<MonitorAccess>(ADMIN_ENDPOINT.MONITOR_ACCESS, { signal })
export const getMonitorOverview = (window: string, signal?: AbortSignal) => api<MonitorOverview>(ADMIN_ENDPOINT.MONITOR_OVERVIEW(window), { signal })
export const getMonitorPeak = (at: string, signal?: AbortSignal) => api<MonitorPeak>(ADMIN_ENDPOINT.MONITOR_PEAK(at), { signal })

/* Admin > Monitor > Errors (2026-11-26; developers only): read from CloudWatch, nothing stored. */
export type ErrorKind = 'server' | 'background' | 'browser'
export type ErrorGroup = {
  what: string; where: string; count: number; first: string; last: string; people: number
  level: string; status: number | null; error: string; reason: string; fix: string; requestId: string; jobId: string
  lastUser: { id: number; name: string; email: string } | null
}
export type MonitorErrors = {
  onServer: boolean; window: string; from: string; to: string; env: MonitorEnv
  totals: Record<ErrorKind, number>
  server: MonitorPart<ErrorGroup[]>; background: MonitorPart<ErrorGroup[]>; browser: MonitorPart<ErrorGroup[]>
}
export type RequestLine = { t: string; level: string; code: string; source: string; msg: string; reason: string; fix: string; fields: Record<string, unknown> }
export const getMonitorErrors = (window: string, signal?: AbortSignal) => api<MonitorErrors>(ADMIN_ENDPOINT.MONITOR_ERRORS(window), { signal })

/* People & Errors (2026-12-01): per person, from CloudWatch. */
export type PersonRow = {
  userId: number; name: string | null; email: string | null
  requests: number; errors: number; serverErrors: number; browserErrors: number; slow: number; lastSeen: string
  lastError: { at: string; code: string; path: string; page: string; error: string; requestId: string } | null
}
export type MonitorPeople = { onServer: boolean; window: string; from: string; to: string; env: MonitorEnv; people: MonitorPart<PersonRow[]> }
export type TimelineLine = {
  t: string; code: string; level: string; kind: 'request' | 'browser' | 'other'; ok: boolean
  method: string; path: string; page: string; status: number | null; ms: number | null; errorCode: string; error: string; msg: string; requestId: string
}
export type MonitorPerson = {
  onServer: boolean; window: string; from: string; to: string
  user: { id: number; name: string | null; email: string | null } | null
  quiet: boolean; errorsOnly: boolean; lines: MonitorPart<TimelineLine[]>
}
export const getMonitorPeople = (window: string, signal?: AbortSignal) => api<MonitorPeople>(ADMIN_ENDPOINT.MONITOR_PEOPLE(window), { signal })
export const getMonitorPerson = (id: number, window: string, o: { errorsOnly: boolean; quiet: boolean }, signal?: AbortSignal) =>
  api<MonitorPerson>(ADMIN_ENDPOINT.MONITOR_PERSON(id, window, o.errorsOnly, o.quiet), { signal })
export const getMonitorErrorCount = (signal?: AbortSignal) => api<{ onServer: boolean; lastHour: number | null }>(ADMIN_ENDPOINT.MONITOR_ERRORS_COUNT, { signal })
export const getRequestLines = (id: string, signal?: AbortSignal) => api<{ onServer: boolean; requestId: string; lines: RequestLine[] }>(ADMIN_ENDPOINT.MONITOR_ERROR_REQUEST(id), { signal })
