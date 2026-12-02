import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LogIn } from 'lucide-react'
import { api, apiUrl } from '../api/client'
import { AUTH_ENDPOINTS, UI_TEXT } from '../constants/auth'
import { onSignedOut, signedInAgain } from '../lib/session'

/*
 * "Your sign-in has ended" (2026-12-01, backlog A17 / L18; POST_FG and the Bulk Orders portal). Shown when any call
 * comes back 401 while the page is open: Sign in again opens the sign-in in a NEW tab (this page and its open work
 * stay), and coming back to this tab (or "I've signed in") checks the sign-in and carries on: the lists reload, nothing
 * typed is lost. `signInPath`: where sign-in starts (the portal's comes back to the portal).
 */
export function SessionExpiredBanner({ signInPath = AUTH_ENDPOINTS.GOOGLE }: { signInPath?: string }) {
  const qc = useQueryClient()
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => onSignedOut(() => { setShown(true); setNote('') }), [])

  const check = useCallback(async (quiet: boolean) => {
    setBusy(true)
    try {
      await api(AUTH_ENDPOINTS.ME)
      signedInAgain()
      setShown(false)
      void qc.invalidateQueries()
    } catch {
      if (!quiet) setNote(UI_TEXT.SESSION_STILL_OUT)
    } finally {
      setBusy(false)
    }
  }, [qc])

  // back from the sign-in tab: check by itself
  useEffect(() => {
    if (!shown) return
    const onBack = () => { if (!document.hidden) void check(true) }
    document.addEventListener('visibilitychange', onBack)
    window.addEventListener('focus', onBack)
    return () => { document.removeEventListener('visibilitychange', onBack); window.removeEventListener('focus', onBack) }
  }, [shown, check])

  if (!shown) return null
  return (
    <div role="alert" className="fixed inset-x-0 top-0 z-[100] flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 border-b border-warn/30 bg-warn-soft px-4 py-2 text-[13px] text-warn shadow-sm">
      <span className="font-semibold">{UI_TEXT.SESSION_ENDED}</span>
      <span className="text-ink-600">{UI_TEXT.SESSION_KEPT}</span>
      <a href={apiUrl(signInPath)} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1 text-[12px] font-semibold text-white">
        <LogIn className="size-3.5" />{UI_TEXT.SESSION_SIGN_IN}
      </a>
      <button type="button" disabled={busy} onClick={() => void check(false)} className="rounded-md border border-line bg-surface px-3 py-1 text-[12px] font-semibold text-ink-900 disabled:opacity-50">
        {busy ? UI_TEXT.SESSION_CHECKING : UI_TEXT.SESSION_DONE}
      </button>
      {note && <span className="text-[12px] text-crit">{note}</span>}
    </div>
  )
}
