import { describe, expect, it } from 'vitest'
import type { DashTrend, DashTrendB2b, DashTrendB2c, QcChannelRow, WhSummaryRow } from '../../api/intransit'
import { dashRollup, parseBrands } from '../sheet35'
import {
  b2bStages, b2bTotals, b2cStages, b2cTotals, bucketOf, bySku, byLocation, byStock, channelBalance, channelIntransit, compareOf, concentration, cubeBy,
  freshnessByChannel, issueGrowth, issueShrank, missingBuilds, movers, notCountedTiles, oddLines, perUnit, pointInTransit, rollSplit, rowsWhere, seriesMoves,
  skuGroup, sparkUpTo, splitOf, topSlices,
} from '../planningAnalytics'

/*
 * Planning Analytics (2026-12-16, plan planning-analytics-plan-v2 P1): the sums behind the page. The totals rule is the
 * daily mail's: counted rows only (Consider? = Yes and a WH row / QC channel); unsynced, no WH row, Consider? = No and
 * unpriced are tiles of their own, never added. `npm test`.
 */

const BOM = String.fromCharCode(0xfeff)
const csv = (head: string, ...rows: string[]) => `${BOM}${[head, ...rows].join('\r\n')}\r\n`
const B2C_HEAD = 'Split2 SKU,Entity,SKU Name,MRP,COGS (With TAX),Final Location,Channel Name,Channel type,Stock Type,Consider?,Final Units,Found in Sheet35 Master'
const B2C = csv(B2C_HEAD,
  'S1,Pep,Face Wash,100,20,gurgaon,GGN Warehouse,GGNMWH,SOH,Yes,1000,Yes',
  'S1,Pep,Face Wash,100,20,Gurgaon,Returns,Return,SOH,Yes,2.5,Yes',
  'S2,Kreative,Scrub,50,12.5,mCaff_Gurgaon3,mCaffeine D2C,D2C,Intransit,Yes,10,Yes',
  'S2,Kreative,Scrub,50,12.5,HYP_Pune,Hyphen D2C,D2C,SOH,Yes,4,Yes',
  'S3,Pep,Serum,200,40,X,Someone,,Intransit,Yes,3,Yes',
  'S4,Pep,Balm,80,16,Mumbai,Amazon,B2C,SOH,No,50,Yes',
  'S5,Pep,New thing,,,Delhi,DarkStore,DarkStore,SOH,Yes,6,No',
  'S1,Pep,Face Wash,100,20,Mumbai,Amazon,B2C,Intransit,Yes,1.5,Yes',
  'S1,Pep,Face Wash,100,20,gurgaon,GGN Warehouse,GGNMWH,Unsynced,Yes,7,Yes',
)
const brands = parseBrands('SKU Code,Brand,Brand from\r\ns1,mCaffeine,master\r\ns5,Unknown,unknown\r\n')
const roll = dashRollup(B2C, 'b2c', brands)

const wh = (r: Partial<WhSummaryRow> & { wh: string }): WhSummaryRow => ({ units: 0, gmv: 0, cogs: 0, cogsSplit: 0, ...r })
const ch = (r: Partial<QcChannelRow> & { channel: string }): QcChannelRow => ({ sohUnits: 0, intransitUnits: 0, units: 0, gmv: 0, cogs: 0, cogsSplit: 0, unpricedUnits: 0, ...r })

