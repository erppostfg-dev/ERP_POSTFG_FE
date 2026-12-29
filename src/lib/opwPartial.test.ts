import { describe, expect, it } from 'vitest'
import type { OpwPartialLines } from '../api/poWorking'
import { skuRows, transferRoutes } from './opwPartial'

const line = (uid: number, sku: string, remaining: number, now: number, x: Partial<OpwPartialLines['lines'][number]> = {}) => ({ uid, warehouse: 'MUM', sku, remaining, now, unitPrice: 10, coming: 0, transfers: [], ...x })
const data: OpwPartialLines = {
  run: { id: 1, dataDay: '2026-12-29' }, names: { A: 'Scrub' },
  lines: [
    line(1, 'A', 100, 20), line(2, 'A', 50, 0, { warehouse: 'GGN' }),
    line(1, 'B', 40, 0), line(2, 'C', 30, 0, { transfers: [{ from: 'KOL', qty: 30 }] }), line(1, 'C', 10, 0, { transfers: [{ from: 'KOL', qty: 10 }] }),
    line(3, 'B', 500, 0),
  ],
  inward: [{ warehouse: 'MUM', sku: 'B', day: '2027-01-05', qty: 60, left: 60 }], spare: [{ warehouse: 'KOL', sku: 'C', qty: 70 }],
}
const pos = [{ uid: 1, blocker: 'no_inward' }, { uid: 2, blocker: 'other_warehouse' }, { uid: 3, blocker: 'appointment' }]

describe('skuRows', () => {
  it('one row per SKU with its cause, short units, value and warehouses; POs decided per PO are left out', () => {
    const rows = skuRows(data, pos)
    expect(rows.map((r) => [r.sku, r.cause, r.short, r.value])).toEqual([['A', 'no_inward', 130, 1300], ['B', 'inward_late', 40, 400], ['C', 'other_warehouse', 40, 400]])
    expect(rows[0]).toMatchObject({ name: 'Scrub', next: null, pos: [{ uid: 1, required: 100, now: 20, loss: 800 }, { uid: 2, required: 50, now: 0, loss: 500 }] })
    expect(rows[0].warehouses).toEqual([{ warehouse: 'MUM', now: 20, required: 100, spare: 0 }, { warehouse: 'GGN', now: 0, required: 50, spare: 0 }])
    expect(rows[1].next).toEqual({ day: '2027-01-05', qty: 60 })
    expect(rows[2].from).toEqual(['KOL'])
    expect(rows[2].warehouses.at(-1)).toEqual({ warehouse: 'KOL', now: 0, required: 0, spare: 70 })
  })
  it('stock coming in time wins when it covers most of the short units', () => {
    expect(skuRows({ ...data, lines: [line(1, 'A', 100, 0, { coming: 80 })] }, pos)[0].cause).toBe('inward_in_time')
  })
})

describe('transferRoutes', () => {
  it('adds the POs of one route and SKU together', () => {
    expect(transferRoutes(data, new Set([1, 2]))).toEqual([{ from: 'KOL', to: 'MUM', sku: 'C', name: '', units: 40, pos: 2, saves: 400 }])
    expect(transferRoutes(data, new Set([3]))).toEqual([])
  })
})
