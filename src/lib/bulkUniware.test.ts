import { describe, expect, it } from 'vitest'
import type { BulkOrderFull } from '../api/bulkOrders'
import { uniwareBusy } from './bulkUniware'

const order = (statuses: (string | null)[]) => ({
  uniware: { createEnabled: true, items: statuses.map((s, i) => ({ uploadId: String(i), receiverNo: i + 1, poNumber: null, uploadedAt: null, create: s ? { status: s, error: null, finishedAt: null } : null })) },
}) as unknown as BulkOrderFull

describe('uniwareBusy', () => {
  it('true while any sale order is queued or being created; false otherwise or without the team view', () => {
    expect(uniwareBusy(order(['created', 'queued']))).toBe(true)
    expect(uniwareBusy(order(['creating']))).toBe(true)
    expect(uniwareBusy(order(['created', 'failed', null]))).toBe(false)
    expect(uniwareBusy({} as BulkOrderFull)).toBe(false)
    expect(uniwareBusy(undefined)).toBe(false)
  })
})
