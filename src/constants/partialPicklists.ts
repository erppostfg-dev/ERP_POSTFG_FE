/* Partial picklists upload (2026-12-31; POST_FG constants/partial-picklists.ts): PO Overview > Warehouse tab. */
export const PARTIAL_PICKLISTS_ENDPOINT = '/partial-picklists'
/** The column it fills: only people who may edit it see the button. */
export const PARTIAL_PICKLISTS_FIELD = 'pickListNo'

export const PARTIAL_PICKLISTS_COLUMNS: { key: string; label: string; also: string[]; help: string; example: string }[] = [
  { key: 'poNumber', label: 'PO Number', also: ['PO No'], help: 'As in PO Overview.', example: 'NKN22345' },
  { key: 'pickListNo', label: 'Pick List No', also: ['Pick List No (Pep IMS)', 'Picklist Number', 'Pick List Number'], help: 'With or without / PP: POST FG adds it.', example: 'PKV2339' },
  { key: 'uid', label: 'UID', also: ['UID (optional)'], help: 'Optional. Only needed when the same PO Number is saved more than once.', example: '' },
]
export const PARTIAL_PICKLISTS_OPTIONAL = ['UID']

const s = (n: number) => (n === 1 ? '' : 's')
export const PARTIAL_PICKLISTS_TEXT = {
  OPEN: 'Upload partial picklists',
  TITLE: 'Upload partial picklists',
  SUB: 'Only POs with a partial picklist. POST FG saves the number with "/ PP" at the end. Nothing is saved until you click Save.',
  TEMPLATE: 'Download template',
  TEMPLATE_FILE: 'partial_picklists_template',
  SHEET_FILL: 'Partial picklists',
  SHEET_HOW: 'How to fill',
  PICK: 'Choose the filled file',
  PICK_AGAIN: 'Choose another file',
  CHECKING: 'Checking…',
  NOT_EXCEL: (n: string) => `${n}: only Excel (.xlsx, .xls) or CSV`,
  MISSING_COLUMNS: (c: string[]) => `Columns missing in the file: ${c.join(', ')}. Use the template's column names.`,
  NO_ROWS: 'The file has no rows.',
  SUMMARY: (change: number, same: number) => `${change} to save${same ? `, ${same} already the same` : ''}`,
  ERRORS: (n: number) => `${n} row${s(n)} with problems: not saved`,
  UNMARKED: (n: number) => `${n} row${s(n)} had no "/ PP" in the file and will be marked partial. Make sure the file has only partial picklists.`,
  HEAD: ['Row', 'PO Number', 'Channel', 'Warehouse', 'Now', 'New', 'Result'],
  WILL_SAVE: 'Will be saved',
  SAME: 'Already the same',
  EMPTY: '—',
  SAVE: (n: number) => `Save ${n} PO${s(n)}`,
  SAVING: 'Saving…',
  CLOSE: 'Close',
  SAVED: (n: number) => `${n} PO${s(n)} marked as partial picklist.`,
  SAVED_SOME: (n: number, bad: number) => `${n} PO${s(n)} saved. ${bad} row${s(bad)} not saved: see why below, fix and upload only those again.`,
} as const
