import { describe, expect, it } from 'vitest'
import { missingNavPages, namedNavGroups } from '../navNames'
import { NAV_GROUPS, PATHS } from '../../constants/pages'

/* Page names from the backend (2026-12-02): a rename there shows in the sidebar; a page it lacks is named for developers. */
describe('page names from the backend', () => {
  it('the sidebar takes the backend name, its own label only when the backend has none', () => {
    const names = new Map<string, string>([[PATHS.AMAZON_INBOUND, 'Channel Pulls (new name)'], [PATHS.MASTERS, 'All Masters']])
    const groups = namedNavGroups((path, fallback) => names.get(path) ?? fallback)
    const ops = groups.find((g) => g.key === PATHS.OPERATIONS)!
    expect(ops.items.find((it) => it.path === PATHS.AMAZON_INBOUND)?.label).toBe('Channel Pulls (new name)')
    expect(ops.items.find((it) => it.path === PATHS.PO_REVIEW)?.label).toBe('PO Processing & Review')
    expect(groups.find((g) => g.key === PATHS.MASTERS)?.label).toBe('All Masters')
    expect(groups.map((g) => g.items.map((it) => it.path))).toEqual(NAV_GROUPS.map((g) => g.items.map((it) => it.path)))
  })

  it('names the sidebar pages the backend does not know (a page item, or a group without pages)', () => {
    const every = NAV_GROUPS.flatMap((g) => (g.items.length ? g.items.map((it) => it.path) : [g.key]))
    expect(missingNavPages(every)).toEqual([])
    expect(missingNavPages(every.filter((p) => p !== PATHS.D2C_TRANSFERS && p !== PATHS.APPROVALS))).toEqual(['D2C Internal Transfers', 'Approvals'])
  })
})
