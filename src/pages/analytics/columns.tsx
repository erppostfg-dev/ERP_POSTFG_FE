import type { Measures } from '../../api/analytics'
import { change, Col } from './format'
import { Change } from './shared'

export const measureCols = <T extends Measures & { prev?: Measures | null }>(withChange: boolean): Col<T>[] => [
  { label: 'POs', get: (r) => r.pos, kind: 'num' },
  { label: 'Qty', get: (r) => r.qty, kind: 'num' },
  { label: 'PO value', get: (r) => r.poValue, kind: 'money' },
  { label: 'GMV', get: (r) => r.gmv, kind: 'money' },
  ...(withChange ? [{
    label: 'PO value vs last month',
    get: (r: T) => change(r.poValue, r.prev?.poValue) ?? Number.POSITIVE_INFINITY,
    kind: 'num' as const,
    render: (r: T) => <Change p={change(r.poValue, r.prev?.poValue)} />,
  }] : []),
]

