import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Badge, Button, Card, SubTabs } from '../../../../components/ui'
import { SelectBox } from '../../../../components/pickers'
import { DASH_SHEET, DASH_STOCK, DASH_TEXT, type DashMetric, type DashScope } from '../../../../constants/intransit'
import { PA_KIND_COLOR, PA_TEXT, paStageColor } from '../../../../constants/planningAnalytics'
import { SR_OUT_PREFIX, SR_SEARCH_DELAY_MS, SR_STATE_COLOR, SR_STATE_LABEL, SR_STATES, SR_TABS, SR_TEXT, type SrState, type SrTab } from '../../../../constants/stockReport'
import { checkCards, filterRows, notFresh, optionsOf, SR_DEFAULT_FILTER, type SrFilter } from '../../../../lib/stockReport'
import type { DashKind } from '../../../../lib/sheet35'
import { istDateTime } from '../../../../lib/time'
import { Label } from '../../../analytics/shared'
import { dayLabel, type OpenCsv } from '../../intransit/shared'
import { n } from '../intransit/format'
import { waitFor } from '../intransit/Overview'
import { accent, ColorToggle, Note } from '../intransit/parts'
import { sheetName, type Dashboard } from '../intransit/useDashboard'
import { Swatch } from './StackedBars'
import { ChecksTab, HowTab, LocationsTab, OverviewTab, SkusTab, type TabProps } from './Tabs'

/*
 * Planning Analytics > Stock report (2026-12-17, plan planning-analytics-plan-v2 P2): the old "Stock Report Explorer"
 * on the page's own data, no upload: the rollups the Overview already worked out from the day's Sheet35(2) (no second
 * parse) and the build's stored figures. One report at a time (B2C and B2B are never summed; with Both, its own toggle).
 * Filters: mail row, location, row states (Counted by default; the others shown apart, never added), stock types, search.
 */

const stockLabel = (s: string) => (s === DASH_STOCK.SOH ? DASH_TEXT.SOH : s === DASH_STOCK.INTRANSIT ? `${PA_TEXT.IN_TRANSIT} (Intransit)` : s)

