import { useMemo, useState } from 'react'
import { Badge, Td, Th } from '../../../../components/ui'
import { DASH_TEXT, type DashScope } from '../../../../constants/intransit'
import type { DashKind, DashRollup, DashSkuRow } from '../../../../lib/sheet35'
import { n, rs, total } from './format'
import { Block, Note, SheetNote } from './parts'
import type { Dashboard } from './useDashboard'

/*
 * SKU drill (2026-12-13, plan v2 Phase 2 / 3): find a SKU in the shown builds' Sheet35(2) and see it by location,
 * channel, stock type and entity, with units (Final Units only), GMV, COGS, brand and where the brand came from (SKU
 * master / guessed from the code / unknown). B2B: the Open PO Qty is a memo column (its units are the Unallocated rows).
 * Under it: the SKUs whose brand is unknown and those not in the Sheet35 master, to fix.
 */

const MAX_ROWS = 300
const MAX_LIST = 60

type Row = DashSkuRow & { kind: DashKind }

/** SKUs of the counted rows, summed: those whose brand is unknown / not in the Sheet35 master. */
function skuList(rolls: DashRollup[], keep: (r: DashSkuRow) => boolean): { sku: string; name: string; units: number }[] {
  const by = new Map<string, { sku: string; name: string; units: number }>()
  for (const roll of rolls) for (const r of roll.skus) {
    if (r.state !== 'counted' || !keep(r)) continue
    const e = by.get(r.sku) ?? { sku: r.sku, name: r.name, units: 0 }
    e.units += r.units
    by.set(r.sku, e)
  }
  return [...by.values()].sort((a, b) => b.units - a.units)
}

function SkuList({ title, sub, list }: { title: string; sub: string; list: { sku: string; name: string; units: number }[] }) {
  return (
    <Block title={`${title} (${list.length})`} sub={sub}>
      {!list.length ? <div className="text-[12.5px] text-ink-600">None.</div> : (
        <div className="max-h-72 overflow-auto">
          <table className="w-full">
            <thead className="sticky top-0 bg-surface"><tr><Th>SKU</Th><Th>Name</Th><Th right>Units</Th></tr></thead>
            <tbody>
              {list.slice(0, MAX_LIST).map((r) => (
                <tr key={r.sku} className="border-t border-line"><Td mono>{r.sku}</Td><Td className="max-w-72 truncate">{r.name}</Td><Td right mono>{n(r.units)}</Td></tr>
              ))}
            </tbody>
          </table>
          {list.length > MAX_LIST && <div className="mt-1 text-[11.5px] text-ink-400">{DASH_TEXT.SKU_MANY(list.length, MAX_LIST)}</div>}
        </div>
      )}
    </Block>
  )
}

