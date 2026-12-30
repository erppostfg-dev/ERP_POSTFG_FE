import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileSpreadsheet } from 'lucide-react'
import { manualPoFormat, manualPoFormatKey, saveManualPoSettings } from '../../api/manualPo'
import { ErrorNote } from '../../components/ErrorNote'
import { MANUAL_PO_TEXT as T } from '../../constants/manualPo'
import { errorText } from '../../lib/friendlyError'
import { Toggle } from '../ops/VerifySettings'

/** Users & Roles > Settings > PO intake: the ON / OFF switch of the PO format upload (2026-12-30). Admin / developer. */
export function ManualPoSettings() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: manualPoFormatKey, queryFn: ({ signal }) => manualPoFormat(signal) })
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const change = async (on: boolean) => {
    setBusy(true)
    try {
      const { enabled } = await saveManualPoSettings(on)
      await qc.invalidateQueries({ queryKey: manualPoFormatKey })
      setNote({ ok: true, text: T.SETTINGS_SAVED(enabled) })
    } catch (e) {
      setNote({ ok: false, text: errorText(e) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-2">
      <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4">
        <FileSpreadsheet className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="flex-1">
          <div className="text-[14px] font-semibold text-ink-900">{T.SETTINGS_TITLE}</div>
          <p className="mt-1 max-w-3xl text-[12.5px] text-ink-600">{T.SETTINGS_SUB}</p>
          {note && <p className={`mt-1 text-[12.5px] ${note.ok ? 'text-ok' : 'text-crit'}`}>{note.text}</p>}
        </div>
        {q.data && <Toggle on={q.data.enabled} busy={busy} onChange={(v) => void change(v)} />}
      </div>
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
    </div>
  )
}