describe('totals = the mail', () => {
  it('B2C: Σ the stored WH table; unsynced apart (= POST_FG b2cPoint)', () => {
    const t = b2cTotals({ whSummary: [wh({ wh: 'A', units: 10, gmv: 100, cogs: 20 }), wh({ wh: 'B', units: 5, gmv: 50, cogs: 10 })], whSummaryUnsynced: [wh({ wh: 'A', units: 7, gmv: 70, cogs: 14 })] })
    expect(t).toEqual({ units: 15, gmv: 150, cogs: 30, unsynced: { units: 7, gmv: 70, cogs: 14 } })
    expect(b2cTotals({ whSummary: [], whSummaryUnsynced: null }).unsynced).toBeNull()
  })

  it('B2B: Σ the stored channel table, total in-transit per layout, unpriced and Manual Check POs', () => {
    const rows = [
      ch({ channel: 'Zepto', layout: 2, units: 100, gmv: 1000, cogs: 200, sohUnits: 40, totalIntransitUnits: 30, unpricedUnits: 2, manualCheckPos: 1, statusUnits: { Working: 10, RTS: 5, Dispatched: 15, 'Working Hold': 4 } }),
      ch({ channel: 'Blinkit', units: 20, gmv: 200, cogs: 40, sohUnits: 12, intransitUnits: 8, statusUnits: { Working: 3, Intransit: 2, 'Manual Check': 1 }, openPoUnits: 6 }),
      ch({ channel: 'Nykaa', units: 9, sohUnits: 5, intransitUnits: 4 }),
    ]
    expect(channelIntransit(rows[0])).toBe(30)
    expect(channelIntransit({ ...rows[0], totalIntransitUnits: undefined })).toBe(30)
    expect(channelIntransit(rows[1])).toBe(5)
    expect(channelIntransit(rows[2])).toBe(4)
    const t = b2bTotals({ channels: rows })
    expect(t).toMatchObject({ units: 129, gmv: 1200, cogs: 240, soh: 57, totalIntransit: 39, intransit: 12, unpriced: 2, manualCheckPos: 1 })
    // flow only when every row is of the flow layout (= POST_FG b2bPoint), so compares with the trend match
    expect(t.flow).toBeNull()
    expect(b2bTotals({ channels: [rows[0]] }).flow).toMatchObject({ Working: 10, 'Working Hold': 4, RTS: 5, Dispatched: 15, 'Manual Check': 0 })
    expect(b2bTotals({ channels: [rows[2]] }).flow).toBeNull()
  })

  it('the group view of the cube = roll.groups; unsynced, no WH row and Consider? = No are not in it', () => {
    const g = cubeBy(roll, 'group', 'units')
    expect(g.map((x) => ({ group: x.key, units: x.units, gmv: x.gmv, cogs: x.cogs }))).toEqual(roll.groups)
    const counted = g.reduce((t, x) => t + x.units, 0)
    expect(counted).toBe(1025) // 1003 + 10 + 4 + 6 + 2: each mail row rounded, as the build
    expect(rowsWhere(roll).every((r) => r.state === 'counted')).toBe(true)
    expect(rowsWhere(roll).reduce((t, r) => t + r.units, 0)).toBe(1024)
    expect(rowsWhere(roll).some((r) => r.stock === 'Unsynced' || r.sku === 'S4' || r.sku === 'S3')).toBe(false)
  })

  it('other dimensions sum the same counted rows, biggest first', () => {
    expect(cubeBy(roll, 'brand', 'units').map((x) => [x.key, x.units])).toEqual([['mCaffeine', 1004], ['Unknown', 20]])
    expect(cubeBy(roll, 'stock', 'units').map((x) => x.key)).toEqual(['SOH', 'Intransit'])
    expect(cubeBy(roll, 'entity', 'gmv')[0]).toMatchObject({ key: 'Pep', units: 1010 })
  })
})

describe('not counted tiles', () => {
  it('B2C: stored unsynced, else Sheet35(2); no WH row, Consider? = No, unpriced from the roll', () => {
    const t = notCountedTiles('b2c', { whSummaryUnsynced: null }, roll)
    expect(t).toEqual([
      { key: 'unsynced', units: 7, gmv: 700 },
      { key: 'not-in-wh', units: 3, gmv: 600 },
      { key: 'not-considered', units: 50, gmv: null },
      { key: 'unpriced', units: 6, gmv: null },
    ])
    expect(notCountedTiles('b2c', { whSummaryUnsynced: [wh({ wh: 'A', units: 9, gmv: 90 })] }, roll)[0]).toEqual({ key: 'unsynced', units: 9, gmv: 90 })
  })

  it('without Sheet35(2) only the stored figures are known', () => {
    expect(notCountedTiles('b2c', { whSummaryUnsynced: null }).map((x) => x.units)).toEqual([null, null, null, null])
    const b = notCountedTiles('b2b', { channels: [ch({ channel: 'Zepto', unpricedUnits: 4 })] })
    expect(b).toEqual([{ key: 'not-in-qc', units: null, gmv: null }, { key: 'not-considered', units: null, gmv: null }, { key: 'unpriced', units: 4, gmv: null }])
    // a roll of the other kind is not used
    expect(notCountedTiles('b2b', { channels: [] }, roll)[0].units).toBeNull()
  })
})

const b2cPoint = (units: number, extra: Partial<DashTrendB2c> = {}): DashTrendB2c => ({ runId: 'r', units, gmv: units * 10, cogs: units * 2, byWh: [], unsyncedUnits: null, issues: {}, ...extra })
const b2bPoint = (units: number): DashTrendB2b => ({ runId: 'q', units, gmv: 0, cogs: 0, soh: 0, totalIntransit: 0, flow: null, byChannel: [], issues: {} })
const trend: DashTrend = {
  from: '2026-11-20', to: '2026-12-16', markers: [],
  days: [
    { day: '2026-11-20', b2c: b2cPoint(1), b2b: null },
    { day: '2026-12-01', b2c: b2cPoint(2), b2b: b2bPoint(20) },
    { day: '2026-12-08', b2c: null, b2b: b2bPoint(30) },
    { day: '2026-12-09', b2c: b2cPoint(4), b2b: null },
    { day: '2026-12-15', b2c: null, b2b: null },
    { day: '2026-12-16', b2c: b2cPoint(5), b2b: b2bPoint(50) },
  ],
}