/** A filter chip; when on it takes its own colour (the stock type's / the row state's). */
function Chip({ on, color, onClick, children }: { on: boolean; color: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} style={accent(color)}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${on ? 'pa-tint pa-ink' : 'border-line text-ink-400 hover:bg-alt'}`}>
      {children}
    </button>
  )
}

function Header({ dash, kind }: { dash: Dashboard; kind: DashKind }) {
  const day = dash.day.data!
  const shown = day[kind].shown
  const roll = kind === 'b2c' ? dash.b2cRoll.data : dash.b2bRoll.data
  if (!shown) return <Note tone="warn">{SR_TEXT.NO_BUILD(kind === 'b2c' ? 'B2C' : 'B2B')}</Note>
  const stale = kind === 'b2c' ? notFresh('b2c', day.b2c) : notFresh('b2b', day.b2b)
  const warnings = (day[kind].warnings ?? []).length
  const stored = day[kind].sheetRows?.[DASH_SHEET]
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-ink-600">
      <span className="pa-chip" style={accent(PA_KIND_COLOR[kind])}>{kind === 'b2c' ? 'B2C' : 'B2B'} {SR_TEXT.REPORT.toLowerCase()} #{shown.runId}</span>
      <span className="font-medium text-ink-900">{dayLabel(shown.day)}</span>
      {shown.finishedAt && <span>{SR_TEXT.BUILT} {istDateTime(shown.finishedAt)}</span>}
      {typeof stored === 'number' ? <span>{SR_TEXT.ROWS(n(stored))}</span> : roll && <span>{SR_TEXT.LINES(n(roll.skus.length))}</span>}
      <Badge tone={stale ? 'warn' : 'ok'}>{stale ? SR_TEXT.NOT_FRESH(stale) : SR_TEXT.FRESH}</Badge>
      {warnings > 0 && <Badge tone="warn">{SR_TEXT.WARNINGS(warnings)}</Badge>}
    </div>
  )
}

function KindView({ dash, kind, metric, onSku, openCsv }: { dash: Dashboard; kind: DashKind; metric: DashMetric; onSku: (sku: string) => void; openCsv: OpenCsv }) {
  const day = dash.day.data!
  const shown = day[kind].shown
  const roll = kind === 'b2c' ? dash.b2cRoll.data : dash.b2bRoll.data
  const [tab, setTab] = useState<SrTab>('overview')
  const [f, setF] = useState<SrFilter>(SR_DEFAULT_FILTER)
  const [text, setText] = useState('')
  useEffect(() => {
    const id = setTimeout(() => setF((x) => (x.q === text ? x : { ...x, q: text })), SR_SEARCH_DELAY_MS)
    return () => clearTimeout(id)
  }, [text])

  const all = useMemo(() => roll?.skus ?? [], [roll])
  const opts = useMemo(() => optionsOf(all, kind, f.group), [all, kind, f.group])
  const rows = useMemo(() => filterRows(all, kind, f), [all, kind, f])
  const anyState = useMemo(() => filterRows(all, kind, f, 'states'), [all, kind, f])
  const states: readonly SrState[] = kind === 'b2c' ? SR_STATES : SR_STATES.filter((s) => s !== 'unsynced')
  const stateLabel = (s: SrState) => SR_STATE_LABEL[kind][s]
  const partLabel = (p: string) => (p.startsWith(SR_OUT_PREFIX) ? `${stateLabel(p.slice(SR_OUT_PREFIX.length) as SrState)} (${SR_TEXT.NOT_COUNTED})` : stockLabel(p))
  const toggleState = (s: SrState) => setF((x) => ({ ...x, states: x.states.includes(s) ? x.states.filter((y) => y !== s) : [...x.states, s] }))
  const toggleStock = (s: string) => setF((x) => {
    const on = x.stocks ?? opts.stocks
    const next = on.includes(s) ? on.filter((y) => y !== s) : [...on, s]
    return { ...x, stocks: next.length === opts.stocks.length ? null : next }
  })
  const clear = () => { setF(SR_DEFAULT_FILTER); setText('') }
  const isDefault = !text && !f.q && !f.group && !f.location && !f.stocks && f.states.length === 1 && f.states[0] === 'counted'
  const saved = (day.b2b.files ?? []).map(sheetName)
  const cards = checkCards(kind, day[kind].sheetRows, kind === 'b2b' ? saved : [])
  const withRows = cards.filter((c) => (c.rows ?? 0) > 0).length

  const props: TabProps = {
    dash, kind, metric, roll, rows, anyState, filter: f, partLabel, stateLabel, stockLabel, onSku,
    setGroup: (g) => setF((x) => ({ ...x, group: g, location: '' })),
    setLocation: (l) => setF((x) => ({ ...x, location: l })),
    toggleState,
  }
  const needsRoll = tab === 'overview' || tab === 'skus' || tab === 'locations'

  return (
    <div className="space-y-4">
      <Card className="p-3"><Header dash={dash} kind={kind} /></Card>
      {shown && roll && (
        <Card className="space-y-3 p-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-56"><Label>{kind === 'b2c' ? SR_TEXT.GROUP_B2C : SR_TEXT.GROUP_B2B}</Label>
              <SelectBox value={f.group} options={opts.groups} placeholder={SR_TEXT.ALL} onChange={(g) => setF((x) => ({ ...x, group: g, location: '' }))} />
            </div>
            <div className="w-56"><Label>{SR_TEXT.LOCATION}</Label>
              <SelectBox value={f.location} options={opts.locations} placeholder={`${SR_TEXT.ALL} (${n(opts.locations.length)})`} onChange={(l) => setF((x) => ({ ...x, location: l }))} />
            </div>
            <div><Label>{SR_TEXT.SEARCH}</Label>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder={SR_TEXT.SEARCH}
                className="h-[34px] w-56 rounded-md border border-line bg-surface px-2.5 text-[12.5px] text-ink-900 outline-none focus:border-primary" />
            </div>
            <Button variant="ghost" disabled={isDefault} onClick={clear}>{SR_TEXT.CLEAR}</Button>
          </div>
          <div>
            <Label>{SR_TEXT.STATES} · {SR_TEXT.STATES_HINT}</Label>
            <div className="flex flex-wrap items-center gap-1.5">
              <Chip on={f.states.includes('counted')} color={PA_KIND_COLOR[kind]} onClick={() => toggleState('counted')}>{stateLabel('counted')}</Chip>
              <span className="mx-1 h-4 w-px bg-line" aria-hidden />
              {states.filter((s) => s !== 'counted').map((s) => (
                <Chip key={s} on={f.states.includes(s)} color={SR_STATE_COLOR[s as Exclude<SrState, 'counted'>]} onClick={() => toggleState(s)}>
                  <Swatch part={`${SR_OUT_PREFIX}${s}`} />{stateLabel(s)}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <Label>{SR_TEXT.STOCKS}</Label>
            <div className="flex flex-wrap gap-1.5">
              {opts.stocks.map((s) => (
                <Chip key={s} on={!f.stocks || f.stocks.includes(s)} color={paStageColor(s)} onClick={() => toggleStock(s)}><Swatch part={s} />{stockLabel(s)}</Chip>
              ))}
            </div>
          </div>
        </Card>
      )}
      {shown && (
        <>
          <SubTabs value={tab} onChange={setTab} tabs={SR_TABS.map((t) => ({ ...t, accent: PA_KIND_COLOR[kind], ...(t.key === 'checks' ? { count: withRows, danger: withRows > 0 } : {}) }))} />
          {needsRoll && !roll ? waitFor(dash, kind) : (
            <div className="pf-fade-in">
              {tab === 'overview' && <OverviewTab {...props} />}
              {tab === 'skus' && <SkusTab {...props} />}
              {tab === 'locations' && <LocationsTab {...props} />}
              {tab === 'checks' && <ChecksTab kind={kind} runId={shown.runId} cards={cards} openCsv={openCsv} />}
              {tab === 'how' && <HowTab />}
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default function StockReport({ dash, scope, metric, onSku, openCsv }: { dash: Dashboard; scope: DashScope; metric: DashMetric; onSku: (sku: string) => void; openCsv: OpenCsv }) {
  const [own, setOwn] = useState<DashKind>('b2c')
  const kind: DashKind = scope === 'both' ? own : scope
  if (!dash.day.data) return null
  return (
    <div className="space-y-3">
      {scope === 'both' && (
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-ink-400">{SR_TEXT.REPORT}</span>
          <ColorToggle value={own} onChange={setOwn} options={[{ key: 'b2c' as const, label: PA_TEXT.B2C, color: PA_KIND_COLOR.b2c }, { key: 'b2b' as const, label: PA_TEXT.B2B, color: PA_KIND_COLOR.b2b }]} />
        </div>
      )}
      <KindView key={kind} dash={dash} kind={kind} metric={metric} onSku={onSku} openCsv={openCsv} />
    </div>
  )
}
