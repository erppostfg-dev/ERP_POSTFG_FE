/*
 * Line items download (2026-10-26): the rows of POST /po-review/line-items saved as CSV or Excel, same columns in both.
 * CSV: UTF-8 with a BOM (Excel then shows ₹ / Hindi names right), CRLF. Excel: codes kept as text, numbers as numbers.
 */
import type { LineItemRow, ReviewIssueText, ReviewLineItemRow } from '../api/poReview'
import { downloadExcel } from './excelExport'
import { ISSUE_LABELS, LINE_ITEMS } from '../constants/poReview'
import { VERIFY_UPLOAD } from '../constants/poVerify'
import { istDateTime } from './time'

/*
 * Finance verification file (2026-12-22, PM): her columns in her order; Finance types Verified / Rejected in Is Verified
 * (Rejected needs Remarks) and uploads it back with "Upload verified". Tax split: IGST = full GST % when the warehouse and
 * the delivery are in different states, CGST + SGST half each in the same state. PU = our billed price per unit.
 * A cell the server could not fill (state missing, GST unknown) is named in Remarks so it is never silently empty.
 */
const COLS: [string, (r: LineItemRow) => string | number | null | undefined][] = [
  ['PO Number', (r) => r.poNumber], ['PO Date', (r) => r.poDate], ['Channel', (r) => r.channel], ['Location', (r) => r.location],
  ['Uniware Customer Code', (r) => r.uniwareCustomerCode], ['Facility', (r) => r.facility],
  ['Dispatch From State', (r) => r.fromState], ['Dispatch To State', (r) => r.toState],
  ['Sale Order', (r) => r.saleOrderCode], ['Processed At', (r) => (r.processedAt ? istDateTime(r.processedAt) : '')],
  ['Sr No', (r) => r.srNo], ['Line No', (r) => r.lineNo], ['PEP SKU Code', (r) => r.pepSkuCode], ['Channel SKU Code', (r) => r.channelSkuCode],
  ['EAN', (r) => r.ean], ['SKU Name', (r) => r.skuName], ['Description (PO)', (r) => r.description], ['Brand', (r) => r.brand], ['HSN', (r) => r.hsn],
  ['Qty', (r) => r.qty], ['Free Qty', (r) => r.freeQty], ['Channel MRP', (r) => r.channelMrp], ['Our MRP', (r) => r.ourMrp],
  ['Margin', (r) => r.margin], ['GST %', (r) => r.taxPercent ?? r.gstPercent],
  ['CGST', (r) => r.cgst], ['SGST', (r) => r.sgst], ['IGST', (r) => r.igst],
  ['PU w/o Tax', (r) => r.puWithoutTax], ['PU w/ Tax', (r) => r.puWithTax ?? r.ourRate],
  ['PO Value w/o Tax', (r) => r.poValueWithoutTax], ['PO Value w Tax', (r) => r.poValueWithTax ?? r.poValue], ['GMV', (r) => r.gmv],
  ['Is Verified', (r) => (r.isVerified ? 'Verified' : '')],
  // 2026-12-17: the SKU is Discontinued on the shared SKU list (a label only)
  ['Discontinued', (r) => (r.discontinued ? 'Yes' : 'No')],
  ['Remarks', (r) => (r.gaps?.length ? r.gaps.join(' · ') : '')],
]

/** Columns that are codes: always text in Excel, so no digit or leading zero is lost. */
const TEXT_COLS = new Set(['PO Number', 'Sale Order', 'Sr No', 'Line No', 'PEP SKU Code', 'Channel SKU Code', 'EAN', 'HSN'])

const header = COLS.map((c) => c[0])
const cells = (r: LineItemRow) => COLS.map(([name, get]) => {
  const v = get(r)
  if (v === null || v === undefined) return ''
  return TEXT_COLS.has(name) ? String(v) : v
})

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')

