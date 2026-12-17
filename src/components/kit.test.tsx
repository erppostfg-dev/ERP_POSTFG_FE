import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SectionToolbar } from './kit'

/*
 * Upload button (2026-12-16, user: "on clicking download template it downloads the data of that page, fix across all
 * pages"): the toolbar shows Upload only for a page's REAL upload. The old Figma sample window (its "template" = the
 * page's export, "Validate & import" saved nothing) is gone, so a page without onUpload has no Upload button at all.
 */
const bar = (extra: Partial<Parameters<typeof SectionToolbar>[0]> = {}) =>
  renderToStaticMarkup(<SectionToolbar q="" setQ={() => undefined} entity="Rows" onExport={() => undefined} {...extra} />)

describe('SectionToolbar upload', () => {
  it('no real upload = no Upload button, never the sample window', () => {
    const html = bar()
    expect(html).not.toContain('Upload CSV')
    expect(html).not.toContain('Download CSV template')
    expect(html).toContain('CSV')
  })
  it('a real upload shows the button with its own words; hideUpload hides it', () => {
    expect(bar({ onUpload: () => undefined })).toContain('Upload CSV')
    expect(bar({ onUpload: () => undefined, uploadLabel: 'Bulk upload' })).toContain('Bulk upload')
    expect(bar({ onUpload: () => undefined, hideUpload: true })).not.toContain('Upload CSV')
  })
})
