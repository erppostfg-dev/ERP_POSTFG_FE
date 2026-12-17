import { describe, expect, it } from 'vitest'
import { dashRollup } from '../sheet35'
import {
  aggBy, aggTotal, checkCards, filterRows, groupOf, notFresh, optionsOf, partOfRow, SR_DEFAULT_FILTER, skuBars, stackBy, stateTotals, stockSort,
} from '../stockReport'

/*
 * Planning Analytics > Stock report (2026-12-17, plan planning-analytics-plan-v2 P2). The mail's rule: only counted rows
 * are in on hand / in transit / unallocated / totals; rows of the other states are shown apart, never added. `npm test`.
 */

const csv = (head: string, ...rows: string[]) => `${[head, ...rows].join('\r\n')}\r\n`
const B2C = dashRollup(csv('Split2 SKU,Entity,SKU Name,MRP,COGS (With TAX),Final Location,Channel Name,Channel type,Stock Type,Consider?,Final Units,Found in Sheet35 Master',
  'S1,Pep,Face Wash,100,20,gurgaon,GGN Warehouse,GGNMWH,SOH,Yes,1000,Yes',
  'S1,Pep,Face Wash,100,20,Gurgaon,Returns,Return,SOH,Yes,2.5,Yes',
  'S2,Kreative,Scrub,50,12.5,mCaff_Gurgaon3,mCaffeine D2C,D2C,Intransit,Yes,10,Yes',
  'S2,Kreative,Scrub,50,12.5,HYP_Pune,Hyphen D2C,D2C,SOH,Yes,4,Yes',
  'S3,Pep,Serum,200,40,X,Someone,,Intransit,Yes,3,Yes',
  'S4,Pep,Balm,80,16,Mumbai,Amazon,B2C,SOH,No,50,Yes',
  'S5,Pep,New thing,,,Delhi,DarkStore,DarkStore,SOH,Yes,6,No',
  'S1,Pep,Face Wash,100,20,Mumbai,Amazon,B2C,Intransit,Yes,1.5,Yes',
  'S1,Pep,Face Wash,100,20,gurgaon,GGN Warehouse,GGNMWH,Unsynced,Yes,7,Yes',
), 'b2c')
const B2B = dashRollup(csv('Split2 SKU,SKU Name,MRP,COGS (With TAX),Final Location,Channel Name,Channel type,Stock Type,Consider?,Final Units,Open PO Qty',
  'Q1,Gel,10,2,Delhi,Zepto,Zepto,SOH,Yes,10,0',
  'Q1,Gel,10,2,Delhi,Zepto,Zepto,Working,Yes,5,4',
  'Q1,Gel,10,2,Delhi,Zepto,Zepto,Unallocated (Uniware),Yes,4,0',
  'Q2,Oil,20,4,Pune,Blinkit,Blinkit,Intransit,Yes,3,0',
  'Q2,Oil,20,4,Pune,Amazon,Amazon,SOH,Yes,2,0',
), 'b2b')
const ALL = { ...SR_DEFAULT_FILTER, states: ['counted', 'not-in-wh', 'not-considered', 'unsynced'] as const }

describe('stock report: the mail rule', () => {
  it('default filter = counted rows only; their total = the counted cube', () => {
    const rows = filterRows(B2C.skus, 'b2c', SR_DEFAULT_FILTER)
    expect(rows.every((r) => r.state === 'counted')).toBe(true)
    const t = aggTotal(aggBy(rows, 'b2c', (r) => groupOf(r, 'b2c')))
    expect(t.units).toBeCloseTo(B2C.cube.reduce((s, c) => s + c.units, 0))
    expect(t.units).toBeCloseTo(1024)
    expect(t.out).toBe(0)
    expect(t.soh + t.intransit + t.unallocated).toBeCloseTo(t.units)
  })

  it('other states turned on: never added, kept in out', () => {
    const rows = filterRows(B2C.skus, 'b2c', ALL)
    const t = aggTotal(aggBy(rows, 'b2c', (r) => groupOf(r, 'b2c')))
    expect(t.units).toBeCloseTo(1024)
    expect(t.out).toBeCloseTo(60)
    expect(t.gmv).toBeCloseTo(101100)
    expect(rows.filter((r) => partOfRow(r) === null).length).toBe(3)
  })

  it('state totals, each apart', () => {
    const s = stateTotals(B2C.skus)
    expect(s.counted.units).toBeCloseTo(1024)
    expect(s['not-in-wh'].units).toBe(3)
    expect(s['not-considered'].units).toBe(50)
    expect(s.unsynced.units).toBe(7)
    expect(s.counted.lines).toBe(6)
  })

  it('stacks: counted parts by stock type, other states as out parts', () => {
    const st = stackBy(filterRows(B2C.skus, 'b2c', ALL), (r) => groupOf(r, 'b2c'), (r) => r.units)
    const ggn = st.find((s) => s.key === 'MWH - Delhivery GGN')!
    expect(ggn.counted).toBeCloseTo(1002.5)
    expect(ggn.out).toBe(7)
    expect(ggn.parts.map((p) => p.key)).toEqual(['SOH', 'out:unsynced'])
    const mkt = st.find((s) => s.key === 'B2C (Amazon/FK/Myntra)')!
    expect([mkt.counted, mkt.out]).toEqual([1.5, 50])
    expect(st.find((s) => s.key === '(none)')).toMatchObject({ counted: 0, out: 3 })
    expect(st[0].key).toBe('MWH - Delhivery GGN')
    expect(stackBy(B2C.skus, (r) => r.sku, (r) => r.units, 2)).toHaveLength(2)
  })

  it('SKU bars by metric', () => {
    const it_ = skuBars(filterRows(B2C.skus, 'b2c', ALL), 'intransit', 15)
    expect(it_.map((s) => [s.key, s.counted, s.out])).toEqual([['S2', 10, 0], ['S1', 1.5, 0], ['S3', 0, 3]])
    expect(skuBars(B2C.skus.filter((r) => r.state === 'counted'), 'gmv', 1)[0]).toMatchObject({ key: 'S1', counted: 100400 })
    const un = skuBars(B2B.skus, 'unallocated', 15)
    expect(un.map((s) => [s.key, s.counted])).toEqual([['Q1', 4]])
  })

  it('B2B: in transit = the stages, Unallocated its own part, not a QC channel apart', () => {
    const t = aggTotal(aggBy(filterRows(B2B.skus, 'b2b', ALL), 'b2b', (r) => r.sku))
    expect(t).toMatchObject({ soh: 10, intransit: 8, unallocated: 4, units: 22, out: 2 })
    expect(groupOf(B2B.skus.find((r) => r.channelType === 'Amazon')!, 'b2b')).toBe('(none)')
  })
})

