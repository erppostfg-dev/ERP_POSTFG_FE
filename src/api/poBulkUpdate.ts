import { api } from './client'
import { PO_BULK_ENDPOINT } from '../constants/poBulkUpdate'

/* PO Overview bulk update (2026-12-31): POST_FG routes/po-bulk-update.routes.ts. */
type Value = string | number | null
export interface BulkUpdateRow {
  row: number; poNumber: string; uid: string | null; channel: string | null; facility: string | null
  changes: { field: string; label: string; from: Value; to: Value }[]; status: 'change' | 'same' | 'error'; error: string | null; note: string | null
}
export interface BulkUpdateCheck { fileName: string; counts: { rows: number; change: number; same: number; errors: number }; rows: BulkUpdateRow[] }
export interface BulkUpdateBody { fileName: string; rows: Record<string, string | number>[] }

/** Every row's old and new values; nothing is saved. */
export const checkBulkUpdate = (body: BulkUpdateBody) => api<BulkUpdateCheck>(`${PO_BULK_ENDPOINT}/check`, { method: 'POST', body: JSON.stringify(body) })
/** Saves the good rows. seen = the old values shown to the person: one changed since is not overwritten. */
export const saveBulkUpdate = (body: BulkUpdateBody & { seen: Record<string, Record<string, Value>> }) =>
  api<BulkUpdateCheck & { saved: number }>(PO_BULK_ENDPOINT, { method: 'POST', body: JSON.stringify(body) })
