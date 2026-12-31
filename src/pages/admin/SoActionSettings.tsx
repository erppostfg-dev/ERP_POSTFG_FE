import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, Bell, RotateCcw, Store, UploadCloud, Zap } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { getSoSettings, saveSoSettings, type SoSettingKey, type SoSettings } from '../../api/poReview'
import { SO_SETTINGS_TEXT as T } from '../../constants/poReview'
import { SO_SETTINGS_KEY } from '../../lib/soActions'
import { istDateTime } from '../../lib/time'
import { Toggle } from '../ops/VerifySettings'

/*
 * Users & Roles -> Settings -> Sale orders (2026-12-16, user: "enable / disable re-punch and cancel, and approval or not"):
 * one set for B2B and bulk. Off = the button is hidden everywhere and the server refuses; approval off = COPT / admin /
 * developer act at once, others still ask. Admin / developer (the server checks too). Each change is kept (who, when).
 */

function Group({ icon, title, sub, on, approval, onKey, approvalKey, busy, save }: {
  icon: ReactNode; title: string; sub: string; on: boolean; approval: boolean; onKey: SoSettingKey; approvalKey: SoSettingKey
  busy: boolean; save: (k: SoSettingKey, v: boolean) => void
}) {
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <div className={`grid size-9 shrink-0 place-items-center rounded-full ${on ? 'bg-primary-soft text-primary' : 'bg-alt text-ink-400'}`}>{icon}</div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <div className="text-[14px] font-semibold text-ink-900">{title}</div>
            <Toggle on={on} busy={busy} onChange={(v) => save(onKey, v)} />
          </div>
          <p className="mt-1 text-[12.5px] text-ink-600">{sub}</p>
          <div className={`mt-3 flex items-center justify-between gap-3 rounded-[var(--radius)] bg-alt/60 px-3 py-2 text-[12.5px] transition-opacity duration-200 ${on ? '' : 'opacity-50'}`}>
            <div>
              <div className="font-semibold text-ink-900">{T.APPROVAL}</div>
              <div className="text-ink-600">{approval ? T.APPROVAL_ON : T.APPROVAL_OFF}</div>
            </div>
            <Toggle on={approval} busy={busy || !on} onChange={(v) => save(approvalKey, v)} />
          </div>
        </div>
      </div>
    </div>
  )
}

