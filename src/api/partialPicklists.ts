import { api } from './client'
import { PARTIAL_PICKLISTS_ENDPOINT } from '../constants/partialPicklists'

/* Partial picklists upload (2026-12-31): POST_FG routes/partial-picklists.routes.ts. */
export interface PicklistRow {
  row: number; poNumber: string; uid: string | null; channel: string | null; facility: string | null
  from: string | null; to: string | null; status: 'change' | 'same' | 'error'; error: string | null; note: string | null; marked: boolean
}
export interface PicklistCheck { fileName: string; counts: { rows: number; change: number; same: number; errors: number; unmarked: number }; rows: PicklistRow[] }
export interface PicklistBody { fileName: string; rows: Record<string, string | number>[] }

/** Every row's old and new number; nothing is saved. */
export const checkPartialPicklists = (body: PicklistBody) => api<PicklistCheck>(`${PARTIAL_PICKLISTS_ENDPOINT}/check`, { method: 'POST', body: JSON.stringify(body) })
/** Saves the good rows. seen = the old values shown to the person: one changed since is not overwritten. */
export const savePartialPicklists = (body: PicklistBody & { seen: Record<string, string | null> }) =>
  api<PicklistCheck & { saved: number }>(PARTIAL_PICKLISTS_ENDPOINT, { method: 'POST', body: JSON.stringify(body) })