describe('stock report: filters', () => {
  it('group, location, stock types, search', () => {
    expect(filterRows(B2C.skus, 'b2c', { ...ALL, group: '(none)' }).map((r) => r.sku)).toEqual(['S3'])
    expect(filterRows(B2C.skus, 'b2c', { ...SR_DEFAULT_FILTER, q: 'scrub' }).map((r) => r.sku)).toEqual(['S2', 'S2'])
    expect(filterRows(B2C.skus, 'b2c', { ...SR_DEFAULT_FILTER, location: 'Mumbai' })).toHaveLength(1)
    expect(filterRows(B2C.skus, 'b2c', { ...SR_DEFAULT_FILTER, stocks: ['Intransit'] }).map((r) => r.sku)).toEqual(['S2', 'S1'])
    expect(filterRows(B2C.skus, 'b2c', { ...SR_DEFAULT_FILTER, stocks: ['Intransit'] }, 'states')).toHaveLength(3)
  })

  it('choices: groups, the group\'s locations, stock types in order', () => {
    const o = optionsOf(B2C.skus, 'b2c', 'MWH - Delhivery GGN')
    expect(o.groups).toContain('(none)')
    expect(o.locations).toEqual(['gurgaon', 'Gurgaon'].sort((a, b) => a.localeCompare(b)))
    expect(o.stocks).toEqual(['SOH', 'Intransit', 'Unsynced'])
    expect(stockSort(['Zeta', 'Dispatched', 'SOH', 'Working'])).toEqual(['SOH', 'Working', 'Dispatched', 'Zeta'])
  })
})

describe('stock report: data checks and freshness', () => {
  it('counts from sheetRows; B2B opens only the saved sheets', () => {
    const b2b = checkCards('b2b', { PO_Not_Found_in_Export_B2B: 5, Missing_Items_Report: 2 }, ['PO_Not_Found_in_Export_B2B'])
    expect(b2b.find((c) => c.sheet === 'PO_Not_Found_in_Export_B2B')).toMatchObject({ rows: 5, canOpen: true })
    expect(b2b.find((c) => c.sheet === 'Missing_Items_Report')).toMatchObject({ rows: 2, canOpen: false })
    expect(b2b.find((c) => c.sheet === 'SKU not available in Split1')).toMatchObject({ rows: null, canOpen: false })
    const b2c = checkCards('b2c', { Missing_Items_Report: 2, 'Final SKU Not Mapped': 0 }, [])
    expect(b2c.find((c) => c.sheet === 'Missing_Items_Report')?.canOpen).toBe(true)
    expect(b2c.find((c) => c.sheet === 'Final SKU Not Mapped')).toMatchObject({ rows: 0, canOpen: false })
    expect(b2c).toHaveLength(7)
  })

  it('inputs not fresh', () => {
    expect(notFresh('b2c', { inputsEarlier: [{ name: 'a', date: '2026-12-01' }], fetchedErrors: [{ source: 'x', error: 'e' }] })).toBe(2)
    expect(notFresh('b2b', { inputsUsed: [{ name: 'a', from: 'date', day: null, at: null }, { name: 'b', from: 'earlier', day: null, at: null }, { name: 'c', from: 'missing', day: null, at: null }] })).toBe(2)
  })
})
