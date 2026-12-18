import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Bell, Clock, Mail, Plus, RotateCcw, X } from 'lucide-react'
import { listRoles } from '../../api/admin'
import { getOpwPlanningSettings, saveOpwPlanningSettings, type OpwPlanningSettings } from '../../api/poWorking'
import { Button } from '../../components/ui'
import { inputCls } from '../../components/kit'
import { OPW_PLANNING_SETTINGS_TEXT as T } from '../../constants/poWorking'
import { errorText } from '../../lib/friendlyError'
import { Toggle } from '../ops/VerifySettings'

/*
 * Users & Roles > Settings > Open PO Working (2026-12-17, user: "put something in the FE so I can add the people, CC too;
 * subject and text prefilled so they can change; one email or the summary at the times they tell; notifications by
 * role"): the planning team email (To / CC, subject + text with {placeholders}, each request or a summary at IST times)
 * and which roles hear about new requests / planning answers in the bell. One Save for the whole card (admin /
 * developer; backend PUT /po-working/planning/settings).
 */

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/
const card = 'flex items-start gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4'
const label = 'text-[13px] font-semibold text-ink-900'

function AddressList({ title, value, onChange }: { title: string; value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState('')
  const parts = text.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean)
  const bad = parts.filter((x) => !EMAIL_RE.test(x))
  const add = () => {
    if (!parts.length || bad.length) return
    onChange([...new Set([...value, ...parts])]); setText('')
  }
  return (
    <div className="space-y-1.5">
      <div className={label}>{title}</div>
      <div className="flex flex-wrap gap-1.5">
        {value.map((a) => (
          <span key={a} className="inline-flex items-center gap-1 rounded-full bg-alt px-2.5 py-1 text-[12px] text-ink-900">
            {a}<button type="button" aria-label={`Remove ${a}`} onClick={() => onChange(value.filter((x) => x !== a))} className="text-ink-400 hover:text-crit"><X className="size-3" /></button>
          </span>
        ))}
      </div>
      <div className="flex max-w-xl gap-2">
        <input className={`${inputCls} ${bad.length ? 'border-crit' : ''}`} value={text} placeholder="name@mcaffeine.com" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} onBlur={add} />
        <Button icon={<Plus className="size-3.5" />} disabled={!parts.length || bad.length > 0} onClick={add}>{T.ADD}</Button>
      </div>
      <p className="text-[11.5px] text-ink-400">{bad.length ? `Not an email address: ${bad.join(', ')}` : T.ADDRESS_HINT}</p>
    </div>
  )
}

function RolePicks({ title, value, roles, onChange }: { title: string; value: string[]; roles: { key: string; label: string }[]; onChange: (v: string[]) => void }) {
  return (
    <div className="space-y-1.5">
      <div className={label}>{title}</div>
      <div className="flex flex-wrap gap-1.5">
        {roles.map((r) => {
          const on = value.includes(r.key)
          return (
            <button key={r.key} type="button" onClick={() => onChange(on ? value.filter((x) => x !== r.key) : [...value, r.key])}
              className={`rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ${on ? 'border-primary bg-primary text-white' : 'border-line text-ink-600 hover:bg-surface-2'}`}>{r.label}</button>
          )
        })}
      </div>
    </div>
  )
}