export function downloadLineItemsCsv(rows: LineItemRow[]) {
  const esc = (v: string | number) => {
    const s = String(v)
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = `﻿${[header, ...rows.map(cells)].map((r) => r.map(esc).join(',')).join('\r\n')}\r\n`
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${LINE_ITEMS.FILE}_${stamp()}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

// 2026-12-22: Is Verified gets a dropdown (Verified / Rejected) so Finance never mistypes it
export const downloadLineItemsExcel = (rows: LineItemRow[]) =>
  downloadExcel(`${LINE_ITEMS.FILE}_${stamp()}`, [{ name: LINE_ITEMS.SHEET, header, rows: rows.map(cells),
    lists: [{ col: header.indexOf('Is Verified'), values: [...VERIFY_UPLOAD.DROPDOWN_LINES], prompt: VERIFY_UPLOAD.DROPDOWN_LINES_PROMPT }] }])

// ---- In Review (2026-11-03): each line as read + its issues; the two Issues columns at the end, red in Excel ---------

/** "SKU not mapped: channel SKU code X is not in master_channel_skus | Price mismatch: ..." */
const issuesText = (xs: ReviewIssueText[]) => xs.map((i) => `${ISSUE_LABELS[i.type] ?? i.type}${i.details ? `: ${i.details}` : ''}`).join(' | ')

const RCOLS: [string, (r: ReviewLineItemRow) => string | number | null | undefined][] = [
  ['PO Number', (r) => r.poNumber], ['PO Date', (r) => r.poDate], ['Channel', (r) => r.channel], ['Received At', (r) => (r.receivedAt ? istDateTime(r.receivedAt) : '')],
  ['Line No', (r) => r.lineNo], ['Channel SKU Code', (r) => r.channelSkuCode], ['EAN', (r) => r.ean], ['Description (PO)', (r) => r.description], ['HSN', (r) => r.hsn],
  ['Qty', (r) => r.qty], ['Free Qty', (r) => r.freeQty], ['Channel MRP', (r) => r.channelMrp], ['Landing Rate', (r) => r.landingRate], ['Unit Cost', (r) => r.unitCost],
  ['GST %', (r) => r.gstPercent], ['Line Total', (r) => r.lineTotal],
  ['Line issues', (r) => issuesText(r.issues)], ['PO issues', (r) => issuesText(r.poIssues)],
]
const RTEXT = new Set(['PO Number', 'Line No', 'Channel SKU Code', 'EAN', 'HSN'])
const rHeader = RCOLS.map((c) => c[0])
const rCells = (r: ReviewLineItemRow) => RCOLS.map(([name, get]) => {
  const v = get(r)
  if (v === null || v === undefined) return ''
  return RTEXT.has(name) ? String(v) : v
})
const RED = [RCOLS.length - 2, RCOLS.length - 1]

/** The PO's own issues once per PO, on its first line (user, 2026-11-03: repeated on every line it looked terrible). */
const poIssuesOnce = (rows: ReviewLineItemRow[]) =>
  rows.map((r, i) => (i > 0 && rows[i - 1].uploadId === r.uploadId ? { ...r, poIssues: [] } : r))

export function downloadReviewLineItems(all: ReviewLineItemRow[], as: 'excel' | 'csv') {
  const rows = poIssuesOnce(all)
  if (as === 'excel') return downloadExcel(`${LINE_ITEMS.REVIEW_FILE}_${stamp()}`, [{ name: LINE_ITEMS.SHEET, header: rHeader, rows: rows.map(rCells), redCols: RED }])
  const esc = (v: string | number) => { const s = String(v); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const csv = `\ufeff${[rHeader, ...rows.map(rCells)].map((r) => r.map(esc).join(',')).join('\r\n')}\r\n`
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: `${LINE_ITEMS.REVIEW_FILE}_${stamp()}.csv` })
  a.click()
  URL.revokeObjectURL(url)
  return Promise.resolve()
}
