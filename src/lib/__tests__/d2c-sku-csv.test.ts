import { describe, expect, it } from 'vitest'
import { mergeSkuLines, readSkuCsv, SKU_CSV_TEMPLATE } from '../d2cSkuCsv'

describe('readSkuCsv (New internal transfer > Upload CSV)', () => {
  it('reads the template', () => {
    expect(readSkuCsv(SKU_CSV_TEMPLATE)).toEqual({ lines: [{ code: 'MCaf41', qty: 10, rows: [2] }], problems: [] })
  })
  it('loose header names, BOM, blank rows; the same SKU twice is summed (any case)', () => {
    const text = String.fromCharCode(0xfeff) + 'PEP Code,Brand,Quantity\r\nA1,x,5\r\n\r\n,,\r\na1,y,"1,000"\r\nB2,z,3\r\n'
    expect(readSkuCsv(text)).toEqual({ lines: [{ code: 'A1', qty: 1005, rows: [2, 5] }, { code: 'B2', qty: 3, rows: [6] }], problems: [] })
  })
  it('rows without a SKU or with a bad qty are reported by file row and left out', () => {
    const r = readSkuCsv('SKU,Qty\nA1,0\nB2,2.5\n,4\nC3,\nD4,7\n')
    expect(r).toEqual({
      lines: [{ code: 'D4', qty: 7, rows: [6] }],
      problems: [
        { row: 2, message: 'A1: Qty 0 must be a whole number above 0' },
        { row: 3, message: 'B2: Qty 2.5 must be a whole number above 0' },
        { row: 4, message: 'no SKU Code' },
        { row: 5, message: 'C3: Qty (empty) must be a whole number above 0' },
      ],
    })
  })
  it('no SKU / Qty column, or no rows: an error', () => {
    expect(readSkuCsv('Item,Count\nA,1\n')).toHaveProperty('error')
    expect(readSkuCsv('SKU Code,Qty\n')).toEqual({ error: 'The file has no SKU rows under the header' })
  })
})

describe('mergeSkuLines', () => {
  let k = 0
  const make = (code: string, qty: number) => ({ key: ++k, skuCode: code, qty: String(qty) })
  const blank = () => ({ key: ++k, skuCode: '', qty: '' })
  it('a SKU already on a line takes the file qty; the rest are added; empty lines dropped', () => {
    const lines = [{ key: 100, skuCode: 'A1', qty: '2' }, { key: 101, skuCode: '', qty: '' }, { key: 102, skuCode: 'Z9', qty: '1' }]
    const r = mergeSkuLines(lines, [{ code: 'a1', qty: 50 }, { code: 'B2', qty: 3 }], make, blank)
    expect(r.added).toBe(1)
    expect(r.updated).toBe(1)
    expect(r.lines.map((l) => [l.skuCode, l.qty])).toEqual([['A1', '50'], ['Z9', '1'], ['B2', '3']])
  })
  it('nothing left: one empty line', () => {
    expect(mergeSkuLines([{ key: 1, skuCode: '', qty: '' }], [], make, blank).lines).toHaveLength(1)
  })
})
