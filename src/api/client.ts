import { API_BASE_URL, AUTH_ENDPOINTS, ERROR_CODE } from '../constants/auth'
import { rememberError } from '../lib/lastError'
import { messageForStatus, plainMessage } from '../lib/friendlyError'
import { flushClientErrors, reportClientError } from '../lib/clientErrors'
import { notifySignedOut } from '../lib/session'

/*
 * Every backend call goes through here: the session cookie is sent (credentials: 'include'), success bodies are
 * { data }, failures { error: { code, message, details } } and become an ApiError the caller branches on by code.
 */

/*
 * Every failure becomes an ApiError (2026-11-26, user: "proper messages, not codes and gibberish"). The constructor
 * cleans the text, so every place that builds one (here and the hand-written fetches in other api files) gives a
 * person-readable message: our backend's own message when it is plain, else the plain sentence of its kind (a proxy's
 * HTML 502 page, "Bad Gateway", a stack trace, a code). rawMessage keeps the original for Report a problem / console.
 */
export class ApiError extends Error {
  /** The server's own text, before cleaning; never shown on a page. */
  public rawMessage: string
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
    public requestId?: string,
  ) {
    super(status === 0 ? messageForStatus(0) : plainMessage(status, message))
    this.rawMessage = message
  }
}

const failure = (res: Response, body: unknown, path: string): ApiError => {
  const err = (body as { error?: { code?: string; message?: string; details?: unknown; requestId?: string } } | null)?.error
  const code = err?.code ?? `HTTP_${res.status}`
  const raw = err?.message ?? res.statusText
  const requestId = err?.requestId ?? res.headers.get('X-Request-Id') ?? undefined
  // kept for "Report a problem" (lib/lastError.ts); a signed-out check is not an error the person saw
  if (res.status !== 401) rememberError({ status: res.status, code, message: raw, requestId, path })
  // signed out while working (2026-12-01): the banner offers sign-in again (the start-up 'who am I' check is not it)
  else if (!path.startsWith(AUTH_ENDPOINTS.ME)) notifySignedOut()
  // no JSON error body = not our backend's answer (a proxy / gateway page): only the sentence of its kind
  return new ApiError(res.status, code, err ? raw : '', err?.details, requestId)
}

/** A request the page itself cancelled (React Query on leave / refetch): never reported as "can't reach the server". */
const isCancelled = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError'

const networkFailure = () => {
  reportClientError({ kind: 'network', message: "Can't reach the server", code: ERROR_CODE.NETWORK, status: 0 })
  return new ApiError(0, ERROR_CODE.NETWORK, '')
}

export const apiUrl = (path: string) => `${API_BASE_URL}${path}`
/**
 * The screen the person is on, logged with each call (2026-12-01: Admin > Monitor > People & Errors timelines). Only
 * when the API is on this page's own address (prod / dev): a custom header to another address would add a CORS check
 * to every call (the Bulk portal, a laptop).
 */
const sameOrigin = (() => { try { return new URL(API_BASE_URL, window.location.href).origin === window.location.origin } catch { return false } })()
const pageHeader = (): Record<string, string> => (sameOrigin ? { 'X-Page': window.location.pathname.slice(0, 200) } : {})

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(apiUrl(path), {
      ...init,
      credentials: 'include',
      headers: { Accept: 'application/json', ...pageHeader(), ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    })
  } catch (e) {
    if (isCancelled(e)) throw e // the page stopped this request (left / reloaded): not a connection problem
    throw networkFailure()
  }
  if (res.status === 204) return undefined as T

  const body = await res.json().catch(() => null)
  if (!res.ok) throw failure(res, body, path)
  flushClientErrors()
  return body?.data as T
}

/** Like api(), for a multipart form (file uploads): the browser sets the multipart Content-Type itself. */
export async function apiForm<T>(path: string, form: FormData): Promise<T> {
  let res: Response
  try {
    res = await fetch(apiUrl(path), { method: 'POST', body: form, credentials: 'include', headers: { Accept: 'application/json' } })
  } catch (e) {
    if (isCancelled(e)) throw e // the page stopped this request (left / reloaded): not a connection problem
    throw networkFailure()
  }
  const body = await res.json().catch(() => null)
  if (!res.ok) throw failure(res, body, path)
  flushClientErrors()
  return body?.data as T
}

/** Like api(), for list endpoints: also returns the body's meta (paging totals). */
export async function apiWithMeta<T, M>(path: string, init: RequestInit = {}): Promise<{ data: T; meta: M }> {
  let res: Response
  try {
    res = await fetch(apiUrl(path), { ...init, credentials: 'include', headers: { Accept: 'application/json', ...init.headers } })
  } catch (e) {
    if (isCancelled(e)) throw e // the page stopped this request (left / reloaded): not a connection problem
    throw networkFailure()
  }
  const body = await res.json().catch(() => null)
  if (!res.ok) throw failure(res, body, path)
  flushClientErrors()
  return { data: body?.data as T, meta: body?.meta as M }
}
