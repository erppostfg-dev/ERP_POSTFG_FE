import { describe, expect, it } from 'vitest'
import type { PoReviewItem } from '../api/poReview'
import { mergeReviewRows } from './useReviewList'

const po = (uploadId: string, poNumber = `PO-${uploadId}`) => ({ uploadId, poNumber }) as PoReviewItem

describe('mergeReviewRows (live changes merged into the loaded list)', () => {
  const rows = [po('3'), po('2'), po('1')]

  it('replaces changed rows in place, drops removed ones, keeps the rest', () => {
    const out = mergeReviewRows(rows, [po('2', 'CHANGED')], ['1'], true)
    expect(out.map((r) => [r.uploadId, r.poNumber])).toEqual([['3', 'PO-3'], ['2', 'CHANGED']])
  })

  it('new rows go on top for newest-first lists, at the bottom for oldest-first (In Review)', () => {
    expect(mergeReviewRows(rows, [po('4')], [], true).map((r) => r.uploadId)).toEqual(['4', '3', '2', '1'])
    expect(mergeReviewRows(rows, [po('4')], [], false).map((r) => r.uploadId)).toEqual(['3', '2', '1', '4'])
  })

  it('nothing changed = the same rows', () => {
    expect(mergeReviewRows(rows, [], [], true)).toEqual(rows)
  })
})
