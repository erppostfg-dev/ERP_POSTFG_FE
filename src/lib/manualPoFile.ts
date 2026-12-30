import type { ManualPoColumn } from '../api/manualPo'

/*
 * Reads a filled PO format file (2026-12-30): first sheet, row 1 = the column names (ours or PEPIMS's bulk template). Cells
 * go to the server as they are: an Excel date as its serial number, a CSV date as the text typed (raw: SheetJS would
 * read 05-12-2026 as May 12), so the server alone decides what a date is.
 */
const plain = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').toLowerCase().replace(/[^a-z]/g, '')

export async function readManualPoFile(data: ArrayBuffer, columns: ManualPoColumn[]): Promise<{ rows: Record<string, string | number>[]; missing: string[] }> {
  const XLSX = await import('xlsx')
  const book = XLSX.read(new Uint8Array(data), { type: 'array', raw: true })
  const grid = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[book.SheetNames[0]], { header: 1, raw: true, defval: '', blankrows: true })
  const head = Array.from(grid[0] ?? [], plain)
  const at = columns.map((c) => ({ key: c.key, label: c.label, i: head.findIndex((h) => h !== '' && [c.label, ...c.also].map(plain).includes(h)) }))
  const rows: Record<string, string | number>[] = []
  grid.slice(1).forEach((cells, r) => {
    const row: Record<string, string | number> = {}
    let any = false
    for (const c of at) {
      const v = c.i >= 0 ? cells[c.i] : ''
      row[c.key] = typeof v === 'number' ? v : typeof v === 'string' ? v.trim() : ''
      if (row[c.key] !== '') any = true
    }
    if (any) rows.push({ ...row, _row: r + 2 })
  })
  return { rows, missing: at.filter((c) => c.i < 0).map((c) => c.label) }
}
