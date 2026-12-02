import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from './ui'
import { getUniwareSync, setUniwareSyncEnabled, startUniwareSync } from '../api/poOverview'
import { UNIWARE_SYNC_REFRESH_MS, UNIWARE_SYNC_SWITCH_ROLES, UNIWARE_SYNC_TEXT as T } from '../constants/poOverview'
import { useAuth } from '../auth/AuthContext'
import { istDateTime } from '../lib/time'
import { errorText, outsideErrorText } from '../lib/friendlyError'
import { OUTSIDE_SERVICE } from '../constants/errors'

/*
 * PO Overview's Uniware sync (2026-11-06): "Uniware · synced N min ago" + Sync now. The server reads every 30 min by
 * itself; the rows change through the page's live updates as each sale order is read.
 */
export function UniwareSyncButton({ canSync }: { canSync: boolean }) {
  const qc = useQueryClient()
  const auth = useAuth()
  const canSwitch = auth.status === 'signedIn' && auth.user.roles.some((r) => UNIWARE_SYNC_SWITCH_ROLES.includes(r))
  const [note, setNote] = useState('')
  const status = useQuery({ queryKey: ['po-overview', 'uniware-sync'], queryFn: ({ signal }) => getUniwareSync(signal), refetchInterval: UNIWARE_SYNC_REFRESH_MS })
  const s = status.data
  const busy = !!s && (s.running || s.queued)
  // once per 30 min for the whole team: grey with the minutes left (the clock ticks every 30 s; the server checks too)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  const nextAt = s?.button?.nextAt ? Date.parse(s.button.nextAt) : null
  const waitMin = nextAt && nextAt > now ? Math.ceil((nextAt - now) / 60_000) : 0
  const sync = async () => {
    setNote('')
    try {
      const r = await startUniwareSync()
      qc.setQueryData(['po-overview', 'uniware-sync'], r)
      setNote(T.STARTED)
    } catch (e) {
      setNote(T.FAILED(errorText(e)))
      void status.refetch()
    }
  }
  // ON / OFF (2026-12-01): admin / developer; OFF = nothing read from Uniware, the Uniware columns keep their last values
  const enabled = s?.settings?.enabled !== false
  const flip = async () => {
    if (enabled && !window.confirm(T.CONFIRM_OFF)) return
    setNote('')
    try {
      await setUniwareSyncEnabled(!enabled)
      await status.refetch()
    } catch (e) {
      setNote(T.FAILED(errorText(e)))
    }
  }
  const switchBtn = canSwitch && s && <Button onClick={() => void flip()}>{enabled ? T.TURN_OFF : T.TURN_ON}</Button>
  if (s && !enabled) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <span className="font-medium text-warn" title={T.OFF_BY(s.settings?.changedBy ?? null, s.settings?.changedAt ? istDateTime(s.settings.changedAt) : null)}>{T.OFF}</span>
        {switchBtn}
        {note && <span className="text-ink-600">{note}</span>}
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-600" title={T.HINT}>
      <span className={s?.lastError ? 'text-warn' : ''}>
        {s?.minutesAgo === null || s?.minutesAgo === undefined ? T.NEVER : T.AGO(s.minutesAgo)}{s?.lastError ? ` · ${outsideErrorText(OUTSIDE_SERVICE.UNIWARE, s.lastError)}` : ''}
      </span>
      {canSync && (
        <span title={waitMin && s?.button?.lastAt ? T.WAIT_HINT(s.button.lastBy, istDateTime(s.button.lastAt)) : T.HINT}>
          <Button icon={<RefreshCw className={`size-4 ${busy ? 'animate-spin' : ''}`} />} disabled={busy || waitMin > 0} onClick={() => void sync()}>
            {busy ? T.RUNNING : waitMin > 0 ? T.WAIT(waitMin) : T.BUTTON}
          </Button>
        </span>
      )}
      {switchBtn}
      {note && <span>{note}</span>}
    </div>
  )
}
