/* PO Overview > a team's tab > Bulk update (2026-12-31; POST_FG constants/po-bulk-update.ts). */
export const PO_BULK_ENDPOINT = '/po-bulk-update'
/** The sale order code: one made by POST FG is not replaced by file. */
export const PO_BULK_CODE_FIELD = 'orderNo1'
/** Changing this date needs a remark from the list, in its own column of the file. */
export const PO_BULK_APPOINTMENT_FIELD = 'currentAppointmentDate'
export const PO_BULK_REMARK_COLUMN = { key: 'appointmentRemark', label: 'Appointment Change Remark' }
export const PO_BULK_DATE_TEXT: readonly string[] = ['labelsLink']

const s = (n: number) => (n === 1 ? '' : 's')
export const PO_BULK_TEXT = {
  OPEN: 'Bulk update',
  TITLE: (team: string) => `Bulk update · ${team}`,
  SUB: 'Change many POs at once. Fill only what you want to change: an empty cell changes nothing. Nothing is saved until you click Save.',
  TEMPLATE: 'Download template',
  TEMPLATE_FILE: (team: string) => `po_bulk_update_${team.toLowerCase()}`,
  SHEET_FILL: 'Bulk update', SHEET_HOW: 'How to fill', SHEET_VALUES: 'Allowed values',
  HOW_HEAD: ['Column', 'How to fill'],
  HOW_PO: 'Required. As in PO Overview.',
  HOW_UID: 'Optional. Only needed when the same PO Number is saved more than once.',
  HOW_DATE: 'Date, for example 2026-12-31. Empty = no change.',
  HOW_LIST: 'Pick from the sheet "Allowed values". Empty = no change.',
  HOW_NUMBER: 'Number. Empty = no change.',
  HOW_TEXT: 'Text. Empty = no change.',
  HOW_CODE: 'Sale order code. Only for POs without a code made by POST FG (erp_…). Empty = no change.',
  HOW_REMARK: 'Required when Current Appointment Date is changed. Pick from the sheet "Allowed values".',
  PICK: 'Choose the filled file', PICK_AGAIN: 'Choose another file', CHECKING: 'Checking…',
  NOT_EXCEL: (n: string) => `${n}: only Excel (.xlsx, .xls) or CSV`,
  NO_PO: 'The file has no PO Number column.',
  NO_COLUMNS: "None of the file's columns can be changed here. Use the template's column names.",
  NO_ROWS: 'The file has no rows.',
  READ: (c: string[]) => `Columns read: ${c.join(', ')}. Other columns in the file are ignored.`,
  SUMMARY: (change: number, same: number) => `${change} PO${s(change)} to change${same ? `, ${same} already the same` : ''}`,
  ERRORS: (n: number) => `${n} row${s(n)} with problems: not saved`,
  HEAD: ['Row', 'PO Number', 'Channel', 'Warehouse', 'Changes (now → new)', 'Result'],
  WILL_SAVE: 'Will be saved', SAME: 'No change', EMPTY: '—', BLANK: 'empty',
  SAVE: (n: number) => `Save ${n} PO${s(n)}`, SAVING: 'Saving…', CLOSE: 'Close',
  SAVED: (n: number) => `${n} PO${s(n)} updated.`,
  SAVED_SOME: (n: number, bad: number) => `${n} PO${s(n)} updated. ${bad} row${s(bad)} not saved: see why below, fix and upload only those again.`,
} as const
