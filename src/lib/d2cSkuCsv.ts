import { parseCsv } from './sheet35'

/*
 * "Upload CSV" of the New internal transfer form's SKU lines (user, 2026-12-01): a .csv with the columns SKU Code and
 * Qty (header names matched loosely: "SKU", "SKU Code", "PEP Code"; "Qty", "Quantity", "Units"). Blank rows skipped;
 * the same SKU on several rows is one line with the qty summed; a row without a SKU, or with a qty that is not a whole
 * number above 0, is reported (by its row number in the file, header = row 1) and left out. The SKUs are then looked
 * up (POST /d2c-transfers/skus/lookup) and put into the form (mergeSkuLines); Save draft checks everything again.
 */

export const SKU_CSV_MAX_ROWS = 5000
export const SKU_CSV_MAX_BYTES = 2 * 1024 * 1024
export const SKU_CSV_TEMPLATE = 'SKU Code,Qty\r\nMCaf41,10\r\n'

const SKU_HEADERS = new Set(['skucode', 'sku', 'pepcode', 'itemskucode', 'code'])
const QTY_HEADERS = new Set(['qty', 'quantity', 'units', 'qtyunits'])
const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '')

export interface SkuCsvLine { code: string; qty: number; rows: number[] }
export interface SkuCsvProblem { row: number; message: string }
export type SkuCsvResult = { error: string } | { lines: SkuCsvLine[]; problems: SkuCsvProblem[] }

export function readSkuCsv(text: string): SkuCsvResult {
  const [header = [], ...body] = parseCsv(text)
  const names = header.map(norm)
  const skuCol = names.findIndex((n) => SKU_HEADERS.has(n))
  const qtyCol = names.findIndex((n) => QTY_HEADERS.has(n))
  if (skuCol < 0 || qtyCol < 0) return { error: 'The file needs a header row with the columns SKU Code and Qty: download the template' }
  const data = body.map((r, i) => ({ r, row: i + 2 })).filter(({ r }) => r.some((c) => c.trim() !== ''))
  if (!data.length) return { error: 'The file has no SKU rows under the header' }
  if (data.length > SKU_CSV_MAX_ROWS) return { error: `At most ${SKU_CSV_MAX_ROWS.toLocaleString('en-IN')} rows in one file (this one has ${data.length.toLocaleString('en-IN')})` }
  const byKey = new Map<string, SkuCsvLine>()
  const problems: SkuCsvProblem[] = []
  for (const { r, row } of data) {
    const code = (r[skuCol] ?? '').trim()
    const qtyText = (r[qtyCol] ?? '').trim().replace(/,/g, '')
    if (!code) { problems.push({ row, message: 'no SKU Code' }); continue }
    if (!/^\d+$/.test(qtyText) || Number(qtyText) <= 0) {
      problems.push({ row, message: `${code}: Qty ${qtyText || '(empty)'} must be a whole number above 0` })
      continue
    }
    const key = code.toLowerCase()
    const line = byKey.get(key)
    if (line) { line.qty += Number(qtyText); line.rows.push(row) } else byKey.set(key, { code, qty: Number(qtyText), rows: [row] })
  }
  return { lines: [...byKey.values()], problems }
}

/** A form line as mergeSkuLines needs it. */
export interface MergeLine { skuCode: string; qty: string }

/**
 * The file's SKUs into the form's lines: a SKU already on a line takes the file's qty (updated); the others are added
 * after the filled lines; empty lines are dropped (one empty line stays when nothing is left).
 */
export function mergeSkuLines<L extends MergeLine>(
  lines: L[], add: { code: string; qty: number }[], make: (code: string, qty: number) => L, blank: () => L,
): { lines: L[]; added: number; updated: number } {
  const want = new Map(add.map((a) => [a.code.toLowerCase(), a]))
  let updated = 0
  const kept = lines.filter((l) => l.skuCode).map((l) => {
    const a = want.get(l.skuCode.toLowerCase())
    if (!a) return l
    want.delete(l.skuCode.toLowerCase())
    updated++
    return { ...l, qty: String(a.qty) }
  })
  const added = [...want.values()].map((a) => make(a.code, a.qty))
  const out = [...kept, ...added]
  return { lines: out.length ? out : [blank()], added: added.length, updated }
}
