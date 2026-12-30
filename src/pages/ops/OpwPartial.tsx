import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ChevronDown, ChevronRight, Info, PackageCheck } from 'lucide-react'
import { getOpwEnginePo, listOpwPartialLines, type OpwOpenPo } from '../../api/poWorking'
import { Button } from '../../components/ui'
import { OPW_BLOCKERS, OPW_DECIDE as DC, type OpwSkuPick, OPW_CARD_TEXT as CARD, OPW_GROUP_TEXT as GT, OPW_PARTIAL as P, OPW_PARTIAL_TEXT as T, OPW_PO_STATUS, OPW_TODAY as TD, type OpwGroupAction } from '../../constants/poWorking'
import { errorText } from '../../lib/friendlyError'
import { skuRows, transferRoutes, type SkuGroupRow, type TransferRoute } from '../../lib/opwPartial'
import { SkuActionDialog } from './OpwSkuDecide'
import { OpwBadge as Badge, OpwEmpty, OpwLoading, OpwNote } from './OpwUi'

/*
 * Partial POs (PM design 2026-12-29: P1 board, P1c list, P1b SKU list, P1d SKU board). The POs the page already shows,
 * grouped by what blocks them (the engine's own blocker); the SKU view groups their short lines (lib/opwPartial.ts).
 * Nothing is decided here: a group's button opens the same dialog as before, a card opens the PO drawer.
 */

/** What the board needs of a PO row of the page. */
export type PartialRow = OpwOpenPo & { blockText: string; recText: string; oLossPo: number | null; oFillNow: number | null; dispatchDate: string | null }
export interface PartialGroup<R> { key: string; label: string; help: string; actions: OpwGroupAction[] | null; list: R[]; loss: number }
export type PartialBy = (typeof P.BY)[keyof typeof P.BY]
export type PartialLook = (typeof P.LOOK)[keyof typeof P.LOOK]

