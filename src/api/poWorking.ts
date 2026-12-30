import { api } from './client'
import { PO_WORKING_ENDPOINT as E, type OpwSkuPick } from '../constants/poWorking'

/* Open PO Working step 1 (2026-12-02): masters + settings (backend routes/po-working.routes.ts, API #161-171). */

/** A master row as the list sends it: id null = a channel with no rule yet (channel rules only). */
export type OpwRow = Record<string, unknown> & { id: number | null; isActive: boolean | null; updatedAt?: string | null }

export interface OpwOptions {
  poTypes: string[]
  /** Board 2026-12-15: channel rule Delivery (Drop-in / Pickup). Older servers: absent. */
  deliveryTypes?: string[]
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
  b2bMinShelfMonths: number; b2cReplenishDays: number; replenishDaysMwhToCwh: number; replenishDaysMarketplace: number; recallCostPerUnit: number; holdMinSavePct?: number; holdMinSaveValue?: number; deliveryTargetDays?: number; transferDays: number; ftlMinKg: number; dailyRunTime: string
  /** Step 6: option order on the same loss, comma-separated (hold,transfer,appointment_change,cancel_short). */
  tieOrderB2b: string; tieOrderB2c: string
  /** Step 7: reasons for an override, ';'-separated. */
  overrideReasons: string
}
export type OpwTextSetting = 'dailyRunTime' | 'tieOrderB2b' | 'tieOrderB2c' | 'overrideReasons'
export interface OpwSettingsAnswer {
  settings: OpwSettings
  labels: Record<keyof OpwSettings, string>
  ranges: Record<Exclude<keyof OpwSettings, OpwTextSetting>, { min: number; max: number; int?: boolean }>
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

/* Daily stock (step 2, 2026-12-07). */
export interface OpwStockLoad {
  id: number; dataDay: string | null; status: string; trigger: string; error: string | null
  files: Record<string, { day: string; key: string }>; counts: Record<string, unknown> | null; startedAt: string; finishedAt: string | null
}
export interface OpwStockStatus { current: OpwStockLoad | null; lastAttempt: OpwStockLoad | null; freshMonths: number; shortMonths: number; checkMinutes: number }
export interface OpwStockRow {
  warehouse: string; skuCode: string; productName: string | null
  fresh: number; aged: number; short: number; expired: number; noExpiry: number; usable: number; blocked: number
  leftOut: number; bad: number; qcRejected: number; allocationOff: number; syncOff: number
  inventory: number; openSale: number; putawayPending: number; inTransfer: number; openPurchase: number
}
export interface OpwStockList {
  load: OpwStockLoad | null; freshMonths: number; shortMonths: number
  warehouses: { code: string; usable: number; fresh: number; leftOut: number; skus: number }[]
  rows: OpwStockRow[]; total: number; page: number; size: number
}
export const getOpwStockStatus = (signal?: AbortSignal) => api<OpwStockStatus>(E.STOCK_STATUS, { signal })
export const listOpwStock = (params: Record<string, string>, signal?: AbortSignal) => api<OpwStockList>(`${E.STOCK}?${new URLSearchParams(params).toString()}`, { signal })
/* PO level (step 3, 2026-12-07). */
export interface OpwOpenPo {
  uid: number; poNumber: string; poDate: string | null; ageDays: number | null
  channel: string; group: string; poType: string | null; priority: number | null
  location: string | null; city: string | null; pincode: string | null; rateCity: string | null
  /** Where the rate city came from: location pincode / city, the bulk order's own address, or the D2C location's name. */
  rateCityFrom?: string | null
  warehouse: string | null; isMother: boolean; status: string; statusPlanning: string | null; statusWarehouse: string | null
  currentAppointment: string | null; firstAppointment: string | null; expiry: string | null
  deadline: string | null; deadlineSource: string; closingTatDays: number | null
  /** Board 2026-12-15: Drop-in / Pickup, the channel's days to assume, why the deadline is projected (null = not projected). */
  delivery?: string; assumeDays?: number | null; projectedNote?: string | null
  /** Board 2026-12-15: the PO's current escalation (null = not escalated). */
  escalation?: { note: string; by: string | null; at: string } | null
  laneMode: string | null; laneDays: number | null; criticalDispatch: string | null
  /** originalQty = as the PO came; orderedQty = latest (0 when the balance moved to another PO). */
  orderedQty: number; originalQty?: number; orderedValue: number; originalValue?: number; orderedGmv?: number; originalGmv?: number; lines: number; saleOrderCode: string | null
  /** PO Overview Pick List No (typed by the warehouse; "/ PP" = partial picklist). */
  pickListNo: string | null
  uniware: { lines: number; total: number; allocated: number; unallocated: number; inProcess: number; complete: number; cancelled: number } | null
  /** The latest engine run's answer (null = not run yet / PO not in that run). */
  engine: OpwEngineBrief | null
  /** Step 7: the current final action (null = not decided). */
  final: OpwFinal | null
  /** Step 9: stage + packages from Uniware (read only). */
  pack: OpwPack
  /** PM 2026-12-28: the PO's status = the lowest of its shipping packages (Uniware sync, read only). */
  poStatus: OpwPoStatusInfo
  /** Rollout step A (2026-12-16): working / dispatch dates, mode, class worked out live (backend opw-dates.ts). */
  dates: OpwDatePlan
  /** The mode the last engine run had, when it differs now ('was PTL: appointment moved'). */
  modeChange: { from: string; why: string } | null
}
export interface OpwDateEdit { date: string; by: string | null; at: string }
export interface OpwDatePlan {
  workingDate: string | null; dispatchDate: string | null; calcWorking: string | null; calcDispatch: string | null
  workingEdit: OpwDateEdit | null; dispatchEdit: OpwDateEdit | null
  pickup: boolean; mode: string | null; modeDays: number | null; needsApproval: boolean; noMode: boolean; noLane: boolean
  /** Why Critical: dispatch_today / air_only / appointment_at_risk / channel_out (empty = not critical). */
  critical: string[]
  poClass: 'critical' | 'priority' | 'normal'; classReason: string
}
export type OpwDateField = 'working' | 'dispatch'
export interface OpwOpenPos {
  today: string; maxAgeDays: number; stock: { loadId: number; dataDay: string | null } | null; truncated: boolean
  /** POs left out because Uniware already finished them (dispatched / complete / cancelled; 2026-12-09). */
  doneInUniware?: number
  /** PM 2026-12-28: POs of this read that are complete (in the Complete Orders tab, not in rows). */
  complete?: number
  warehouses: { code: string; isMother: boolean; count: number }[]; rows: OpwOpenPo[]; engineRunId: number | null
  /** Step 9: when the PO Uniware sync last ran (null = never). */
  uniwareSyncAt: string | null
}
export const listOpwOpenPos = (signal?: AbortSignal) => api<OpwOpenPos>(E.OPEN_POS, { signal })
/** Complete Orders tab (backend opw-complete-pos.ts): closedBy = uniware | team. */
export interface OpwCompletePo {
  uid: number; poNumber: string; poDate: string | null; channel: string; group: string; location: string | null; warehouse: string | null
  saleOrderCode: string | null; status: string; shipments: { code: string; status: string }[]; closedBy: string; teamStatus: string | null
  dispatchDate: string | null; deliveredDate: string | null; invoices: string | null; qty: number; value: number; gmv: number
}
export interface OpwCompletePos { today: string; days: number; dayOptions: number[]; truncated: boolean; rows: OpwCompletePo[] }
export const listOpwCompletePos = (days: number, signal?: AbortSignal) => api<OpwCompletePos>(E.COMPLETE_POS(days), { signal })
export const refreshOpwStock = () => send<{ loadId: number | null; dataDay: string; counts: Record<string, unknown> | null }>(E.STOCK_REFRESH, 'POST', {})

/* Engine (step 4, 2026-12-07): loss-minimising plan per open PO (backend opw-engine.ts, API #176-178). */
export interface OpwEngineBrief {
  tag: string; recommended: string | null; dispatchDay: string | null; mode: string | null; sendUnits: number; sendValue: number
  lossValue: number; remainingUnits: number; remainingValue: number; fillPct: number | null; missing: number
  /** Board 2026-12-15: critical / priority / normal (null = not worked, or a run before the class existed). */
  poClass?: string | null; classReason?: string | null
  /** Rollout step C (2026-12-16): the ten outcome numbers (null = not worked, or a run before step C). */
  outcome?: OpwOutcome | null
}
/** Backend opw-outcome.ts: fill rates are % on GMV at MRP against the full PO (null = no MRP known). */
export interface OpwOutcome {
  poQty: number; poValue: number; gmvValue: number; availableQty: number; lossPo: number; lossGmv: number
  fillNow: number | null; fillIfHold: number | null
  holdQty: number; holdDays: number | null; holdSources: { kind: string; label: string; qty: number; day: string | null }[]
  cancelQty: number; cancelLoss: number; missingMrp: number
  /** GMV of the full PO and of what is sent + available (channel fill = sum filled / sum full). */
  fullGmv: number; filledGmv: number
  /** 2026-12-22: a PO the engine does not plan: PO qty / value / GMV only, the rest is '-'. */
  notWorked?: boolean
  /** POSTFG-64: why it cannot go out in full (null = it can; absent = an older engine run). */
  blocker?: string | null
}
export interface OpwEngineSummary {
  pos: number; byTag: Record<string, { pos: number; lossValue: number; remainingValue: number }>; recommended: Record<string, number>
  /** PO data gaps (PO type / Lane / Deadline): count of POs. */
  missing: Record<string, number>
  /** Rules not set (user 2026-12-08): the sheet's way used; count of POs. Older runs: absent. */
  defaulted?: Record<string, number>; sendUnits: number; sendValue: number; lossValue: number; remainingValue: number
  capacity: Record<string, { day: string; units: number; capacity: number | null }[]>; overduePurchases: { units: number; lines: number }
}
export interface OpwEngineRun {
  id: number; loadId: number | null; dataDay: string | null; runDay: string | null; status: string; trigger: string; error: string | null
  summary: OpwEngineSummary | null; startedAt: string; finishedAt: string | null
}
export interface OpwEngineStatus {
  current: OpwEngineRun | null; lastAttempt: OpwEngineRun | null; recent: OpwEngineRun[]
  stock: { id: number; dataDay: string | null } | null; stale: boolean; keepDays: number
}
/** days / from / basis / whyNot: step 6 runs (older runs leave them out). */
export interface OpwEngineOption {
  option: string; feasible: boolean; dispatchDay: string | null; mode: string | null; units: number; value: number; loss: number | null; note: string
  days?: number | null; from?: string[]; basis?: string; whyNot?: string | null
}
export interface OpwEngineLine {
  sku: string; ordered: number; done: number; cancelled: number; remaining: number; unitPrice: number; now: number
  /** Rollout step C: MRP per unit (null / missing = unknown or a run before step C). */
  mrp?: number | null
  coming: { day: string; qty: number; what: string; ref: string | null }[]; transfers: { from: string; qty: number }[]; short: number
}
export interface OpwEnginePo {
  runId: number; runDay: string | null; dataDay: string | null; uid: number; poNumber: string; warehouse: string | null; tag: string
  recommended: string | null; dispatchDay: string | null; mode: string | null; remainingUnits: number; remainingValue: number
  sendUnits: number; sendValue: number; lossValue: number; lastDispatch?: string | null; packDay?: string | null; fillPct?: number | null
  missing?: string[]; reasons?: string[]; capacityShort?: boolean; rescued?: boolean; decision?: string
  lines?: OpwEngineLine[]; timeline?: { day: string; units: number; value: number; loss: number; note: string }[]; options?: OpwEngineOption[]
}
export const getOpwEngineStatus = (signal?: AbortSignal) => api<OpwEngineStatus>(E.ENGINE_STATUS, { signal })
export const runOpwEngine = () => send<{ runId: number; summary: OpwEngineSummary }>(E.ENGINE_RUN, 'POST', {})
export const getOpwEnginePo = (uid: number, signal?: AbortSignal) => api<OpwEnginePo>(E.ENGINE_PO(uid), { signal })

/* Partial POs board (2026-12-29, API #248): the newest run's short lines, stock on its way no PO uses yet, spare stock. */
export interface OpwPartialLine {
  uid: number; warehouse: string; sku: string; remaining: number; now: number; unitPrice: number; coming: number; transfers: { from: string; qty: number }[]
}
export interface OpwPartialLines {
  run: { id: number; dataDay: string } | null; lines: OpwPartialLine[]; names: Record<string, string>
  inward: { warehouse: string; sku: string; day: string; qty: number; left: number }[]; spare: { warehouse: string; sku: string; qty: number }[]
}
export const listOpwPartialLines = (signal?: AbortSignal) => api<OpwPartialLines>(E.PARTIAL_LINES, { signal })

/* SKU short (step 5, 2026-12-07, API #179-180): per mother warehouse x SKU from the engine's newest run. */
export interface OpwSkuShortRow {
  warehouse: string; sku: string; productName: string | null; pos: number; firstDispatch: string | null
  required: number; onShelf: number; grossShort: number; fromShelf: number
  coming: number; comingNext: { day: string; ref: string | null } | null; virtual: number; transfer: number; transferFrom: string[]
  netShort: number; shortValue: number; coverage: number
  /** Rollout step D: net short x MRP (0 on a run before step C). */
  shortGmv?: number
  latePurchase: { units: number; codes: string[] } | null
  virtualEntry: { id: number; qty: number; receivedBy: string; note: string | null; isActive: boolean; passed: boolean } | null
  remark: { id: number; remark: string | null } | null
  action: string
  /** 17 Dec DRR first version: net units / day of the last 7 days (all channels), days the shelf lasts (missing on an older backend). */
  drr?: number | null; coverDays?: number | null; drrChannels?: { channel: string; drr: number }[]
}
export interface OpwSkuShort {
  window: string; today: string; weekEnd: string; nextEnd: string
  run: { id: number; runDay: string | null; dataDay: string | null } | null
  drr?: { from: string; to: string; days: number; ok: boolean }
  counts: { all: number; week: number; next: number }
  warehouses: { code: string; count: number }[]
  rows: OpwSkuShortRow[]
  /** Rollout step D: shelf stock of the SKUs shown at every mother warehouse with open POs (also where not short). */
  shelf?: { warehouse: string; sku: string; qty: number }[]
}
export interface OpwSkuShortPo {
  uid: number; poNumber: string; channel: string | null; tag: string; lastDispatch: string | null; remaining: number; unitPrice: number
  fromShelf: number; coming: number; virtual: number; transfer: number; short: number; shortValue: number
  /** Rollout item 7: short x MRP (missing on an older backend). */
  shortGmv?: number
}
/** Rollout item 8: GET /po-working/transfers (one row per route x SKU, from the newest engine run). */
export interface OpwTransferPo { uid: number; poNumber: string; channel: string | null; lastDispatch: string | null; qty: number }
export interface OpwTransferRow {
  from: string; to: string; sku: string; productName: string | null; qty: number; poCount: number; pos: OpwTransferPo[]; channels: string[]
  valueSaved: number; gmvSaved: number; transferDays: number; arrivesBy: string; firstDispatch: string | null; onTime: boolean
  shelfAtSource: number; leftAtSource: number; status: string
  /** 2026-12-28: what covers it already (D2C transfer code or #request), and whether both warehouses are in one city. */
  coveredBy: string | null; sameCity: boolean
}
export interface OpwTransfers { today: string; run: { id: number; runDay: string | null; dataDay: string } | null; rows: OpwTransferRow[]; lanes: number
  /** mayAsk = the warehouse team (View is enough); direct = no approval needed (Planning / an approver). */
  mayAsk: boolean; direct: boolean }
/** Rollout item 7: manufacturer requests (own table; the engine counts a 'requested' one as stock coming). */
export interface OpwMfgRequest {
  id: number; warehouse: string; sku: string; productName?: string | null; qty: number; neededBy: string; manufacturer: string | null; poUids: number[]; note: string | null
  /** 2026-12-17 planning team: emailed when, their answer (planned / cannot), date, qty, note, who, when. */
  mailedAt?: string | null; planningStatus?: 'planned' | 'cannot' | null; plannedDate?: string | null; plannedQty?: number | null
  planningNote?: string | null; repliedByEmail?: string | null; repliedAt?: string | null
  /** requested | cancelled */
  status: string; userId: number | null; byEmail: string | null; createdAt: string; cancelledAt: string | null
}
export const getOpwMfgRequests = (p: { warehouse?: string; sku?: string; status?: string }, signal?: AbortSignal) =>
  api<{ requests: OpwMfgRequest[]; putawayDays: number }>(`${E.MFG_REQUESTS}?${new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => !!e[1])).toString()}`, { signal })
export const createOpwMfgRequest = (body: { warehouse: string; sku: string; qty: number; neededBy: string; poUids: number[]; note?: string }) =>
  send<{ request: OpwMfgRequest }>(E.MFG_REQUESTS, 'POST', body)
export const cancelOpwMfgRequest = (id: number) => send<{ request: OpwMfgRequest }>(E.MFG_REQUEST_CANCEL(id), 'POST', {})

/** 2026-12-17: the planning team answers a request (planned date + qty, or cannot). */
export type OpwPlanningReply = { status: 'planned'; plannedDate: string; plannedQty: number; note?: string } | { status: 'cannot'; note?: string }
export const replyOpwMfgRequest = (id: number, body: OpwPlanningReply) => send<{ id: number }>(E.MFG_REQUEST_REPLY(id), 'POST', body)

/** Planning email settings (Users & Roles > Settings > Open PO Working; admin / developer). */
export interface OpwPlanningSettings {
  emails: boolean; to: string[]; cc: string[]; subject: string; body: string; mode: 'each' | 'summary'; times: string[]; planningRoles: string[]; replyRoles: string[]
}
export type OpwPlanningAnswer = { settings: OpwPlanningSettings; defaults: OpwPlanningSettings; placeholders: string[]; waiting: number }
export const getOpwPlanningSettings = (signal?: AbortSignal) => api<OpwPlanningAnswer>(E.PLANNING_SETTINGS, { signal })
export const saveOpwPlanningSettings = (body: Partial<OpwPlanningSettings>) => send<OpwPlanningAnswer>(E.PLANNING_SETTINGS, 'PUT', body)
/** The requests not emailed yet, in one email now (editors of the page). */
export const sendOpwPlanningNow = () => send<{ sent: number; units: number }>(E.PLANNING_SEND, 'POST', {})

export interface OpwTransferDraftResult { from: string; to: string; id: number; status: string; units: number; transferCode: string | null; reference: string | null; error: string | null }
export const createOpwTransferDrafts = (runId: number, items: { from: string; to: string; sku: string }[]) =>
  send<{ results: OpwTransferDraftResult[]; skipped: { sku: string }[] }>(E.TRANSFER_DRAFTS, 'POST', { runId, items })
export const getOpwTransfers = (signal?: AbortSignal) => api<OpwTransfers>(E.TRANSFERS, { signal })

export const getOpwSkuShort = (window: string, signal?: AbortSignal) => api<OpwSkuShort>(`${E.SKU_SHORT}?${new URLSearchParams({ window }).toString()}`, { signal })
export const getOpwSkuShortPos = (p: { warehouse: string; sku: string; window: string }, signal?: AbortSignal) =>
  api<{ window: string; warehouse: string; sku: string; pos: OpwSkuShortPo[]; truncated?: boolean }>(`${E.SKU_SHORT_POS}?${new URLSearchParams(p).toString()}`, { signal })

/* Final actions (step 7, 2026-12-07): a decision record only (backend opw-final-actions.ts, API #181-184). */
export interface OpwFinalBrief {
  id: number; action: string; actionText: string; recommended: string | null; recommendedText: string | null; runId: number | null
  isOverride: boolean; reason: string | null; remark: string | null; holdUntil: string | null; recallFrom: string | null; appointmentDate: string | null
  lossValue: number | null; source: string; by: string | null; at: string
}
/** On the PO list: + stale (a newer run recommends something else) and holdPassed (the hold date has passed). */
export interface OpwFinal extends OpwFinalBrief { stale: boolean; holdPassed: boolean }
export interface OpwFinalBody { uid: number; runId: number; action: string; days?: number; from?: string; date?: string; reason?: string; remark?: string }
export type OpwLogItem =
  | ({ kind: 'final'; isCurrent: boolean; recommendedLoss: number | null } & OpwFinalBrief)
  | { kind: 'recommendation'; runId: number; at: string; trigger: string; tag: string; recommended: string | null; text: string | null; loss: number }
export interface OpwFinalLog { uid: number; current: (OpwFinalBrief & { isCurrent: boolean }) | null; items: OpwLogItem[] }
export interface OpwAccuracy {
  days: number; total: number; accepted: number; overridden: number; acceptedPct: number | null
  byReason: { reason: string; count: number }[]
  byAction: { recommended: string; label: string; total: number; accepted: number; acceptedPct: number | null }[]
}
/** Board 2026-12-15: escalate a PO (= Priority on the next run) or take it back; a note both ways. */
/** Rollout step A: set a PO's working / dispatch date (date null = back to the calculated one). Editors. */
export const setOpwDate = (body: { uid: number; field: OpwDateField; date: string | null }) =>
  send<{ uid: number; poNumber: string; field: OpwDateField; date: string | null; changed: boolean; plan: OpwDatePlan }>(E.DATES, 'POST', body)
export const escalateOpwPo = (body: { uid: number; escalated: boolean; note: string }) =>
  send<{ uid: number; poNumber: string; escalated: boolean; changed: boolean }>(E.ESCALATIONS, 'POST', body)
export const takeOpwFinalAction = (body: OpwFinalBody) => send<{ final: OpwFinalBrief | null }>(E.FINAL_ACTIONS, 'POST', body)
/** One action for a whole group of partial POs (POSTFG-64); preview = what it would do, nothing written. */
export interface OpwGroupAnswer {
  action: string; preview: boolean; pos: number; units: number; rows: number; already: number; cancelUnits: number; loss: number; emails: boolean
  skipped: { uid: number; poNumber: string | null; why: string }[]
  transfers: { from: string; to: string; sameCity: boolean; sku: string; productName: string | null; qty: number; pos: number; saves: number }[]
  /** transfer: drafts at once, else a request on Approvals. */
  direct: boolean
  /** hold: the latest day a PO is held to. */
  holdTo: string | null
  lanes: { from: string; to: string; sameCity: boolean; units: number }[]
  results: OpwTransferDraftResult[]
}
export const opwGroupAction = (body: { action: string; runId: number; uids: number[]; date?: string; remark?: string; preview?: boolean }) =>
  send<OpwGroupAnswer>(E.GROUP_ACTIONS, 'POST', body)
/* Decide per SKU (2026-12-30, API #249-251): one dispatch per PO, no split. */
export interface OpwSkuChoice { choice: OpwSkuPick; send: number; cancel: number; loss: number; until: string | null; from: string | null }
export interface OpwSkuPlan {
  sku: string; name: string; required: number; now: number; unitPrice: number; options: OpwSkuChoice[]; recommended: OpwSkuPick; saved: OpwSkuPick | null
  /** Days the channel's own stock lasts; null = not known. */
  cover: { days: number; drr: number; onHand: number; onWay: number } | null
}
export interface OpwSkuDecision { runId: number; uid: number; recommended: string | null; coverDays: number; skus: OpwSkuPlan[] }
export interface OpwSkuActionAnswer { sku: string; choice: OpwSkuPick; preview: boolean; pos: number; send: number; cancel: number; loss: number; until: string | null; skipped: { uid: number; poNumber: string | null; why: string }[] }
export const getOpwSkuDecision = (uid: number, signal?: AbortSignal) => api<OpwSkuDecision>(E.SKU_DECISION_PO(uid), { signal })
export const decideOpwSkus = (body: { uid: number; runId: number; skus: { sku: string; choice: OpwSkuPick }[]; reason?: string; remark?: string }) => send<{ final: OpwFinalBrief | null }>(E.SKU_DECISIONS, 'POST', body)
export const decideOpwOneSku = (body: { runId: number; sku: string; choice: OpwSkuPick; uids: number[]; remark?: string; preview?: boolean }) => send<OpwSkuActionAnswer>(E.SKU_DECISION_SKU, 'POST', body)
export const acceptOpwRecommended = (runId: number, uids: number[]) =>
  send<{ saved: number; skipped: { uid: number; poNumber: string | null; why: string }[] }>(E.FINAL_ACCEPT, 'POST', { runId, uids })
export const getOpwFinalLog = (uid: number, signal?: AbortSignal) => api<OpwFinalLog>(E.FINAL_PO(uid), { signal })
export const getOpwAccuracy = (days: number, signal?: AbortSignal) => api<OpwAccuracy>(`${E.FINAL_ACCURACY}?${new URLSearchParams({ days: String(days) }).toString()}`, { signal })

/* Table capacity (step 8, 2026-12-07): read only (backend opw-capacity.ts, API #187-188). */
export interface OpwCapWarehouse { code: string; tables: number | null; unitsPerTable: number | null; capacity: number | null }
export interface OpwCapacity {
  today: string; days: string[]; columns: string[]; warehouse: string; warehouses: OpwCapWarehouse[]
  capacity: { units: number | null; tables: number | null; unitsPerTable: number | null; notSet: string[] }
  warnPct: number; fullPct: number
  run: { id: number; runDay: string | null; dataDay: string | null } | null
  groups: { name: string; cells: Record<string, number>; total: number }[]
  status: { planned: Record<string, number>; partial: Record<string, number>; unsolved: Record<string, number> }
  openPos: Record<string, number>; totals: Record<string, number>
  perDay: { day: string; units: number; capacity: number | null; utilisationPct: number | null; capacityShortPos: number }[]
}
export interface OpwCapPo {
  uid: number; poNumber: string; channel: string | null; group: string; warehouse: string; tag: string; recommended: string | null
  packDay: string | null; lastDispatch: string | null; units: number; status: string | null; short: number; capacityShort: boolean
}
export const getOpwCapacity = (warehouse: string, signal?: AbortSignal) => api<OpwCapacity>(`${E.CAPACITY}?${new URLSearchParams({ warehouse }).toString()}`, { signal })
export const getOpwCapacityPos = (p: { warehouse: string; col: string; group?: string }, signal?: AbortSignal) =>
  api<{ warehouse: string; col: string; group: string | null; pos: OpwCapPo[]; truncated: boolean }>(
    `${E.CAPACITY_POS}?${new URLSearchParams({ warehouse: p.warehouse, col: p.col, ...(p.group ? { group: p.group } : {}) }).toString()}`, { signal })

/* Packages from Uniware (step 9, 2026-12-07): read only (backend opw-packages.ts, API #189). */
export interface OpwPack { stage: string; packages: number; rtsPackages: number; allSent: boolean; allRts: boolean; ready: boolean; changedAt: string | null }
export interface OpwPoStatusInfo { status: string; shipments: { code: string; status: string }[]; leftUnits: number }
export interface OpwUniPackage { code: string; status: string; step: string | null }
export interface OpwUniState {
  soCode: string; soStatus: string | null; warehouseStep: string | null; fullyDispatched: boolean
  qtyOrdered: number; qtyCancelled: number; qtyDispatched: number; packages: OpwUniPackage[]; packagesCut: boolean
  couriers: string | null; awbs: string | null; invoices: string | null; invoiceDate: string | null
  rtsSeenAt: string | null; dispatchDate: string | null; deliveredDate: string | null; trackingLink: string | null; changedAt: string | null
}
export const getOpwPackages = (uid: number, signal?: AbortSignal) => api<{ uid: number; syncAt: string | null; state: OpwUniState | null }>(E.PACKAGES_PO(uid), { signal })

// ---- item 9: picklists in Uniware (2026-12-17) ----
export type OpwPicklistDestination = 'INVOICING' | 'STAGING' | 'STAGING_TO_INVOICING'
/** destination = the general default; warehouses = a default per warehouse (2026-12-24). */
export interface OpwPicklistSettings { destination: OpwPicklistDestination; maxPos: number; warehouses: Record<string, OpwPicklistDestination> }
export interface OpwPicklistRow {
  uid: number; poNumber: string; channel: string; warehouse: string; saleOrderCode: string | null
  state: 'ready' | 'needs_package' | 'picked' | 'not_allocated' | 'not_in_uniware' | 'no_code' | 'other_warehouse' | 'error'
  reason: string | null; packages: string[]; items: string[]; units: number; made?: string; error?: string
  /** No stock allocated yet: what 'allocate first' would ask Uniware for. */
  toAllocate?: { items: string[]; units: number }
}
export interface OpwPicklistPreview {
  enabled: boolean; warehouse: string | null
  /** The warehouse's default, else the general one ('warehouse' | 'default'); the person may pick another for this press. */
  destination: OpwPicklistDestination; destinationSource: 'warehouse' | 'default'; destinations: OpwPicklistDestination[]
  rows: OpwPicklistRow[]; canGo: number; units: number
  allocateEnabled: boolean; canAllocate: number; allocateUnits: number
}
export interface OpwPicklistRun {
  id: number; warehouse?: string; facilityCode?: string; destination: string; status: 'running' | 'created' | 'failed'
  poUids: number[]; lines: OpwPicklistRow[] | null; packageCodes: string[] | null; picklistCode: string | null; error: string | null
  createdAt: string; finishedAt: string | null; byEmail?: string | null
}
export const getOpwPicklists = (signal?: AbortSignal) =>
  api<{ enabled: boolean; settings: OpwPicklistSettings; destinations: OpwPicklistDestination[]; warehouses: string[]; runs: OpwPicklistRun[] }>(E.PICKLISTS, { signal })
export const previewOpwPicklist = (poUids: number[]) => send<OpwPicklistPreview>(E.PICKLIST_PREVIEW, 'POST', { poUids })
export const createOpwPicklist = (poUids: number[], destination?: OpwPicklistDestination, allocate = false) =>
  send<{ run: OpwPicklistRun }>(E.PICKLISTS, 'POST', { poUids, ...(destination ? { destination } : {}), ...(allocate ? { allocate } : {}) })
/** warehouses: only the ones named change; null = back to the general default. */
export const saveOpwPicklistSettings = (body: { destination?: OpwPicklistDestination; maxPos?: number; warehouses?: Record<string, OpwPicklistDestination | null> }) =>
  send<OpwPicklistSettings>(E.PICKLIST_SETTINGS, 'PUT', body)
