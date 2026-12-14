import { afterEach, describe, expect, it, vi } from 'vitest'
import { brandOf, dashDiff, dashNum, dashRollup, inventoryFromSheet35, parseBrands, qcStockOf, whRowOf } from '../sheet35'

/*
 * In-transit Dashboard (2026-12-13, plan v2): Sheet35(2) worked out in the browser. The B2C figures must equal the
 * build's stored WH table (POST_FG stages/wh-summary.ts: Consider? = Yes AND a WH row, rounded per row); the B2B ones
 * count Final Units only (Open PO Qty is a memo). `npm test`.
 */

const B2C_HEAD = 'Split2 SKU,Entity,SKU Name,MRP,COGS (With TAX),Final Location,Channel Name,Channel type,Stock Type,Consider?,Final Units,Found in Sheet35 Master'
const BOM = String.fromCharCode(0xfeff)
const csv = (head: string, ...rows: string[]) => `${BOM}${[head, ...rows].join('\r\n')}\r\n`

const B2C = csv(B2C_HEAD,
  'S1,Pep,"Face Wash, ""Coffee""",100,20,gurgaon,GGN Warehouse,GGNMWH,SOH,Yes,"1,000",Yes',
  'S1,Pep,"Face Wash, ""Coffee""",100,20,Gurgaon,Returns,Return,SOH,Yes,2.5,Yes',
  'S2,Kreative,Scrub,50,12.5,mCaff_Gurgaon3,mCaffeine D2C,D2C,Intransit,Yes,10,Yes',
  'S2,Kreative,Scrub,50,12.5,HYP_Pune,Hyphen D2C,D2C,SOH, Yes ,4,Yes',
  'S3,Pep,Serum,200,40,ggn_warehouse,GGN Warehouse,MWH,SOH,Yes,7,Yes',
  'S3,Pep,Serum,200,40,X,Someone,,Intransit,Yes,3,Yes',
  'S4,Pep,Balm,80,16,Mumbai,Amazon,B2C,SOH,No,50,Yes',
  'S4,Pep,Balm,80,16,Mumbai,Amazon,B2C,SOH,yes,5,Yes',
  'S5,Pep,New thing,,,Delhi,DarkStore,DarkStore,SOH,Yes,6,No',
  'S1,Pep,"Face Wash, ""Coffee""",100,20,Mumbai,Amazon,B2C,Intransit,Yes,1.5,Yes',
)

/** The WH table the build stores for B2C above (worked out by hand with the build's rule). */
const STORED_WH = [
  { wh: 'MWH - Delhivery GGN', units: 1003, gmv: 100250, cogs: 20050 },
  { wh: 'D2C WH - Delhivery GGN', units: 10, gmv: 500, cogs: 125 },
  { wh: 'MWH - Delhivery MUM', units: 0, gmv: 0, cogs: 0 },
  { wh: 'D2C WH - Delhivery MUM', units: 0, gmv: 0, cogs: 0 },
  { wh: 'MWH - Beyond KOL', units: 0, gmv: 0, cogs: 0 },
  { wh: 'D2C WH - Beyond KOL', units: 0, gmv: 0, cogs: 0 },
  { wh: 'D2C WH - SR & DL', units: 4, gmv: 200, cogs: 50 },
  { wh: 'DarkStore', units: 6, gmv: 0, cogs: 0 },
  { wh: 'B2C (Amazon/FK/Myntra)', units: 2, gmv: 150, cogs: 30 },
]

