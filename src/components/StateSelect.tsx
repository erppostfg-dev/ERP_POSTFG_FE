import { useQuery } from '@tanstack/react-query'
import { listBulkStates } from '../api/bulkOrders'
import { BULK_TEXT } from '../constants/bulkOrders'

/*
 * State of an address = a dropdown (2026-12-08, user; MKT-2026-0160 had "Noida" typed as the state and Uniware refused
 * the sale order). The 36 states come from GET /bulk-orders/states (the server checks the same list). A known pincode
 * still fills it by itself (lib/pincodeFill). A saved value that is not a state shows as "(not a state)" so it can be
 * fixed; the list not loading = the old text box (never blocks typing).
 */
export function StateSelect({ value, onChange, onBlur, className, title }: {
  value: string
  onChange: (state: string) => void
  onBlur?: () => void
  className?: string
  title?: string
}) {
  const states = useQuery({ queryKey: ['bulk', 'states'], queryFn: listBulkStates, staleTime: Infinity, retry: 2 })
  if (states.isError) {
    return <input className={className} title={title} placeholder={BULK_TEXT.STATE} value={value} onBlur={onBlur} onChange={(e) => onChange(e.target.value)} />
  }
  const list = states.data ?? []
  const typed = value.trim()
  const match = list.find((s) => s.toLowerCase() === typed.toLowerCase())
  return (
    <select className={className} title={title} value={match ?? typed} onBlur={onBlur} onChange={(e) => onChange(e.target.value)}>
      <option value="">{BULK_TEXT.STATE_PICK}</option>
      {typed && !match && list.length > 0 && <option value={typed}>{`${typed} ${BULK_TEXT.STATE_NOT_LISTED}`}</option>}
      {list.map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  )
}
