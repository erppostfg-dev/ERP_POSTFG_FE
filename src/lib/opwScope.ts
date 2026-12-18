import { PATHS } from '../constants/pages'
import { useUrlParam } from './urlState'

/*
 * Open PO Working rollout 3 (2026-12-16): the warehouses and channels picked on the chip rows, kept in the address
 * (?wh=GGN_WAREHOUSE~MUM_WAREHOUSE2&ch=Blinkit) so they stay when a PO is opened, on refresh, on Back, and across the
 * page's tabs (step D: the SKU short tab reads the same warehouses). Empty = All. A PO with no warehouse / channel is
 * picked with NONE.
 */
const OPW_SCOPE = { WAREHOUSE: 'wh', CHANNEL: 'ch', SEP: '~', NONE: '(none)' } as const

const split = (v: string) => (v ? v.split(OPW_SCOPE.SEP).map((x) => (x === OPW_SCOPE.NONE ? '' : x)) : [])
const join = (v: string[]) => v.map((x) => (x === '' ? OPW_SCOPE.NONE : x)).join(OPW_SCOPE.SEP)

export function useOpwScope() {
  const [wh, setWh] = useUrlParam<string>(PATHS.PO_WORKING, OPW_SCOPE.WAREHOUSE, () => true, '')
  const [ch, setCh] = useUrlParam<string>(PATHS.PO_WORKING, OPW_SCOPE.CHANNEL, () => true, '')
  return {
    warehouses: split(wh), setWarehouses: (v: string[]) => setWh(join(v)),
    channels: split(ch), setChannels: (v: string[]) => setCh(join(v)),
  }
}

/** Does a value pass a picked list (empty = all)? */
export const inScope = (picked: string[], value: string | null | undefined) => !picked.length || picked.includes(value ?? '')
