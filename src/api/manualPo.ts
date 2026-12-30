import { api } from './client'
import { MANUAL_PO_ENDPOINT } from '../constants/manualPo'

/* PO upload in the PEPIMS format (2026-12-30): POST_FG routes/manual-po.routes.ts. */
export interface ManualPoColumn { key: string; label: string; also: string[]; help: string; example: string }
export interface ManualPoFormat { enabled: boolean; columns: ManualPoColumn[]; maxRows: number; facilities: string[] }
export interface ManualPoLine { row: number; srNo: string; productName: string; skuCode: string; labelCode: string; qty: number; gmv: number; poValue: number }
export interface ManualPoPlan {
  key: string; platform: string; location: string; poNumber: string; poDate: string
  lines: ManualPoLine[]; totals: { qty: number; gmv: number; poValue: number }
  errors: string[]; warnings: string[]; group: string | null; facility: string
}
export interface ManualPoCheck { fileName: string; counts: { pos: number; lines: number; withErrors: number }; ready: boolean; pos: ManualPoPlan[] }
export interface ManualPoBody { fileName: string; rows: Record<string, string | number>[]; facilities: Record<string, string> }

export const manualPoFormatKey = ['manual-pos', 'format'] as const
export const manualPoFormat = (signal?: AbortSignal) => api<ManualPoFormat>(`${MANUAL_PO_ENDPOINT}/format`, { signal })
/** Every PO of the file with its problems; nothing is saved. */
export const checkManualPos = (body: ManualPoBody) => api<ManualPoCheck>(`${MANUAL_PO_ENDPOINT}/check`, { method: 'POST', body: JSON.stringify(body) })
/** All POs of the file, or none. */
export const saveManualPos = (body: ManualPoBody) => api<{ pos: { uid: string; poNumber: string; platform: string }[] }>(MANUAL_PO_ENDPOINT, { method: 'POST', body: JSON.stringify(body) })
/** Admin / developer: the ON / OFF switch. */
export const saveManualPoSettings = (enabled: boolean) => api<{ enabled: boolean }>(`${MANUAL_PO_ENDPOINT}/settings`, { method: 'PUT', body: JSON.stringify({ enabled }) })