const num = (v: number) => v.toLocaleString('en-IN')
const inr = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)} L` : `₹${num(Math.round(v))}`)
const day = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '—')
const Mono = ({ children }: { children: ReactNode }) => <span className="break-all font-mono text-[12px]">{children}</span>

interface Props<R> {
  groups: PartialGroup<R>[]; by: PartialBy; look: PartialLook; runId: number | null; canEdit: boolean
  onOpen: (r: R) => void; onAction: (action: OpwGroupAction, g: PartialGroup<R>) => void
}

export function OpwPartial<R extends PartialRow>({ groups, by, look, runId, canEdit, onOpen, onAction }: Props<R>) {
  const lines = useQuery({ queryKey: ['po-working', 'partial-lines', runId], queryFn: ({ signal }) => listOpwPartialLines(signal), enabled: !!runId })
  const board = look === P.LOOK.BOARD
  const skus = useMemo(() => (lines.data ? skuRows(lines.data, groups.flatMap((g) => g.list.map((r) => ({ uid: r.uid, blocker: g.key })))) : []), [lines.data, groups])
  const [act, setAct] = useState<{ s: SkuGroupRow; choice: OpwSkuPick } | null>(null)
  if (!groups.length) return <OpwEmpty icon={<PackageCheck className="size-5" />} title={T.EMPTY} sub={T.EMPTY_SUB} />

  if (by === P.BY.PO) {
    const buttons = (g: PartialGroup<R>) => canEdit && !!runId && (
      <div className="flex flex-wrap gap-1.5">
        {g.actions?.map((a) => <Button key={a} onClick={() => onAction(a, g)}>{GT.LABEL[a]}</Button>)}
      </div>
    )
    if (!board) return <PoList groups={groups} buttons={buttons} onOpen={onOpen} />
    return (
      <Board>
        {groups.map((g) => {
          const routes = g.key === 'other_warehouse' && lines.data ? transferRoutes(lines.data, new Set(g.list.map((r) => r.uid))) : []
          return (
            <Column key={g.key} title={g.label} help={g.help} count={num(g.list.length)} side={CARD.AT_RISK(inr(g.loss))} actions={buttons(g)}>
              {routes.length > 0 ? <Cards items={routes} id={(r) => `${r.from}|${r.to}|${r.sku}`} render={(r) => <RouteCard r={r} />} />
                : <Cards items={g.list} id={(r) => String(r.uid)} render={(r) => <PoCard r={r} onOpen={() => onOpen(r)} />} />}
            </Column>
          )
        })}
      </Board>
    )
  }

  if (lines.error) return <OpwNote tone="crit" icon={<AlertTriangle />}>{errorText(lines.error)}</OpwNote>
  if (!lines.data) return <OpwLoading />
  const poOf = new Map(groups.flatMap((g) => g.list.map((r) => [r.uid, r] as const)))
  const perPo = groups.filter((g) => P.PO_ONLY.includes(g.key)).reduce((a, g) => a + g.list.length, 0)
  const sections = Object.entries(OPW_BLOCKERS).map(([key, b]) => { const list = skus.filter((s) => s.cause === key); return { key, ...b, list, value: list.reduce((a, s) => a + s.value, 0) } })
    .filter((s) => s.list.length).sort((a, b) => b.value - a.value)
  const skuButtons = (s: SkuGroupRow) => canEdit && !!runId && (
    <span className="flex flex-wrap gap-1.5">{(DC.SKU_BUTTONS[s.cause] ?? []).map((c) => <Button key={c} onClick={() => setAct({ s, choice: c })}>{DC.SKU_LABEL[c]}</Button>)}</span>
  )
  return (
    <div className="space-y-3">
      {act && !!runId && <SkuActionDialog sku={act.s.sku} choice={act.choice} uids={act.s.pos.map((p) => p.uid)} runId={runId} onClose={() => setAct(null)} />}
      {!sections.length ? <OpwEmpty icon={<PackageCheck className="size-5" />} title={T.EMPTY} sub={T.EMPTY_SUB} />
        : board ? (
          <Board>
            {sections.map((s) => (
              <Column key={s.key} title={s.label} help={s.help} count={T.SKUS(s.list.length)} side={CARD.AT_RISK(inr(s.value))}>
                <Cards items={s.list} id={(x) => x.sku} render={(x) => <SkuCard s={x} actions={skuButtons(x)} />} />
              </Column>
            ))}
          </Board>
        ) : <SkuList sections={sections} poOf={poOf} onOpen={onOpen} buttons={skuButtons} />}
      <OpwNote icon={<Info />}>{T.SKU_NOTE} {perPo > 0 && T.PER_PO(perPo)} {T.SKU_ACTIONS}</OpwNote>
    </div>
  )
}

// ---- board --------------------------------------------------------------------------------------------------------------
const Board = ({ fit, children }: { fit?: boolean; children: ReactNode }) => <div className={`opw-board ${fit ? 'is-fit' : ''}`}>{children}</div>

function Column({ title, help, count, side, actions, children }: { title: string; help: string; count: string; side: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="opw-col" aria-label={title}>
      <header className="space-y-1.5">
        <div className="flex items-start justify-between gap-2"><h3 className="text-[13.5px] font-semibold text-ink-900">{title}</h3><span className="opw-count shrink-0">{count}</span></div>
        <p className="text-[12px] text-ink-600">{help}</p>
        <p className="tnum text-[12.5px] font-semibold text-crit">{side}</p>
        {actions}
      </header>
      {children}
    </section>
  )
}

function Cards<X>({ items, id, render }: { items: X[]; id: (x: X) => string; render: (x: X) => ReactNode }) {
  const [shown, setShown] = useState<number>(P.FIRST)
  return (
    <>
      {items.slice(0, shown).map((x) => <div key={id(x)}>{render(x)}</div>)}
      {items.length > shown && <Button variant="ghost" onClick={() => setShown(shown + P.STEP)}>{T.MORE(items.length - shown)}</Button>}
    </>
  )
}

const CriticalTag = ({ r }: { r: PartialRow }) => (r.dates.poClass === 'critical' ? <span title={r.dates.classReason}><Badge tone="crit">Critical</Badge></span> : null)
const StatusTag = ({ r }: { r: PartialRow }) => { const m = OPW_PO_STATUS[r.poStatus.status]; return <span title={m?.help}><Badge tone={m?.tone ?? 'neutral'}>{m?.label ?? r.poStatus.status}</Badge></span> }

const PoCard = ({ r, onOpen }: { r: PartialRow; onOpen: () => void }) => (
  <button type="button" className="opw-card" onClick={onOpen}>
    <span className="flex items-start justify-between gap-2"><Mono>{r.poNumber}</Mono><span className="tnum shrink-0 font-semibold">{inr(r.oLossPo ?? 0)}</span></span>
    <span className="block text-ink-600">{r.channel} · {r.location ?? '—'}</span>
    <span className="flex flex-wrap gap-1"><StatusTag r={r} /><CriticalTag r={r} /></span>
    <span className="block">{T.DISPATCH} {day(r.dispatchDate)} · {T.REC}: {r.recText}</span>
  </button>
)

const RouteCard = ({ r }: { r: TransferRoute }) => (
  <div className="opw-card">
    <span className="flex items-start justify-between gap-2"><Mono>{r.from} → {r.to}</Mono><span className="tnum shrink-0 font-semibold text-ok">{T.SAVES} {inr(r.saves)}</span></span>
    <span className="block text-ink-600"><Mono>{r.sku}</Mono> {r.name}</span>
    <span className="tnum block">{num(r.units)} units · {CARD.POS(r.pos)}</span>
  </div>
)

const nextText = (s: SkuGroupRow) => (s.cause === 'other_warehouse' ? T.FROM(s.from.join(', ')) : s.cause === 'inward_in_time' ? T.IN_TIME : s.next ? T.NEXT_IN(num(s.next.qty), day(s.next.day)) : T.NO_NEXT)

const Warehouses = ({ s }: { s: SkuGroupRow }) => (
  <span className="flex flex-wrap gap-1">
    {s.warehouses.map((w) => (
      <span key={w.warehouse} className="opw-wh tnum" title={T.AVAIL_REQ}>
        {w.warehouse} {w.required > 0 && <><b className={w.now < w.required ? 'text-crit' : ''}>{num(w.now)}</b> / {num(w.required)}</>}
        {w.spare > 0 && <b className="text-ok"> {num(w.spare)} {T.SPARE}</b>}
      </span>
    ))}
  </span>
)

const SkuCard = ({ s, actions }: { s: SkuGroupRow; actions: ReactNode }) => (
  <div className="opw-card">
    <span className="flex items-start justify-between gap-2"><Mono>{s.sku}</Mono><span className="tnum shrink-0 font-semibold">{inr(s.value)}</span></span>
    <span className="flex items-start justify-between gap-2"><span className="text-ink-600">{s.name}</span><span className="tnum shrink-0 text-crit">{num(s.short)} short</span></span>
    <span className="block">{nextText(s)} · {CARD.POS(s.pos.length)}</span>
    <Warehouses s={s} />
    {actions}
  </div>
)

/**
 * Working Date: Today as a board by PO status (PM design W1b). A ticked card = the same tick as in the table, so the bar's
 * actions work from here too.
 */
export function OpwTodayBoard<R extends PartialRow & { fullQty: number; fullGmvValue: number }>({ rows, ticked, onTick, onOpen }: { rows: R[]; ticked: Set<string>; onTick?: (uid: string) => void; onOpen: (r: R) => void }) {
  const extra = [...new Set(rows.map((r) => r.poStatus.status))].filter((s) => !(TD.COLUMNS as readonly string[]).includes(s))
    .sort((a, b) => (OPW_PO_STATUS[a]?.rank ?? 99) - (OPW_PO_STATUS[b]?.rank ?? 99))
  return (
    <Board fit>
      {[...TD.COLUMNS, ...extra].map((status) => {
        const list = rows.filter((r) => r.poStatus.status === status), m = OPW_PO_STATUS[status]
        return (
          <section key={status} className="opw-col" aria-label={m?.label ?? status}>
            <header className="flex items-center justify-between gap-2" title={m?.help}><Badge tone={m?.tone ?? 'neutral'}>{m?.label ?? status}</Badge><span className="opw-count">{num(list.length)}</span></header>
            {!list.length && <p className="text-[12px] text-ink-600">{TD.NOTHING}</p>}
            <Cards items={list} id={(r) => String(r.uid)} render={(r) => {
              const on = ticked.has(String(r.uid))
              return (
                <div className={`opw-card ${on ? 'opw-hl-box' : ''}`}>
                  <span className="flex items-start gap-2">
                    {onTick && <input type="checkbox" className="mt-0.5" checked={on} aria-label={TD.PICK(r.poNumber)} onChange={() => onTick(String(r.uid))} />}
                    <button type="button" className="min-w-0 flex-1 text-left hover:underline" onClick={() => onOpen(r)}><Mono>{r.poNumber}</Mono></button>
                    <span className="tnum shrink-0 font-semibold">{inr(r.fullGmvValue)}</span>
                  </span>
                  <span className="flex justify-between gap-2 text-ink-600"><span>{r.channel} · {r.location ?? '—'}</span><span className="tnum shrink-0">{num(r.fullQty)} {TD.UNITS}</span></span>
                  {r.poStatus.shipments.length > 0 && <span className="flex flex-wrap gap-1">{r.poStatus.shipments.map((s) => <span key={s.code} className="opw-wh" title={s.code}>{s.code.split('/').at(-1)} · {OPW_PO_STATUS[s.status]?.label ?? s.status}</span>)}</span>}
                  <span className="flex flex-wrap items-center gap-1.5">{T.DISPATCH} {day(r.dispatchDate)}<CriticalTag r={r} /></span>
                </div>
              )
            }} />
          </section>
        )
      })}
    </Board>
  )
}

// ---- lists --------------------------------------------------------------------------------------------------------------
/** Open / closed by key. `all` = every key, for Expand all. */
function useOpenSet(all: string[], first: string[]) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(first))
  const flip = (k: string) => setOpen((o) => { const n = new Set(o); if (!n.delete(k)) n.add(k); return n })
  const bar = (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" onClick={() => setOpen(new Set(all))}>{T.EXPAND}</Button>
      <Button variant="ghost" onClick={() => setOpen(new Set())}>{T.COLLAPSE}</Button>
    </div>
  )
  return { open, flip, bar }
}
const Arrow = ({ open }: { open: boolean }) => (open ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronRight className="size-3.5 shrink-0" />)

function GroupBox({ title, help, count, side, open, onFlip, actions, children }: { title: string; help: string; count: string; side: string; open: boolean; onFlip: () => void; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="opw-box" aria-label={title}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
        <button type="button" aria-expanded={open} onClick={onFlip} className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left text-[13px]">
          <Arrow open={open} /><span className="font-semibold">{title}</span><span className="opw-count">{count}</span><span className="text-ink-600">{help}</span>
        </button>
        <span className="tnum text-[12.5px] font-semibold text-crit">{side}</span>
        {actions}
      </div>
      {open && children}
    </section>
  )
}

/** The rows of one group, a few at first, with one row opening under it. */
function Rows<X>({ items, id, head, cells, detail }: { items: X[]; id: (x: X) => string; head: [string, boolean?][]; cells: (x: X) => ReactNode[]; detail: (x: X) => ReactNode }) {
  const [shown, setShown] = useState<number>(P.FIRST)
  const [openId, setOpenId] = useState('')
  return (
    <>
      <div className="overflow-x-auto">
        <table className="opw-table">
          <thead><tr>{head.map(([h, right]) => <th key={h} className={right ? 'text-right' : 'text-left'}>{h}</th>)}</tr></thead>
          <tbody>
            {items.slice(0, shown).map((x) => {
              const k = id(x), on = openId === k
              return [
                <tr key={k} className={on ? 'opw-hl' : ''}>
                  {cells(x).map((c, i) => (
                    <td key={head[i][0]} className={head[i][1] ? 'tnum text-right' : ''}>
                      {i === 0 ? <button type="button" aria-expanded={on} onClick={() => setOpenId(on ? '' : k)} className="flex items-start gap-1.5 text-left"><Arrow open={on} /><span>{c}</span></button> : c}
                    </td>
                  ))}
                </tr>,
                on && <tr key={`${k}-more`}><td colSpan={head.length}>{detail(x)}</td></tr>,
              ]
            })}
          </tbody>
        </table>
      </div>
      {items.length > shown && <div className="px-3 py-2"><Button variant="ghost" onClick={() => setShown(shown + P.STEP)}>{T.MORE(items.length - shown)}</Button></div>}
    </>
  )
}

function PoList<R extends PartialRow>({ groups, buttons, onOpen }: { groups: PartialGroup<R>[]; buttons: (g: PartialGroup<R>) => ReactNode; onOpen: (r: R) => void }) {
  const { open, flip, bar } = useOpenSet(groups.map((g) => g.key), groups.slice(0, 1).map((g) => g.key))
  return (
    <div className="space-y-3">
      {bar}
      {groups.map((g) => (
        <GroupBox key={g.key} title={g.label} help={g.help} count={num(g.list.length)} side={CARD.AT_RISK(inr(g.loss))} open={open.has(g.key)} onFlip={() => flip(g.key)} actions={buttons(g)}>
          <Rows items={g.list} id={(r) => String(r.uid)}
            head={[['PO'], ['Channel · location'], ['PO status'], [T.DISPATCH], [T.VALUE, true], [T.FILL, true], [T.REC]]}
            cells={(r) => [<Mono key="p">{r.poNumber}</Mono>, `${r.channel} · ${r.location ?? '—'}`, <StatusTag key="s" r={r} />, day(r.dispatchDate), inr(r.oLossPo ?? 0), r.oFillNow === null ? '—' : `${r.oFillNow}%`,
              <span key="r" className="inline-flex flex-wrap items-center gap-1.5">{r.recText}<CriticalTag r={r} /></span>]}
            detail={(r) => <PoLines uid={r.uid} onOpen={() => onOpen(r)} />} />
        </GroupBox>
      ))}
    </div>
  )
}

/** A PO's short SKUs, from the engine's own split. */
function PoLines({ uid, onOpen }: { uid: number; onOpen: () => void }) {
  const q = useQuery({ queryKey: ['po-working', 'engine-po', uid], queryFn: ({ signal }) => getOpwEnginePo(uid, signal) })
  if (q.error) return <OpwNote tone="crit" icon={<AlertTriangle />}>{errorText(q.error)}</OpwNote>
  if (!q.data) return <OpwLoading rows={2} />
  const open = (q.data.lines ?? []).filter((l) => l.remaining > 0)
  const short = open.filter((l) => l.remaining > l.now).sort((a, b) => (b.remaining - b.now) * b.unitPrice - (a.remaining - a.now) * a.unitPrice)
  return (
    <div className="space-y-2">
      <div className="opw-box">
        <table className="opw-table">
          <thead><tr><th className="text-left">SKU</th>{['Required', 'Available', 'Coming in time', 'Transfer', 'Loss'].map((h) => <th key={h} className="text-right">{h}</th>)}</tr></thead>
          <tbody>
            {short.map((l) => (
              <tr key={l.sku}>
                <td><Mono>{l.sku}</Mono></td><td className="tnum text-right">{num(l.remaining)}</td><td className="tnum text-right font-semibold text-crit">{num(l.now)}</td>
                <td className="tnum text-right">{num(l.coming.reduce((a, c) => a + c.qty, 0))}</td>
                <td className="tnum text-right">{num(l.transfers.reduce((a, t) => a + t.qty, 0))}{l.transfers.length > 0 && <span className="block text-[11px] text-ink-600">{l.transfers.map((t) => t.from).join(', ')}</span>}</td>
                <td className="tnum text-right font-semibold">{inr((l.remaining - l.now) * l.unitPrice)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-600">{T.FULL_LINES(open.length - short.length)}<Button onClick={onOpen}>{T.OPEN}</Button></div>
    </div>
  )
}

function SkuList<R extends PartialRow>({ sections, poOf, onOpen, buttons }: { buttons: (s: SkuGroupRow) => ReactNode; sections: { key: string; label: string; help: string; list: SkuGroupRow[]; value: number }[]; poOf: Map<number, R>; onOpen: (r: R) => void }) {
  const { open, flip, bar } = useOpenSet(sections.map((s) => s.key), sections.slice(0, 1).map((s) => s.key))
  return (
    <div className="space-y-3">
      {bar}
      {sections.map((s) => (
        <GroupBox key={s.key} title={s.label} help={s.help} count={T.SKUS(s.list.length)} side={CARD.AT_RISK(inr(s.value))} open={open.has(s.key)} onFlip={() => flip(s.key)}>
          <Rows items={s.list} id={(x) => x.sku}
            head={[['SKU'], [T.SHORT, true], [T.VALUE, true], [T.NEXT], [T.AVAIL_REQ], ['POs', true]]}
            cells={(x) => [<span key="s"><Mono>{x.sku}</Mono><span className="block text-[12px] text-ink-600">{x.name}</span></span>, <b key="q" className="text-crit">{num(x.short)}</b>, <b key="v">{inr(x.value)}</b>, nextText(x), <Warehouses key="w" s={x} />, num(x.pos.length)]}
            detail={(x) => <div className="space-y-2">{buttons(x)}<SkuPos s={x} poOf={poOf} onOpen={onOpen} /></div>} />
        </GroupBox>
      ))}
    </div>
  )
}

function SkuPos<R extends PartialRow>({ s, poOf, onOpen }: { s: SkuGroupRow; poOf: Map<number, R>; onOpen: (r: R) => void }) {
  const [shown, setShown] = useState<number>(P.FIRST)
  useEffect(() => setShown(P.FIRST), [s.sku])
  return (
    <div className="opw-box">
      <table className="opw-table">
        <thead><tr>{['PO', 'Channel · location', 'Warehouse', T.DISPATCH].map((h) => <th key={h} className="text-left">{h}</th>)}{['Required', 'Available', 'Loss'].map((h) => <th key={h} className="text-right">{h}</th>)}<th className="text-left">{T.REC}</th></tr></thead>
        <tbody>
          {s.pos.slice(0, shown).map((p) => {
            const r = poOf.get(p.uid)
            return r && (
              <tr key={p.uid}>
                <td><button type="button" className="text-left text-primary hover:underline" onClick={() => onOpen(r)}><Mono>{r.poNumber}</Mono></button></td>
                <td>{r.channel} · {r.location ?? '—'}</td><td><Mono>{r.warehouse}</Mono></td><td>{day(r.dispatchDate)}</td>
                <td className="tnum text-right">{num(p.required)}</td><td className="tnum text-right text-crit">{num(p.now)}</td><td className="tnum text-right font-semibold">{inr(p.loss)}</td><td>{r.recText}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {s.pos.length > shown && <div className="px-3 py-2"><Button variant="ghost" onClick={() => setShown(shown + P.STEP)}>{T.MORE(s.pos.length - shown)}</Button></div>}
    </div>
  )
}
