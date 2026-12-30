import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { readManualPoFile } from './manualPoFile'

const col = (key: string, label: string, also: string[] = []) => ({ key, label, also, help: '', example: '' })
const COLS = [col('platform', 'Platform', ['Channel']), col('poDate', 'PO Date'), col('srNo', 'Sr/ No'), col('labelCode', 'Label Code', ['Channel SKU Code']), col('qty', 'Quantity', ['Qty'])]
const xlsx = (grid: unknown[][]) => {
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(grid), 'Sheet1')
  return XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}

describe('readManualPoFile', () => {
  it("the team's Excel: dates stay serial numbers, empty rows are left out, row numbers are Excel's", async () => {
    const r = await readManualPoFile(xlsx([['Platform', 'PO Date', 'Sr/ No', 'Label Code', 'Quantity'], ['Chinmay', 46385, 1, 8906129576711, 80], [], ['Chinmay', 46385, 'Total', '', 80]]), COLS)
    expect(r.missing).toEqual([])
    expect(r.rows).toEqual([
      { platform: 'Chinmay', poDate: 46385, srNo: 1, labelCode: 8906129576711, qty: 80, _row: 2 },
      { platform: 'Chinmay', poDate: 46385, srNo: 'Total', labelCode: '', qty: 80, _row: 4 },
    ])
  })

  it("PEPIMS's CSV template names, and a day-first date stays the text typed", async () => {
    const csv = new TextEncoder().encode('Channel,PO Date,Sr/ No,Channel SKU Code,Qty\nVEEGLOW,05-12-2026,1,ABC,25\n')
    const r = await readManualPoFile(csv.buffer, COLS)
    expect(r.rows).toEqual([{ platform: 'VEEGLOW', poDate: '05-12-2026', srNo: '1', labelCode: 'ABC', qty: '25', _row: 2 }])
  })

  it('names the columns that are missing', async () => {
    expect((await readManualPoFile(xlsx([['Platform', 'Quantity'], ['A', 1]]), COLS)).missing).toEqual(['PO Date', 'Sr/ No', 'Label Code'])
  })
})