export function OpwPlanningSettings() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['po-working', 'planning-settings'], queryFn: ({ signal }) => getOpwPlanningSettings(signal) })
  const roles = useQuery({ queryKey: ['admin', 'roles'], queryFn: ({ signal }) => listRoles(signal) })
  const [draft, setDraft] = useState<OpwPlanningSettings | null>(null)
  const [time, setTime] = useState('12:00')
  const [saved, setSaved] = useState(false)
  useEffect(() => { if (q.data && !draft) setDraft(q.data.settings) }, [q.data, draft])
  const save = useMutation({
    mutationFn: (s: OpwPlanningSettings) => saveOpwPlanningSettings(s),
    onSuccess: (d) => { qc.setQueryData(['po-working', 'planning-settings'], d); setDraft(d.settings); setSaved(true) },
  })
  if (q.error) return <div className="flex items-start gap-2 rounded-[var(--radius)] bg-crit-soft px-3 py-2 text-[12.5px] text-crit"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{errorText(q.error)}</div>
  if (!q.data || !draft) return <div className="h-40 animate-pulse rounded-[var(--radius-card)] bg-alt" />
  const d = q.data
  const set = (patch: Partial<OpwPlanningSettings>) => { setDraft({ ...draft, ...patch }); setSaved(false) }
  const changed = JSON.stringify(draft) !== JSON.stringify(d.settings)
  const roleList = (roles.data ?? []).map((r) => ({ key: r.key, label: r.label }))
  const noList = !draft.body.includes('{list}')

  return (
    <div className="space-y-3">
      <p className="max-w-3xl text-[12.5px] text-ink-600">{T.SUB}</p>

      <div className={card}>
        <Mail className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="flex-1 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div><div className="text-[14px] font-semibold text-ink-900">{T.EMAILS}</div><p className="text-[12px] text-ink-600">{T.EMAILS_HINT}</p></div>
            <Toggle on={draft.emails} busy={save.isPending} onChange={(on) => set({ emails: on })} />
          </div>
          <AddressList title={T.TO} value={draft.to} onChange={(to) => set({ to })} />
          <AddressList title={T.CC} value={draft.cc} onChange={(cc) => set({ cc })} />
        </div>
      </div>

      <div className={card}>
        <Clock className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="flex-1 space-y-2">
          <div className={label}>{T.WHEN}</div>
          {(['each', 'summary'] as const).map((m) => (
            <label key={m} className="flex cursor-pointer items-center gap-2 text-[12.5px] text-ink-900">
              <input type="radio" name="opw-planning-mode" checked={draft.mode === m} onChange={() => set({ mode: m })} />{m === 'each' ? T.EACH : T.SUMMARY}
            </label>
          ))}
          {draft.mode === 'summary' && (
            <div className="space-y-1.5 pl-6">
              <div className="flex flex-wrap items-center gap-1.5">
                {draft.times.map((t) => (
                  <span key={t} className="inline-flex items-center gap-1 rounded-full bg-alt px-2.5 py-1 font-mono text-[12px] text-ink-900">
                    {t}<button type="button" aria-label={`Remove ${t}`} onClick={() => set({ times: draft.times.filter((x) => x !== t) })} className="text-ink-400 hover:text-crit"><X className="size-3" /></button>
                  </span>
                ))}
                <span className="w-36"><input type="time" className={inputCls} value={time} onChange={(e) => setTime(e.target.value)} /></span>
                <Button icon={<Plus className="size-3.5" />} disabled={!time || draft.times.includes(time) || draft.times.length >= 6}
                  onClick={() => set({ times: [...draft.times, time].sort() })}>{T.TIME_ADD}</Button>
              </div>
              <p className="text-[11.5px] text-ink-400">{T.TIMES_HINT}</p>
            </div>
          )}
        </div>
      </div>

      <div className={card}>
        <Mail className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="flex-1 space-y-3">
          <label className="block space-y-1"><span className={label}>{T.SUBJECT}</span>
            <input className={inputCls} value={draft.subject} maxLength={200} onChange={(e) => set({ subject: e.target.value })} /></label>
          <label className="block space-y-1"><span className={label}>{T.BODY}</span>
            <textarea className={`${inputCls} min-h-[220px] py-2 font-mono text-[12.5px] leading-relaxed ${noList ? 'border-crit' : ''}`} value={draft.body} maxLength={5000}
              onChange={(e) => set({ body: e.target.value })} /></label>
          <div className="text-[12px] text-ink-600">
            <span className="font-semibold">{T.PLACEHOLDERS}</span>
            <ul className="mt-1 grid gap-x-6 gap-y-0.5 sm:grid-cols-2">
              {d.placeholders.map((p) => <li key={p}><code className="rounded bg-alt px-1 font-mono text-[11.5px] text-ink-900">{p}</code> {T.PLACEHOLDER_HELP[p] ?? ''}</li>)}
            </ul>
          </div>
          <Button icon={<RotateCcw className="size-3.5" />} onClick={() => set({ subject: d.defaults.subject, body: d.defaults.body })}>{T.RESET}</Button>
        </div>
      </div>

      <div className={card}>
        <Bell className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="flex-1 space-y-4">
          <RolePicks title={T.PLANNING_ROLES} value={draft.planningRoles} roles={roleList} onChange={(planningRoles) => set({ planningRoles })} />
          <RolePicks title={T.REPLY_ROLES} value={draft.replyRoles} roles={roleList} onChange={(replyRoles) => set({ replyRoles })} />
        </div>
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 rounded-[var(--radius-card)] border border-line bg-surface/95 px-4 py-3 backdrop-blur">
        <span className="text-[12px] text-ink-600">{T.WAITING(d.waiting)}</span>
        <span className="ml-auto text-[12px] font-medium text-ink-600">{changed ? T.UNSAVED : saved ? T.SAVED : ''}</span>
        {changed && <Button onClick={() => { setDraft(d.settings); save.reset() }}>{T.DISCARD}</Button>}
        <Button variant="primary" disabled={!changed || save.isPending || noList} onClick={() => save.mutate(draft)}>{save.isPending ? 'Saving…' : T.SAVE}</Button>
      </div>
      {save.error && <div className="flex items-start gap-2 rounded-[var(--radius)] bg-crit-soft px-3 py-2 text-[12.5px] text-crit"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{errorText(save.error)}</div>}
    </div>
  )
}