describe('compareOf', () => {
  it('prev = the newest earlier day with a build of that kind', () => {
    expect(compareOf(trend, 'b2c', '2026-12-16', 'prev')?.day).toBe('2026-12-09')
    expect(compareOf(trend, 'b2b', '2026-12-16', 'prev')?.point.units).toBe(30)
    expect(compareOf(trend, 'b2c', '2026-11-20', 'prev')).toBeNull()
  })

  it('7d / 30d = the newest build on or before day - N; null outside the trend', () => {
    expect(compareOf(trend, 'b2c', '2026-12-16', '7d')?.day).toBe('2026-12-09')
    expect(compareOf(trend, 'b2b', '2026-12-16', '7d')?.day).toBe('2026-12-08')
    expect(compareOf(trend, 'b2c', '2026-12-15', '7d')?.day).toBe('2026-12-01')
    expect(compareOf(trend, 'b2c', '2026-12-16', '30d')).toBeNull()
    expect(compareOf(trend, 'b2c', '2026-12-20', '30d')?.day).toBe('2026-11-20')
    expect(compareOf(undefined, 'b2c', '2026-12-16', 'prev')).toBeNull()
  })
})

describe('SKU sums', () => {
  it('skuGroup = the mail row of a SKU row', () => {
    expect(skuGroup({ channelType: 'D2C', location: 'mCaff_Gurgaon3' }, 'b2c')).toBe('D2C WH - Delhivery GGN')
    expect(skuGroup({ channelType: '', location: 'X' }, 'b2c')).toBe('')
    expect(skuGroup({ channelType: 'Zepto', location: 'Mumbai' }, 'b2b')).toBe('Zepto')
    expect(skuGroup({ channelType: 'Other', location: 'Mumbai' }, 'b2b')).toBe('')
  })

  it('bySku / byLocation / byStock of the counted rows of a mail row', () => {
    const ggn = rowsWhere(roll, { dim: 'group', key: 'MWH - Delhivery GGN' })
    expect(bySku(ggn)).toEqual([{ sku: 'S1', name: 'Face Wash', brand: 'mCaffeine', places: 2, units: 1002.5, gmv: 100250, cogs: 20050 }])
    const all = bySku(rowsWhere(roll))
    expect(all.map((s) => s.sku)).toEqual(['S1', 'S2', 'S5'])
    expect(all[0]).toMatchObject({ units: 1004, places: 3 })
    expect(byLocation(rowsWhere(roll, { dim: 'brand', key: 'Unknown' })).map((l) => [l.key, l.units, l.skus])).toEqual([['mCaff_Gurgaon3', 10, 1], ['Delhi', 6, 1], ['HYP_Pune', 4, 1]])
    expect(byStock(rowsWhere(roll)).map((s) => [s.key, s.units])).toEqual([['SOH', 1012.5], ['Intransit', 11.5]])
  })
})

describe('topSlices, movers, issueGrowth', () => {
  it('top n + Other (k); no Other when the rest is 0', () => {
    const items = [{ key: 'a', value: 5 }, { key: 'b', value: 50 }, { key: 'c', value: 1 }, { key: 'd', value: 2 }, { key: 'e', value: 0 }]
    expect(topSlices(items, 2)).toEqual([
      { key: 'b', label: 'b', value: 50 }, { key: 'a', label: 'a', value: 5 }, { key: '__other', label: 'Other (2)', value: 3, other: true },
    ])
    expect(topSlices(items, 4).some((s) => s.other)).toBe(false)
  })

  it('movers: risers and fallers, a missing key counts as 0', () => {
    const m = movers([{ key: 'A', value: 10 }, { key: 'B', value: 3 }, { key: 'N', value: 4 }], [{ key: 'A', value: 4 }, { key: 'B', value: 9 }, { key: 'G', value: 2 }], 5)
    expect(m.risers.map((x) => [x.key, x.change, x.pct])).toEqual([['A', 6, 150], ['N', 4, null]])
    expect(m.fallers.map((x) => [x.key, x.change])).toEqual([['B', -6], ['G', -2]])
    expect(movers([{ key: 'A', value: 1 }], [], 0).risers).toEqual([])
  })

  it('issueGrowth: sheets with more rows than before, biggest first', () => {
    expect(issueGrowth({ X: 5, Y: 2, Z: 9 }, { X: 1, Y: 4 }).map((g) => [g.key, g.change])).toEqual([['Z', 9], ['X', 4]])
    expect(issueGrowth({ X: 5 }, null)).toEqual([])
    expect(issueGrowth({ X: 5, 'Sheet35(2)': 900 }, { X: 1 }, ['X']).map((g) => g.key)).toEqual(['X'])
  })

  it('issueShrank: sheets with fewer rows (gone = 0), biggest drop first', () => {
    expect(issueShrank({ X: 5, Y: 2 }, { X: 1, Y: 4, W: 6 }).map((g) => [g.key, g.change])).toEqual([['W', -6], ['Y', -2]])
    expect(issueShrank(null, { X: 1 })).toEqual([])
  })
})

