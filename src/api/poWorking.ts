import { api } from './client'
import { PO_WORKING_ENDPOINT as E } from '../constants/poWorking'

/* Open PO Working step 1 (2026-12-02): masters + settings (backend routes/po-working.routes.ts, API #161-171). */

/** A master row as the list sends it: id null = a channel with no rule yet (channel rules only). */
export type OpwRow = Record<string, unknown> & { id: number | null; isActive: boolean | null; updatedAt?: string | null }

export interface OpwOptions {
  poTypes: string[]
  /** Switched-on rate cities (logistics' TAT cities). */
  rateCities: string[]
  channels: { id: number; name: string }[]
  facilities: { id: number; code: string }[]
  channelGroups: string[]
  /** Active channel locations: rate city found by pincode / by city / not found. */
  coverage: { byPincode: number; byCity: number; none: number }
  citiesWithoutRateCity: { city: string; locations: number }[]
  /** Locations with no rate city and no city. */
  locationsWithoutCity: number
}

export interface OpwHistoryItem {
  id: string; at: string; by: string | null; action: string; source: string; field: string | null
  oldValue: string | null; newValue: string | null; remark: string | null; batchId: string; rowKey: string
}

export type OpwValue = string | number | null
export interface OpwBulkRow { row: number; key: string; status: 'new' | 'update' | 'unchanged' | 'error'; changes: string[]; problems: { field: string; message: string }[] }
export interface OpwBulkResult { rows: OpwBulkRow[]; counts: Record<OpwBulkRow['status'], number> }

export interface OpwSettings {
  b2bMinShelfMonths: number; b2cReplenishDays: number; recallCostPerUnit: number; transferDays: number; ftlMinKg: number; dailyRunTime: string
}
export interface OpwSettingsAnswer {
  settings: OpwSettings
  labels: Record<keyof OpwSettings, string>
  ranges: Record<Exclude<keyof OpwSettings, 'dailyRunTime'>, { min: number; max: number; int?: boolean }>
}

const send = <T>(path: string, method: string, body: unknown) => api<T>(path, { method, body: JSON.stringify(body) })

export const getOpwOptions = (signal?: AbortSignal) => api<OpwOptions>(E.OPTIONS, { signal })
export const listOpwMaster = (type: string, signal?: AbortSignal) => api<OpwRow[]>(E.LIST(type), { signal })
export const addOpwRow = (type: string, body: Record<string, OpwValue>) => send<{ id: number }>(E.LIST(type), 'POST', body)
export const editOpwRow = (type: string, id: number, body: { changes: Record<string, OpwValue>; original: Record<string, OpwValue>; remark?: string }) =>
  send<{ changed: string[] }>(E.ROW(type, id), 'PATCH', body)
export const setOpwRowActive = (type: string, id: number, active: boolean, remark?: string) => send<{ changed: boolean }>(E.ACTIVE(type, id), 'POST', { active, remark })
export const getOpwRowHistory = (type: string, id: number, signal?: AbortSignal) => api<OpwHistoryItem[]>(E.HISTORY(type, id), { signal })
export const checkOpwBulk = (type: string, rows: Record<string, string>[], remark?: string) => send<OpwBulkResult>(E.BULK(type, 'check'), 'POST', { rows, remark })
export const applyOpwBulk = (type: string, rows: Record<string, string>[], remark?: string) => send<OpwBulkResult>(E.BULK(type, 'apply'), 'POST', { rows, remark })
export const getOpwSettings = (signal?: AbortSignal) => api<OpwSettingsAnswer>(E.SETTINGS, { signal })
export const saveOpwSettings = (changes: Partial<OpwSettings>, remark?: string) => send<{ settings: OpwSettings; changed: string[] }>(E.SETTINGS, 'PUT', { changes, remark })
export const getOpwSettingsHistory = (signal?: AbortSignal) => api<OpwHistoryItem[]>(E.SETTINGS_HISTORY, { signal })