export default function SkuDrill({ scope, dash }: { scope: DashScope; dash: Dashboard }) {
  const [q, setQ] = useState('')
  const rolls = useMemo(() => [
    ...(scope !== 'b2b' && dash.b2cRoll.data ? [dash.b2cRoll.data] : []),
    ...(scope !== 'b2c' && dash.b2bRoll.data ? [dash.b2bRoll.data] : []),
  ], [scope, dash.b2cRoll.data, dash.b2bRoll.data])
  const term = q.trim().toLowerCase()
  const matches = useMemo<Row[]>(() => {
    if (term.length < 2) return []
    const out: Row[] = []
    for (const roll of rolls) for (const r of roll.skus) {
      if (r.sku.toLowerCase().includes(term) || r.name.toLowerCase().includes(term)) out.push({ ...r, kind: roll.kind })
    }
    return out.sort((a, b) => a.sku.localeCompare(b.sku) || a.kind.localeCompare(b.kind) || b.units - a.units)
  }, [rolls, term])
  const shown = matches.slice(0, MAX_ROWS)
  const counted = matches.filter((r) => r.state === 'counted')
  const hasBrand = rolls.some((r) => r.hasBrand)
  const hasOpenPo = rolls.some((r) => r.kind === 'b2b' && r.hasOpenPo)
  const unknown = useMemo(() => (hasBrand ? skuList(rolls, (r) => r.brandFrom === 'unknown') : []), [rolls, hasBrand])
  const notInMaster = useMemo(() => skuList(rolls, (r) => r.notInMaster), [rolls])
  const day = dash.day.data

  return (
    <div className="space-y-4">
      <Block title="SKU drill" sub={DASH_TEXT.UNITS_NOTE}
        right={<input value={q} onChange={(e) => setQ(e.target.value)} placeholder={DASH_TEXT.SKU_FIND} className="w-72 rounded-md border border-line bg-canvas px-2.5 py-1.5 text-xs outline-none focus:border-primary" />}>
        {scope !== 'b2b' && day?.b2c.shown && <SheetNote roll={dash.b2cRoll} available={!!dash.b2cSheet || dash.snap.isPending} unavailable={`B2C: ${DASH_TEXT.NO_SHEET}`} />}
        {scope !== 'b2c' && day?.b2b.shown && !dash.b2bSheet && <Note>B2B: {DASH_TEXT.B2B_TOTALS_ONLY}</Note>}
        {scope !== 'b2c' && dash.b2bSheet && <SheetNote roll={dash.b2bRoll} available unavailable="" />}
        {dash.brands.isError && <Note>{DASH_TEXT.NO_BRANDS}</Note>}
        {term.length < 2 ? <div className="text-[12.5px] text-ink-600">{DASH_TEXT.SKU_HINT}</div>
          : !matches.length ? <Note>{DASH_TEXT.SKU_NONE}</Note> : (
            <>
              {matches.length > MAX_ROWS && <div className="text-[11.5px] text-ink-400">{DASH_TEXT.SKU_MANY(matches.length, MAX_ROWS)}</div>}
              <div className="max-h-[32rem] overflow-auto">
                <table className="w-full">
                  <thead className="sticky top-0 bg-surface">
                    <tr>
                      <Th>Report</Th><Th>SKU</Th><Th>Name</Th><Th>Location</Th><Th>Channel</Th><Th>Channel type</Th><Th>Stock type</Th><Th>Entity</Th>
                      <Th right>Units</Th><Th right>GMV</Th><Th right>COGS</Th>{hasOpenPo && <Th right>Open PO Qty (memo)</Th>}
                      {hasBrand && <><Th>Brand</Th><Th>Brand from</Th></>}<Th>Counted</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r, i) => (
                      <tr key={`${r.kind}${r.sku}${r.location}${r.channel}${r.channelType}${r.stock}${r.entity}${r.state}${i}`} className={`border-t border-line ${r.state === 'counted' ? '' : 'text-ink-400'}`}>
                        <Td>{r.kind.toUpperCase()}</Td>
                        <Td mono>{r.sku}</Td>
                        <Td className="max-w-56 truncate">{r.name}{r.notInMaster && <span className="ml-1"><Badge tone="warn">not in master</Badge></span>}</Td>
                        <Td>{r.location}</Td><Td>{r.channel}</Td><Td>{r.channelType}</Td><Td>{r.stock}</Td><Td>{r.entity}</Td>
                        <Td right mono>{n(r.units)}</Td><Td right mono>{rs(r.gmv)}</Td><Td right mono>{rs(r.cogs)}</Td>
                        {hasOpenPo && <Td right mono className="text-ink-400">{r.kind === 'b2b' ? n(r.openPo) : ''}</Td>}
                        {hasBrand && <><Td>{r.brand}</Td><Td>{r.brandFrom}</Td></>}
                        <Td>{DASH_TEXT.ROW_STATE[r.state] ?? r.state}</Td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-line font-semibold">
                      <Td>Counted</Td><Td>{''}</Td><Td>{''}</Td><Td>{''}</Td><Td>{''}</Td><Td>{''}</Td><Td>{''}</Td><Td>{''}</Td>
                      <Td right mono>{n(total(counted, (r) => r.units))}</Td><Td right mono>{rs(total(counted, (r) => r.gmv))}</Td><Td right mono>{rs(total(counted, (r) => r.cogs))}</Td>
                      {hasOpenPo && <Td>{''}</Td>}{hasBrand && <><Td>{''}</Td><Td>{''}</Td></>}<Td>{''}</Td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
      </Block>
      {rolls.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {hasBrand && <SkuList title={DASH_TEXT.UNKNOWN_BRANDS} sub={DASH_TEXT.UNKNOWN_BRANDS_SUB} list={unknown} />}
          <SkuList title={DASH_TEXT.NOT_IN_MASTER} sub={DASH_TEXT.NOT_IN_MASTER_SUB} list={notInMaster} />
        </div>
      )}
    </div>
  )
}