describe('in transit = the same stages for B2C and B2B', () => {
  it('bucketOf: SOH on hand, Unallocated apart, every other stock type (B2C Intransit, B2B stages) in transit', () => {
    expect(['SOH', 'Intransit', 'Working Hold', 'Dispatched', 'Manual Check', 'Unallocated (Uniware)'].map(bucketOf))
      .toEqual(['soh', 'intransit', 'intransit', 'intransit', 'intransit', 'unallocated'])
  })

  it('rollSplit / splitOf of the counted rows', () => {
    expect(rollSplit(roll, 'units')).toEqual({ soh: 1012.5, intransit: 11.5, unallocated: 0 })
    const g = splitOf(roll.cube, (c) => c.group, 'units')
    expect(g.get('B2C (Amazon/FK/Myntra)')).toEqual({ soh: 0, intransit: 1.5, unallocated: 0 })
    const b = dashRollup(csv('Split2 SKU,Channel type,Final Location,Stock Type,Consider?,Final Units',
      'A,Zepto,X,SOH,Yes,5', 'A,Zepto,X,Working Hold,Yes,2', 'A,Zepto,X,Intransit,Yes,3', 'A,Zepto,X,Unallocated (Uniware),Yes,4', 'A,Zepto,X,Odd,Yes,1'), 'b2b')
    expect(rollSplit(b, 'units')).toEqual({ soh: 5, intransit: 6, unallocated: 4 })
  })

  it('b2cStages: the five stages from Summary_Dashboard; PO Created and the mail total apart', () => {
    const s = b2cStages([
      { 'Final Status': 'PO Created', 'Total Units': 7 }, { 'Final Status': 'Working', 'Total Units': 10 }, { 'Final Status': 'Intransit', 'Total Units': '20' },
      { 'Final Status': 'Manual Check', 'Total Units': 3 }, { 'Final Status': 'GRN Done', 'Total Units': 99 }, { 'Final Status': 'TOTAL INTRANSIT', 'Total Units': 40 },
    ])
    expect(s).toEqual({ stages: { Working: 10, 'Working Hold': 0, RTS: 0, Dispatched: 20, 'Manual Check': 3 }, total: 33, poCreated: 7, mailTotal: 40 })
    expect(b2cStages([])).toBeNull()
  })

  it('b2bStages / b2b in transit / trend point: every PO stage, Unallocated apart', () => {
    const rows = [
      ch({ channel: 'Zepto', layout: 2, sohUnits: 40, intransitUnits: 34, statusUnits: { Working: 10, 'Working Hold': 4, RTS: 5, Dispatched: 15, 'Unallocated (Uniware)': 6 } }),
      ch({ channel: 'Blinkit', sohUnits: 12, intransitUnits: 6, statusUnits: { Working: 3, Intransit: 2, 'Manual Check': 1 }, openPoUnits: 6 }),
    ]
    expect(b2bStages(rows)).toEqual({ stages: { Working: 13, 'Working Hold': 4, RTS: 5, Dispatched: 17, 'Manual Check': 1 }, total: 40, unallocated: 12 })
    expect(b2bStages([...rows, ch({ channel: 'Nykaa' })])).toBeNull()
    expect(pointInTransit({ flow: { Working: 1, 'Working Hold': 2, RTS: 3, Dispatched: 4, 'Manual Check': 5, 'Unallocated (Uniware)': 9 }, units: 0, soh: 0 })).toBe(15)
    expect(pointInTransit({ flow: null, units: 30, soh: 12 })).toBe(18)
    const bal = channelBalance(rows)
    expect(bal[0]).toMatchObject({ key: 'Zepto', soh: 40, intransit: 34, workingHold: 4, manualCheck: 0 })
    expect(bal[0].itShare).toBeCloseTo(34 / 74)
    expect(channelBalance([ch({ channel: 'Nykaa' })])[0]).toMatchObject({ itShare: null, workingHold: null })
  })
})

