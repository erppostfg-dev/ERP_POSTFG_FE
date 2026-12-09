import { useEffect, useRef, useState } from 'react'
import { listAllPoReview, listPoReviewChanges, type PoReviewItem, type PoReviewListParams } from '../api/poReview'
import { errorText } from './friendlyError'

/*
 * One PO review list kept fresh cheaply (2026-12-09, user: "don't overwhelm the server / network"). Was: every live change
 * (any PO anywhere) made every open screen download its whole list again (Processed ~3,000 rows, ~400 MB / day on prod).
 * Now: the whole list once (on open, when the filters / window change, or after this person's own action = `reload`);
 * a live change (`liveTick`) asks only for the POs changed since the last answer and merges them in place: changed ones
 * replaced, new ones added (top for newest-first lists, bottom for oldest-first), the ones that left the list dropped.
 * Too many changes at once (server says `full`), or no cursor yet = the whole list again. Rows stay on screen meanwhile.
 */

type Params = Omit<PoReviewListParams, 'page' | 'pageSize'>

export const mergeReviewRows = (rows: PoReviewItem[], changed: PoReviewItem[], removed: string[], newFirst: boolean): PoReviewItem[] => {
  const gone = new Set(removed)
  const byId = new Map(changed.map((c) => [c.uploadId, c]))
  const kept = rows.filter((r) => !gone.has(r.uploadId)).map((r) => byId.get(r.uploadId) ?? r)
  const known = new Set(rows.map((r) => r.uploadId))
  const added = changed.filter((c) => !known.has(c.uploadId))
  return newFirst ? [...added, ...kept] : [...kept, ...added]
}

export function useReviewList(params: Params, reload: number, liveTick: number, newFirst: boolean) {
  const [state, setState] = useState<{ items: PoReviewItem[] | null; loading: boolean; error?: string }>({ items: null, loading: true })
  const rows = useRef<PoReviewItem[] | null>(null)
  const cursor = useRef<string | null>(null)
  const loaded = useRef<{ key: string; reload: number } | null>(null)
  const key = JSON.stringify(params)

  useEffect(() => {
    const ctrl = new AbortController()
    const p = JSON.parse(key) as Params
    const run = async () => {
      const same = loaded.current?.key === key
      // a live change on the list already loaded: only what changed
      if (same && loaded.current?.reload === reload && rows.current && cursor.current) {
        const d = await listPoReviewChanges(p, cursor.current, ctrl.signal)
        if (!d.full) {
          cursor.current = d.cursor
          const had = rows.current
          if (d.items.length || d.removed.some((id) => had.some((r) => r.uploadId === id))) {
            rows.current = mergeReviewRows(had, d.items, d.removed, newFirst)
            setState({ items: rows.current, loading: false })
          }
          return
        }
      }
      // the whole list: "Loading…" only when there is nothing (right) to show yet (first open / other filters or window)
      if (!same) setState((s) => ({ ...s, loading: true, error: undefined }))
      const r = await listAllPoReview(p, ctrl.signal)
      rows.current = r.items
      cursor.current = r.cursor
      loaded.current = { key, reload }
      setState({ items: r.items, loading: false })
    }
    run().catch((e: unknown) => { if (!ctrl.signal.aborted) setState((s) => ({ ...s, loading: false, error: errorText(e) })) })
    return () => ctrl.abort()
  }, [key, reload, liveTick, newFirst])

  return state
}
