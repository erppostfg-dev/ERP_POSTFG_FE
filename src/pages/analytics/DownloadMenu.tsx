import { useState } from 'react'
import { ChevronDown, Download, Loader2 } from 'lucide-react'
import { ALL_PO_GROUPS, UNIWARE_HOW } from '../../constants/analytics'
import { Pop, SelectBox, usePopover } from '../../components/pickers'
import { ErrorNote } from '../../components/ErrorNote'
import { downloadBulk, downloadPoList } from './downloads'

/*
 * One 'Download' button (2026-12-15, user: fewer boxes, smoother): a menu of ready Excel files for the period picked on
 * the page. Every PO file has a POs sheet and a Lines sheet.
 */

type Range = { from: string; to: string }

export function DownloadMenu({ range, channels }: { range: Range; channels: string[] }) {
  const p = usePopover()
  const [busy, setBusy] = useState<string | null>(null)
  const [failed, setFailed] = useState<unknown>(null)
  const [channel, setChannel] = useState('Blinkit')
  const base = { ...range, channel: [] as string[], how: [] as string[] }
  const run = async (key: string, job: () => Promise<void>) => {
    setBusy(key); setFailed(null)
    try { await job(); p.close() } catch (err) { setFailed(err) } finally { setBusy(null) }
  }
  const items: { key: string; label: string; hint: string; job: () => Promise<void> }[] = [
    { key: 'all', label: 'All channels', hint: 'A sheet per channel', job: () => downloadPoList({ ...base, poGroup: ['Channel'] }, 'Channel POs by channel', true) },
    { key: 'inst', label: 'Bulk Institutional POs', hint: 'Institutional group', job: () => downloadPoList({ ...base, poGroup: ['Institutional'] }, 'Bulk Institutional POs') },
    { key: 'mkt', label: 'Bulk Marketing POs', hint: 'Marketing + head office', job: () => downloadPoList({ ...base, poGroup: ['Marketing'] }, 'Bulk Marketing POs') },
    { key: 'created', label: 'Created by POST_FG', hint: 'Sent by the Create in Uniware button', job: () => downloadPoList({ ...base, poGroup: ALL_PO_GROUPS, how: [UNIWARE_HOW.CREATED] }, 'POs created in Uniware by POST_FG') },
    { key: 'uploaded', label: 'Downloaded and uploaded', hint: 'CSV downloaded, marked uploaded', job: () => downloadPoList({ ...base, poGroup: ALL_PO_GROUPS, how: [UNIWARE_HOW.UPLOADED] }, 'POs downloaded and uploaded') },
    { key: 'waiting', label: 'Not in Uniware yet', hint: 'No sale order in Uniware', job: () => downloadPoList({ ...base, poGroup: ALL_PO_GROUPS, how: [UNIWARE_HOW.WAITING] }, 'POs not in Uniware yet') },
    { key: 'bulk', label: 'Bulk orders', hint: 'Every order placed + its lines', job: () => downloadBulk(range) },
  ]
  return (
    <div ref={p.ref} className="relative">
      <button type="button" onClick={p.toggle}
        className="pf-press inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] bg-primary px-3.5 text-[13px] font-medium text-white shadow-sm hover:opacity-90">
        <Download className="size-4" />Download<ChevronDown className={`size-3.5 transition-transform duration-200 ${p.open ? 'rotate-180' : ''}`} />
      </button>
      {p.open && (
        <Pop leaving={p.leaving} className="!left-auto right-0 w-80 p-1.5">
          <div className="px-2 pb-1.5 pt-1 text-[11px] text-ink-400">Excel for the period on the page · POs + Lines sheets</div>
          <div className="mb-1 flex items-center gap-2 rounded-md px-2 py-1.5">
            <div className="min-w-0 flex-1"><SelectBox value={channel} options={channels} onChange={setChannel} allowEmpty={false} /></div>
            <button type="button" disabled={!channel || busy !== null}
              onClick={() => { void run('channel', () => downloadPoList({ ...base, poGroup: ALL_PO_GROUPS, channel: [channel] }, `${channel} POs`)) }}
              className="inline-flex h-9 items-center rounded-[var(--radius)] border border-line px-3 text-[12.5px] text-ink-900 hover:border-primary hover:text-primary disabled:opacity-50">
              {busy === 'channel' ? <Loader2 className="size-4 animate-spin" /> : 'Get'}
            </button>
          </div>
          <div className="my-1 h-px bg-line" />
          {items.map((x) => (
            <button key={x.key} type="button" disabled={busy !== null} onClick={() => { void run(x.key, x.job) }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors duration-150 hover:bg-alt disabled:opacity-60">
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] text-ink-900">{x.label}</span>
                <span className="block truncate text-[11px] text-ink-400">{x.hint}</span>
              </span>
              {busy === x.key ? <Loader2 className="size-4 animate-spin text-primary" /> : <Download className="size-3.5 text-ink-400" />}
            </button>
          ))}
          {failed !== null && <div className="p-2"><ErrorNote error={failed} /></div>}
        </Pop>
      )}
    </div>
  )
}
