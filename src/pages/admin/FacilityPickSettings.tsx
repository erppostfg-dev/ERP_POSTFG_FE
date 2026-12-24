import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Warehouse } from 'lucide-react'
import { getFacilityPick, saveFacilityPick } from '../../api/poReview'
import { FACILITY_TEXT as T } from '../../constants/poReview'
import { errorText } from '../../lib/friendlyError'
import { istDateTime } from '../../lib/time'
import { Toggle } from '../ops/VerifySettings'

/*
 * Users & Roles -> Settings -> Facility (2026-12-24, PRD facility selection): 'Pick the facility on each PO' per channel.
 * Off (default) = nothing changes for that channel. Admin / developer (the server checks too).
 */
const FACILITY_PICK_KEY = ['po-review', 'facility-pick']

export function FacilityPickSettings() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: FACILITY_PICK_KEY, queryFn: ({ signal }) => getFacilityPick(signal) })
  const m = useMutation({
    mutationFn: (x: { channel: string; on: boolean }) => saveFacilityPick(x.channel, x.on),
    onSuccess: (s) => qc.setQueryData(FACILITY_PICK_KEY, s),
  })
  const s = q.data
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4">
        <div className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"><Warehouse className="size-4" /></div>
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold text-ink-900">{T.SETTINGS_TITLE}</div>
          <p className="mt-1 max-w-3xl text-[12.5px] text-ink-600">{T.SETTINGS_SUB}</p>
          {m.error && <div className="mt-2 rounded-md bg-crit-soft px-3 py-2 text-[12px] text-crit">{errorText(m.error)}</div>}
          {s && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {s.channels.map((c) => (
                <div key={c.channel} className="flex items-center justify-between gap-3 rounded-[var(--radius)] bg-alt/60 px-3 py-2 text-[12.5px]">
                  <span className={c.on ? 'font-semibold text-ink-900' : 'text-ink-600'}>{c.label}</span>
                  <Toggle on={c.on} busy={m.isPending} onChange={(v) => m.mutate({ channel: c.channel, on: v })} />
                </div>
              ))}
            </div>
          )}
          {s?.updatedBy && s.updatedAt && <div className="mt-2 text-[11.5px] text-ink-400">{T.LAST_CHANGE(s.updatedBy, istDateTime(s.updatedAt))}</div>}
        </div>
      </div>
    </div>
  )
}
