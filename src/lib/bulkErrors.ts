/*
 * Server problems of a bulk order in people's words (2026-11-30, user: "show the proper error, user readable, not the coder /
 * dev readable"). The server answers VALIDATION_FAILED with details { field, message } where field is a request path
 * ("receivers[1].lines[0].qty", "address.pincode") and message starts with it ("receivers[1].lines[0].qty must be a whole
 * number from 1 to 100000"). Here: "Receiver 2 · Line 1 · Quantity: a whole number from 1 to 100000".
 */

/** Request field names (BULK_BODY on the server) -> what the form calls them. */
const LABEL: Record<string, string> = {
  type: 'Order type', brand: 'Brand', orderedBy: 'Ordered by', receiverName: 'Receiver name', receiverPhone: 'Receiver phone',
  neededBy: 'Needed by', mode: 'Order mode', priority: 'Priority', note: 'Special instructions', fastTrackRemarks: 'Why urgent',
  purpose: 'Purpose', remark: 'Reason for the change', lines: 'Items', receivers: 'Receivers', locationId: 'Saved address',
  saveLocationAs: 'Save address as', address: 'Address', line: 'Address', city: 'City', state: 'State', pincode: 'Pincode',
  pepCode: 'SKU', qty: 'Quantity', discountPct: 'Discount %', customerId: 'Customer', institutionName: 'Institution name',
  gstin: 'GSTIN', contactEmail: 'Contact email', billingAddress: 'Billing address', billingSameAsDelivery: 'Billing same as delivery',
}

/** "receivers[1].lines[0].qty" -> "Receiver 2 · Line 1 · Quantity"; unknown names stay as they are. */
export const fieldLabel = (path: string): string => {
  const parts: string[] = []
  let billing = false
  for (const seg of path.split('.')) {
    const m = /^(\w+)\[(\d+)\]$/.exec(seg)
    if (m) {
      const n = Number(m[2]) + 1
      parts.push(m[1] === 'receivers' ? `Receiver ${n}` : m[1] === 'lines' ? `Line ${n}` : `${LABEL[m[1]] ?? m[1]} ${n}`)
      continue
    }
    if (seg === 'billingAddress') { billing = true; continue }
    if (seg === 'address') continue // its line / city / ... say it
    const label = LABEL[seg] ?? seg
    parts.push(billing && seg !== 'billingAddress' ? `Billing ${label.toLowerCase()}` : label)
  }
  return parts.join(' · ') || path
}

/** The server's "must be ..." wording -> what to do. */
const reason = (rest: string): string => {
  const r = rest.trim()
  if (/^is required$/i.test(r)) return 'please fill this in'
  if (/^must be text$/i.test(r)) return 'please type text here'
  if (/^must be a list$/i.test(r)) return 'please add at least one'
  if (/^must be a date as YYYY-MM-DD$/i.test(r)) return 'please pick a date'
  let m = /^must be one of: (.+)$/i.exec(r)
  if (m) return `pick one of: ${m[1]}`
  m = /^must be at most (\d+) characters$/i.exec(r)
  if (m) return `too long: at most ${m[1]} characters`
  m = /^must be (.+)$/i.exec(r)
  if (m) return `should be ${m[1]}`
  return r
}

/** One server problem as a person reads it. A message not about a field (e.g. "X is not on the SKU list") stays. */
export const readableProblem = (d: { field?: string | null; message?: string | null }): string => {
  const field = (d.field ?? '').trim()
  const msg = (d.message ?? '').trim()
  if (!field) return msg
  const label = fieldLabel(field)
  // the message repeats the path first ("lines[0].qty must be ..."), or "field: ..." (some checks)
  if (msg.startsWith(`${field}:`)) return `${label}: ${msg.slice(field.length + 1).trim()}`
  if (msg.startsWith(field)) return `${label}: ${reason(msg.slice(field.length))}`
  return `${label}: ${msg}`
}

/** Every problem of a refused request, readable, each once. */
export const readableProblems = (details: unknown): string[] =>
  Array.isArray(details)
    ? [...new Set((details as { field?: string; message?: string }[]).map(readableProblem).filter(Boolean))]
    : []
