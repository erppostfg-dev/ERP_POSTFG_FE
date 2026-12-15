import { getBulkSummary, getPoList, PoList, PoListFilters, PoListRow } from '../../api/analytics'
import { BULK_STATUS_LABEL, BULK_TYPE_LABEL } from '../../constants/analytics'
import { downloadExcel, ExcelSheet } from '../../lib/excelExport'
import type { VizColor } from './Donut'

/* Analytics Excel files (2026-12-15): every PO file = POs + Lines sheets; 'all channels' = one POs sheet per channel. */

export const typeLabel = (t: string) => BULK_TYPE_LABEL[t] ?? t
export const statusLabel = (s: string) => BULK_STATUS_LABEL[s] ?? s

const PO_HEADER = ['PO number', 'PO date', 'Channel', 'Group', 'Sale order', 'How it reached Uniware', 'Created in Uniware at', 'Created by',
  'CSV downloaded at', 'Downloaded by', 'Marked uploaded at', 'Uploaded by', 'Warehouse status', 'Logistics status', 'Lines', 'Qty', 'PO value', 'GMV']
const poRow = (r: PoListRow): (string | number)[] => [r.poNumber ?? '', r.poDate ?? '', r.channel ?? '', r.poGroup, r.saleOrderCode ?? '', r.how,
  r.createdAt ?? '', r.createdBy ?? '', r.downloadedAt ?? '', r.downloadedBy ?? '', r.uploadedAt ?? '', r.uploadedBy ?? '',
  r.statusWarehouse ?? '', r.statusLogistics ?? '', r.lines, r.qty, r.poValue, r.gmv]
const LINE_HEADER = ['PO number', 'PO date', 'Channel', 'Sale order', 'SKU', 'SKU name', 'Brand', 'Qty', 'Dispatched qty', 'PO value', 'GMV']

const toSheets = (list: PoList, perChannel: boolean): ExcelSheet[] => {
  const sheets: ExcelSheet[] = []
  if (perChannel) {
    const name = (r: PoListRow) => r.channel ?? '(no channel)'
    for (const c of [...new Set(list.rows.map(name))].sort()) sheets.push({ name: c, header: PO_HEADER, rows: list.rows.filter((r) => name(r) === c).map(poRow) })
  } else {
    sheets.push({ name: 'POs', header: PO_HEADER, rows: list.rows.map(poRow) })
  }
  sheets.push({
    name: 'Lines', header: LINE_HEADER,
    rows: (list.lines ?? []).map((l) => [l.poNumber ?? '', l.poDate ?? '', l.channel ?? '', l.saleOrderCode ?? '', l.skuCode ?? '', l.skuName ?? '',
      l.brand ?? '', l.qty, l.dispatchedQty, l.poValue, l.gmv]),
  })
  return sheets
}

export const downloadPoList = async (f: PoListFilters, name: string, perChannel = false) => {
  const list = await getPoList({ ...f, lines: true, summary: false })
  await downloadExcel(`${name} ${f.from} to ${f.to}`, toSheets(list, perChannel))
}

export const downloadBulk = async (range: { from: string; to: string }, type: string[] = []) => {
  const d = await getBulkSummary({ ...range, type, lines: true })
  await downloadExcel(`Bulk orders ${range.from} to ${range.to}`, [
    {
      name: 'Orders',
      header: ['Order', 'Type', 'Status', 'Placed', 'Placed by', 'Institution', 'Brand', 'City', 'Decided', 'Sale order made', 'Dispatched', 'Delivered', 'Sale order', 'Lines', 'Units', 'MRP value', 'Value'],
      rows: d.orders.map((o) => [o.poNumber, typeLabel(o.type), statusLabel(o.status), o.createdAt ?? '', o.orderedBy, o.institution ?? '', o.brand ?? '', o.city ?? '',
        o.decidedAt ?? '', o.processedAt ?? '', o.dispatchedAt ?? '', o.deliveredAt ?? '', o.saleOrderCode ?? '', o.lines, o.units, o.mrp, o.value]),
    },
    {
      name: 'Lines',
      header: ['Order', 'Line', 'SKU', 'Product', 'MRP', 'Asked qty', 'Qty', 'Unit price', 'Line total'],
      rows: (d.lines ?? []).map((l) => [l.poNumber, l.lineNo, l.pepCode, l.productName ?? '', l.mrp, l.requestedQty, l.qty, l.unitPrice, l.lineTotal]),
    },
  ])
}

/** Bulk statuses grouped for the ring (one place, so the ring and the drawer agree). */
/* Ring colours (checked together): waiting yellow, approved blue, sale order pink, out green, closed grey. */
export const BULK_STAGES: { key: string; label: string; statuses: string[]; color: VizColor }[] = [
  { key: 'waiting', label: 'Waiting approval', statuses: ['pending_approval'], color: 'yellow' },
  { key: 'approved', label: 'Approved, to place', statuses: ['approved', 'submitted'], color: 'blue' },
  { key: 'made', label: 'Sale order made', statuses: ['processing'], color: 'pink' },
  { key: 'out', label: 'Dispatched / delivered', statuses: ['dispatched', 'delivered'], color: 'green' },
  { key: 'closed', label: 'Rejected / cancelled', statuses: ['rejected', 'cancelled'], color: 'grey' },
]

/** How a PO reached Uniware: ring order + colour (checked together: blue, aqua, yellow, pink, grey). */
export const HOW_RING: { how: string; color: VizColor }[] = [
  { how: 'Created by POST_FG', color: 'blue' },
  { how: 'Downloaded and uploaded', color: 'aqua' },
  { how: 'Not in Uniware yet', color: 'yellow' },
  { how: 'D2C transfer', color: 'pink' },
  { how: 'Made outside POST_FG', color: 'grey' },
]