describe('dashboard rollup, B2C', () => {
  const r = dashRollup(B2C, 'b2c')

  it('equals the stored WH table (Consider? = Yes and a WH row, rounded per row)', () => {
    expect(r.groups.map((g) => ({ wh: g.group, units: g.units, gmv: g.gmv, cogs: g.cogs }))).toEqual(STORED_WH)
    expect(dashDiff(r.groups, STORED_WH.map((s) => ({ group: s.wh, units: s.units })))).toBe(0)
  })

  it('keeps the rows with no WH row apart, leaves out Consider? not Yes, counts unpriced units', () => {
    expect(r.notCounted).toEqual({ units: 10, gmv: 2000, cogs: 400, rows: 2 })
    expect(r.notConsideredUnits).toBe(55)
    expect(r.unpricedUnits).toBe(6)
  })

  it('keeps Unsynced (quarantined) rows apart: not in the WH table, the cube or Not in WH table (2026-12-14)', () => {
    const u = dashRollup(csv(B2C_HEAD, 'S1,Pep,A,100,20,gurgaon,GGN Warehouse,GGNMWH,SOH,Yes,5,Yes', 'S1,Pep,A,100,20,gurgaon,GGN Warehouse,GGNMWH,Unsynced,Yes,7,Yes'), 'b2c')
    expect(u.groups.reduce((t, g) => t + g.units, 0)).toBe(5)
    expect(u.unsynced).toEqual({ units: 7, gmv: 700, cogs: 140 })
    expect(u.notCounted.units).toBe(0)
    expect(u.cube.some((c) => c.stock === 'Unsynced')).toBe(false)
    expect(u.skus.find((k) => k.stock === 'Unsynced')?.state).toBe('unsynced')
  })

  it('splits by stock type, entity and channel name with the same total', () => {
    const sum = (f: (c: (typeof r.cube)[number]) => boolean) => r.cube.filter(f).reduce((t, c) => t + c.units, 0)
    expect(sum(() => true)).toBeCloseTo(1024, 6)
    expect(sum((c) => c.stock === 'Intransit')).toBeCloseTo(11.5, 6)
    expect(sum((c) => c.entity === 'Kreative')).toBe(14)
    expect(sum((c) => c.channel === 'Amazon')).toBe(1.5)
    expect(r.hasEntity).toBe(true)
    expect(r.hasBrand).toBe(false)
  })

  it('gives SKU drill rows with names from quoted CSV and the not-in-master flag', () => {
    const s1 = r.skus.filter((s) => s.sku === 'S1')
    expect(s1.map((s) => s.name)).toEqual(['Face Wash, "Coffee"', 'Face Wash, "Coffee"', 'Face Wash, "Coffee"'])
    expect(s1.reduce((t, s) => t + s.units, 0)).toBe(1004)
    expect(r.skus.find((s) => s.sku === 'S5')?.notInMaster).toBe(true)
    expect(r.skus.find((s) => s.sku === 'S3' && s.channelType === 'MWH')?.state).toBe('not-in-wh')
    expect(r.skus.filter((s) => s.sku === 'S4').map((s) => s.state)).toEqual(['not-considered'])
  })

  it('reads LF files and throws on a missing column', () => {
    expect(dashRollup(B2C.replace(/\r\n/g, '\n'), 'b2c').groups).toEqual(r.groups)
    expect(() => dashRollup('Split2 SKU,Final Units\r\nA,1\r\n', 'b2c')).toThrow(/Channel type/)
  })
})

describe('whRowOf (port of POST_FG wh-summary.ts)', () => {
  const cases: [string, string, string | null][] = [
    ['GGNMWH', 'anything', 'MWH - Delhivery GGN'],
    ['Return', ' Gurgaon ', 'MWH - Delhivery GGN'],
    ['MUMMWH', '', 'MWH - Delhivery MUM'],
    ['Return', 'MUMBAI', 'MWH - Delhivery MUM'],
    ['KOLMWH', '', 'MWH - Beyond KOL'],
    ['Return', 'kolkata', 'MWH - Beyond KOL'],
    ['Return', 'KOL_WAREHOUSE', 'MWH - Beyond KOL'],
    ['Return', 'Bangalore', null],
    ['D2C', 'mCaff_Gurgaon3', 'D2C WH - Delhivery GGN'],
    ['D2C', 'gurgaon3', 'D2C WH - Delhivery GGN'],
    ['D2C', 'MCAFF_MUMBAI2', 'D2C WH - Delhivery MUM'],
    ['D2C', 'mCaff_Kolkata3', 'D2C WH - Beyond KOL'],
    ['D2C', 'HYP_Pune', 'D2C WH - SR & DL'],
    ['D2C', '', 'D2C WH - SR & DL'],
    [' DarkStore ', 'x', 'DarkStore'],
    ['B2C', 'Mumbai', 'B2C (Amazon/FK/Myntra)'],
    ['MWH', 'ggn_warehouse', null],
    ['', 'Mumbai', null],
    ['b2c', 'Mumbai', null],
  ]
  it.each(cases)('%s / %s -> %s', (ct, loc, row) => expect(whRowOf(ct, loc)).toBe(row))

  it('reads numbers as the build (commas dropped, else 0)', () => {
    expect([dashNum('1,234.5'), dashNum(' 7 '), dashNum(''), dashNum('nan'), dashNum('1e3'), dashNum('abc')]).toEqual([1234.5, 7, 0, 0, 1000, 0])
  })
})

