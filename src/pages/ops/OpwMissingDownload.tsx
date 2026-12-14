import { useState } from 'react'
import { Download } from 'lucide-react'
import { getOpwOptions, listOpwMaster, listOpwOpenPos, type OpwRow } from '../../api/poWorking'
import { Button } from '../../components/ui'
import { OPW_MASTER, OPW_MISSING_TEXT as T } from '../../constants/poWorking'
import { downloadExcel } from '../../lib/excelExport'
import { errorText } from '../../lib/friendlyError'

/*
 * "What's still missing" (2026-12-09, user: build what we can without anyone's data): ONE Excel for the teams with
 * every empty rule / master value the app plans around today, from the live masters + open POs. Read only: it saves
 * nothing; the teams fill it and it goes back through each tab's Bulk upload. First sheet = our assumptions (user rule).
 */

const s = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? `${v}` : v === null || v === undefined ? '' : JSON.stringify(v))
const yesNo = (v: unknown) => (v === null || v === undefined || v === '' ? '' : v === true || v === 1 || v === '1' ? 'Yes' : 'No')

export function OpwMissingDownload() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const download = async () => {
    setBusy(true); setError('')
    try {
      const [options, rules, whs, pairs, open] = await Promise.all([
        getOpwOptions(), listOpwMaster(OPW_MASTER.CHANNEL_RULES), listOpwMaster(OPW_MASTER.WAREHOUSES), listOpwMaster(OPW_MASTER.TRANSFER_DAYS), listOpwOpenPos(),
      ])
      const openBy = new Map<string, number>()
      for (const p of open.rows) openBy.set(p.channel, (openBy.get(p.channel) ?? 0) + 1)
      const mothers = open.warehouses.filter((w) => w.isMother).map((w) => w.code).sort()

      // 1 channel rules with an empty rule (channels with open POs first)
      const ruleRows = rules
        .filter((r) => !r.poType || r.priority === null || r.partialAllowed === null)
        .map((r): [OpwRow, number] => [r, openBy.get(s(r.channel)) ?? 0])
        .sort((a, b) => b[1] - a[1] || s(a[0].channel).localeCompare(s(b[0].channel)))
        .map(([r, n]) => [s(r.channel), n, s(r.poType), s(r.priority), yesNo(r.partialAllowed), s(r.closingTatDays)])

      // 2 mother warehouses: packing capacity + putaway days
      const whBy = new Map(whs.map((w) => [s(w.warehouse), w]))
      const whRows = mothers.map((code) => { const w = whBy.get(code); return [code, s(w?.packingTables), s(w?.unitsPerTableDay), s(w?.putawayDays)] })
        .filter((r) => r.slice(1).some((v) => v === ''))

      // 3 transfer days: every mother -> mother pair not set (a pair not set = the 2-day setting)
      const set = new Set(pairs.filter((p) => p.isActive !== false && p.days !== null).map((p) => `${s(p.fromWarehouse)}|${s(p.toWarehouse)}`))
      const pairRows = mothers.flatMap((a) => mothers.filter((b) => b !== a && !set.has(`${a}|${b}`)).map((b) => [a, b, '']))

      // 4 places with no rate city (no lane = no transit days for their POs)
      const placeRows = options.citiesWithoutRateCity.map((c) => [c.city, c.locations, ''])

      // 5 POs missing their own data
      const poRows = open.rows
        .filter((p) => !p.poType || !p.deadline || (p.isMother && !p.laneMode))
        .map((p) => [p.poNumber, p.channel, s(p.warehouse), s(p.location), s(p.city), s(p.pincode),
          [!p.poType && T.NO_PO_TYPE, !p.deadline && T.NO_DEADLINE, p.isMother && !p.laneMode && T.NO_LANE].filter(Boolean).join(', ')])

      await downloadExcel(`open_po_working_still_missing_${new Date().toISOString().slice(0, 10)}`, [
        { name: T.SHEET_ASSUMPTIONS, header: ['#', 'Assumption', 'Correct? (Yes / your value)'], rows: T.ASSUMPTIONS.map((a, i) => [i + 1, a, '']) },
        { name: T.SHEET_RULES, header: ['Channel', 'Open POs', 'PO type', 'Priority (1 = first)', 'Partial dispatch allowed', 'Closing TAT (days)'], rows: ruleRows,
          lists: [{ col: 2, values: options.poTypes }, { col: 4, values: ['Yes', 'No'] }] },
        { name: T.SHEET_WAREHOUSES, header: ['Mother warehouse', 'Packing tables', 'Units per table per day', 'Putaway days'], rows: whRows },
        { name: T.SHEET_TRANSFER, header: ['From (mother warehouse)', 'To warehouse', 'Transfer days'], rows: pairRows },
        { name: T.SHEET_PLACES, header: ['City (as on the channel locations)', 'Locations', 'Rate city'], rows: placeRows, lists: [{ col: 2, values: options.rateCities }] },
        { name: T.SHEET_POS, header: ['PO number', 'Channel', 'Warehouse', 'Delivery location', 'City', 'Pincode', 'Missing'], rows: poRows },
      ])
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button icon={<Download className="size-4" />} disabled={busy} onClick={() => void download()}>{busy ? T.BUSY : T.BUTTON}</Button>
      <span className="text-[11.5px] text-ink-600">{T.HELP}</span>
      {error && <span className="text-[11.5px] text-crit">{error}</span>}
    </div>
  )
}