describe('insights', () => {
  it('sparkUpTo: only days on or before the shown day, the last n numbers', () => {
    expect(sparkUpTo(trend.days, '2026-12-09', (d) => d.b2c?.units, 2)).toEqual([2, 4])
    expect(sparkUpTo(trend.days, undefined, (d) => d.b2b?.units, 5)).toEqual([20, 30, 50])
  })

  it('concentration: top N and top share of SKUs', () => {
    const c = concentration([50, 30, 10, 5, 5, 0, -2], 2, 0.2)
    expect(c).toMatchObject({ count: 5, total: 100, topN: 2, topNShare: 0.8, topPctCount: 1, topPctShare: 0.5 })
    expect(concentration([0], 10, 0.2)).toBeNull()
  })

  it('seriesMoves: first vs last build of the window, rises and falls, sharpest first', () => {
    const pts = [
      { day: '2026-12-01', rows: [{ key: 'Zepto', value: 100 }] },
      { day: '2026-12-10', rows: [{ key: 'Zepto', value: 2100 }, { key: 'Nykaa', value: 50 }] },
      { day: '2026-12-12', rows: [{ key: 'Zepto', value: 3000 }, { key: 'Nykaa', value: 40 }] },
      { day: '2026-12-13', rows: [{ key: 'Zepto', value: 2900 }, { key: 'Nykaa', value: 50 }, { key: 'New', value: 5 }] },
      { day: '2026-12-16', rows: [{ key: 'Zepto', value: 4300 }, { key: 'Nykaa', value: 50 }, { key: 'New', value: 5 }] },
    ]
    const m = seriesMoves(pts, '2026-12-16', 7)
    expect(m.map((x) => x.key)).toEqual(['New', 'Zepto'])
    expect(m[1]).toMatchObject({ first: 2100, last: 4300, change: 2200, ups: 2, downs: 1, steps: 3 })
    expect(seriesMoves(pts, '2026-12-01', 7)).toEqual([])
  })

  it('perUnit: GMV per unit and margin', () => {
    expect(perUnit({ units: 10, gmv: 1000, cogs: 250 })).toEqual({ gmvPerUnit: 100, margin: 0.75 })
    expect(perUnit({ units: 0, gmv: 0, cogs: 0 })).toEqual({ gmvPerUnit: null, margin: null })
  })

  it('oddLines: negative units, COGS above MRP, far above the SKU median', () => {
    const r = (sku: string, units: number, gmv = units * 10, cogs = units * 2) => ({ ...rowsWhere(roll)[0], sku, location: `${sku}${units}`, units, gmv, cogs })
    const odd = oddLines([r('A', 1), r('A', 2), r('A', 3), r('A', 500), r('B', -4), r('C', 5, 50, 60)], 10, 3)
    expect(odd.map((o) => [o.row.sku, o.why])).toEqual([['A', 'far-above'], ['C', 'cogs-over-mrp'], ['B', 'negative']])
    expect(odd[0].median).toBe(2.5)
  })

  it('freshnessByChannel: per channel age, missing, portal status and warnings', () => {
    const f = freshnessByChannel({
      inputsUsed: [
        { name: 'Zepto_SOH.csv', from: 'earlier', day: '2026-12-13', at: null }, { name: 'Zepto_GRN.csv', from: 'date', day: '2026-12-16', at: null },
        { name: 'Nykaa_SOH.csv', from: 'missing', day: null, at: null }, { name: 'PEPIMS', from: 'pepims', day: '2026-12-16', at: null },
      ],
      portals: [{ portal: 'zepto', report: 'soh', status: 'failed' }],
      warnings: ['Zepto file is old', 'something else'],
    }, '2026-12-16', ['Zepto', 'Nykaa', 'Blinkit'])
    expect(f.map((x) => [x.key, x.oldest, x.missing, x.portals.length, x.warnings])).toEqual([['Zepto', 3, 0, 1, 1], ['Nykaa', null, 1, 0, 0], ['Shared', 0, 0, 0, 0]])
  })

  it('missingBuilds: days of the window with no build, from the first build on', () => {
    expect(missingBuilds(trend.days, 'b2b', '2026-12-05', '2026-12-10')).toEqual(['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-09', '2026-12-10'])
    expect(missingBuilds(trend.days, 'b2b', '2026-11-01', '2026-12-01')).toEqual([])
  })
})
