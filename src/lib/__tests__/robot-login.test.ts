import { describe, expect, it } from 'vitest'
import { versionAtLeast } from '../robotLogin'

// Connect Nykaa needs ERP Robot Login 1.2.0 (2026-12-14): an older extension ignores Nykaa.
describe('versionAtLeast', () => {
  it('compares a.b.c as numbers', () => {
    expect(versionAtLeast('1.1.0', '1.2.0')).toBe(false)
    expect(versionAtLeast('1.2.0', '1.2.0')).toBe(true)
    expect(versionAtLeast('1.10.0', '1.2.0')).toBe(true)
    expect(versionAtLeast('2.0', '1.2.0')).toBe(true)
  })
  it('a missing or odd version is never enough', () => {
    expect(versionAtLeast(null, '1.2.0')).toBe(false)
    expect(versionAtLeast('', '1.2.0')).toBe(false)
    expect(versionAtLeast('1.x', '1.2.0')).toBe(false)
  })
})