/** Create in Uniware ON / OFF (2026-12-31): switching off first asks for the reason the team will see. */
function CreateSwitch({ s, busy, save }: { s: SoSettings; busy: boolean; save: (on: boolean, reason?: string) => void }) {
  const [asking, setAsking] = useState(false)
  const [why, setWhy] = useState('')
  const on = s.createEnabled
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <div className={`grid size-9 shrink-0 place-items-center rounded-full ${on ? 'bg-primary-soft text-primary' : 'bg-alt text-ink-400'}`}><UploadCloud className="size-4" /></div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <div className="text-[14px] font-semibold text-ink-900">{T.CREATE}</div>
            <Toggle on={on} busy={busy} onChange={(v) => { if (v) save(true); else { setWhy(''); setAsking(true) } }} />
          </div>
          <p className="mt-1 text-[12.5px] text-ink-600">{T.CREATE_SUB}</p>
          {!s.createOnServer && <p className="mt-1 text-[12.5px] text-warn">{T.CREATE_NOT_HERE}</p>}
          {!on && s.createReason && <p className="mt-1 text-[12.5px] font-semibold text-warn">{T.CREATE_REASON(s.createReason)}</p>}
          {asking && on && (
            <div className="mt-3 space-y-2 rounded-[var(--radius)] bg-alt/60 px-3 py-2 text-[12.5px]">
              <label className="block font-semibold text-ink-900">{T.CREATE_WHY}
                <input value={why} maxLength={200} onChange={(e) => setWhy(e.target.value)} placeholder={T.CREATE_WHY_PLACEHOLDER}
                  className="mt-1 h-9 w-full rounded-[var(--radius)] border border-line bg-surface px-3 font-normal text-ink-900 outline-none focus:border-primary" />
              </label>
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => { save(false, why.trim()); setAsking(false) }} className="pf-press h-8 rounded-[var(--radius)] bg-primary px-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">{T.CREATE_SWITCH_OFF}</button>
                <button type="button" onClick={() => setAsking(false)} className="h-8 rounded-[var(--radius)] px-3 text-ink-600 hover:bg-alt">{T.CREATE_CANCEL}</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function SoActionSettings() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: SO_SETTINGS_KEY, queryFn: ({ signal }) => getSoSettings(signal) })
  const m = useMutation({
    mutationFn: (x: { k: SoSettingKey; v: boolean; reason?: string }) => saveSoSettings({ [x.k]: x.v, ...(x.reason ? { createReason: x.reason } : {}) }),
    onSuccess: (s) => qc.setQueryData(SO_SETTINGS_KEY, s),
  })
  const s = q.data
  const save = (k: SoSettingKey, v: boolean) => m.mutate({ k, v })
  return (
    <div className="space-y-3">
      <p className="max-w-3xl text-[12.5px] text-ink-600">{T.SUB}</p>
      {s && <CreateSwitch s={s} busy={m.isPending} save={(v, reason) => m.mutate({ k: 'createEnabled', v, reason })} />}
      {s && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Group icon={<RotateCcw className="size-4" />} title={T.REPUNCH} sub={T.REPUNCH_SUB} on={s.repunchEnabled} approval={s.repunchApproval}
            onKey="repunchEnabled" approvalKey="repunchApproval" busy={m.isPending} save={save} />
          <Group icon={<Ban className="size-4" />} title={T.CANCEL} sub={T.CANCEL_SUB} on={s.cancelEnabled} approval={s.cancelApproval}
            onKey="cancelEnabled" approvalKey="cancelApproval" busy={m.isPending} save={save} />
        </div>
      )}
      {s && (
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <div className="flex items-start gap-3">
              <div className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"><Bell className="size-4" /></div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="text-[14px] font-semibold text-ink-900">{T.MESSAGES}</div>
                <p className="text-[12.5px] text-ink-600">{T.MESSAGES_SUB}</p>
                <div className="flex items-center justify-between gap-3 rounded-[var(--radius)] bg-alt/60 px-3 py-2 text-[12.5px]"><span>{T.BELL}</span><Toggle on={s.notifyBell} busy={m.isPending} onChange={(v) => save('notifyBell', v)} /></div>
                <div className="flex items-center justify-between gap-3 rounded-[var(--radius)] bg-alt/60 px-3 py-2 text-[12.5px]"><span>{T.EMAIL}</span><Toggle on={s.notifyEmail} busy={m.isPending} onChange={(v) => save('notifyEmail', v)} /></div>
              </div>
            </div>
          </div>
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <div className="flex items-start gap-3">
              <div className={`grid size-9 shrink-0 place-items-center rounded-full ${s.portalRequests ? 'bg-primary-soft text-primary' : 'bg-alt text-ink-400'}`}><Store className="size-4" /></div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-[14px] font-semibold text-ink-900">{T.PORTAL}</div>
                  <Toggle on={s.portalRequests} busy={m.isPending} onChange={(v) => save('portalRequests', v)} />
                </div>
                <p className="mt-1 text-[12.5px] text-ink-600">{T.PORTAL_SUB}</p>
              </div>
            </div>
          </div>
          <div className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <div className="flex items-start gap-3">
              <div className={`grid size-9 shrink-0 place-items-center rounded-full ${s.autoCreateRepunch ? 'bg-primary-soft text-primary' : 'bg-alt text-ink-400'}`}><Zap className="size-4" /></div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-[14px] font-semibold text-ink-900">{T.AUTO_CREATE}</div>
                  <Toggle on={s.autoCreateRepunch} busy={m.isPending} onChange={(v) => save('autoCreateRepunch', v)} />
                </div>
                <p className="mt-1 text-[12.5px] text-ink-600">{T.AUTO_CREATE_SUB}</p>
              </div>
            </div>
          </div>
        </div>
      )}
      {s && (
        <div className="text-[12px] text-ink-400">
          {s.updatedAt ? T.LAST(s.updatedBy ?? '', istDateTime(s.updatedAt)) : T.DEFAULTS}
          {s.history.length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {s.history.slice(0, 6).map((h, i) => <li key={`${h.at}-${h.field}-${i}`}>{istDateTime(h.at)} · {h.by} · {T.FIELD[h.field]} {h.to ? T.TURNED_ON : T.TURNED_OFF}{h.reason ? ` (${h.reason})` : ''}</li>)}
            </ul>
          )}
        </div>
      )}
      {(q.error ?? m.error) && <p className="text-[12px] text-crit">{(q.error ?? m.error)?.message}</p>}
    </div>
  )
}