describe('dashboard rollup, B2B', () => {
  const head = 'Split2 SKU,Entity,SKU Name,MRP,COGS (With TAX),Final Location,Channel Name,Channel type,Stock Type,Consider?,Final Units,Open PO Qty,Found in Sheet35 Master'
  const text = csv(head,
    'Q1,Pep,Gel,100,20,Mumbai,Zepto,Zepto,SOH,Yes,40,0,Yes',
    'Q1,Pep,Gel,100,20,Mumbai,Zepto,Zepto,Working,Yes,5,3,Yes',
    'Q1,Pep,Gel,100,20,Mumbai,Zepto,Zepto,Unallocated (Uniware),Yes,3,0,Yes',
    'Q1,Pep,Gel,100,20,Mumbai,Zepto,Zepto,Manual Check,Yes,10,4,Yes',
    'Q2,Pep,Oil,50,10,Delhi,Blinkit,Blinkit,Intransit,Yes,8,0,Yes',
    'Q2,Pep,Oil,50,10,Delhi,Other,Other,SOH,Yes,9,0,Yes',
  )
  const r = dashRollup(text, 'b2b')

  it('sums Final Units only (Open PO Qty is a memo)', () => {
    expect(r.groups.find((g) => g.group === 'Zepto')).toEqual({ group: 'Zepto', units: 58, gmv: 5800, cogs: 1160 })
    expect(r.groups.find((g) => g.group === 'Blinkit')?.units).toBe(8)
    expect(r.notCounted.units).toBe(9)
    expect(r.hasOpenPo).toBe(true)
    expect(r.skus.filter((s) => s.sku === 'Q1').reduce((t, s) => t + s.openPo, 0)).toBe(7)
  })

  it('names Stock Types as the flow (Intransit = Dispatched)', () => {
    expect(r.cube.find((c) => c.group === 'Blinkit')?.stock).toBe('Dispatched')
    expect([qcStockOf('SOH'), qcStockOf('working hold'), qcStockOf('Intransit'), qcStockOf('Dispatched'), qcStockOf('???')]).toEqual(['SOH', 'Working Hold', 'Dispatched', 'Dispatched', 'Manual Check'])
  })
})

describe('brands', () => {
  const brands = parseBrands('SKU Code,Brand,Brand from\r\ns1,mCaffeine,master\r\nhyp-x,Hyphen,code\r\nodd,Unknown,unknown\r\n')

  it('reads the brands CSV by lower-case SKU and guesses the rest from the code', () => {
    expect(brandOf('S1', brands)).toEqual({ brand: 'mCaffeine', from: 'master' })
    expect(brandOf('HYP-X', brands)).toEqual({ brand: 'Hyphen', from: 'code' })
    expect(brandOf('ODD', brands)).toEqual({ brand: 'Unknown', from: 'unknown' })
    expect(brandOf('HYP-NEW', brands)).toEqual({ brand: 'Hyphen', from: 'code' })
    expect(brandOf('MCF-NEW', brands)).toEqual({ brand: 'mCaffeine', from: 'code' })
    expect(brandOf('XYZ-MCAF', brands)).toEqual({ brand: 'mCaffeine', from: 'code' })
    expect(brandOf('ZZZ', brands)).toEqual({ brand: 'Unknown', from: 'unknown' })
  })

  it('puts the brand on the cube and the drill rows', () => {
    const r = dashRollup(B2C, 'b2c', brands)
    expect(r.hasBrand).toBe(true)
    expect(r.cube.filter((c) => c.brand === 'mCaffeine').reduce((t, c) => t + c.units, 0)).toBeCloseTo(1004, 6)
    expect(r.skus.find((s) => s.sku === 'S2')).toMatchObject({ brand: 'Unknown', brandFrom: 'unknown' })
  })
})

describe('sheet35 worker', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })

  it('answers a message without kind as before (Inventory Calculation) and a dash message with the rollup', async () => {
    const posted: unknown[] = []
    const fake: { onmessage: ((e: { data: unknown }) => void) | null; postMessage: (m: unknown) => void } = { onmessage: null, postMessage: (m) => posted.push(m) }
    vi.stubGlobal('self', fake)
    await import('../sheet35.worker')
    fake.onmessage?.({ data: { id: 1, text: B2C } })
    fake.onmessage?.({ data: { id: 2, text: B2C, kind: 'dash', scope: 'b2c' } })
    fake.onmessage?.({ data: { id: 3, text: 'nothing\r\n' } })
    expect(posted[0]).toEqual({ id: 1, ...inventoryFromSheet35(B2C) })
    expect(posted[1]).toEqual({ id: 2, dash: dashRollup(B2C, 'b2c') })
    expect(posted[2]).toMatchObject({ id: 3, error: expect.stringMatching(/Sheet35\(2\) has no/) as unknown })
  })
})
