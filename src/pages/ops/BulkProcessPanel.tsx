import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Check, Copy } from 'lucide-react'
import { GroupedSelect } from '../../components/pickers'
import { getBulkProcessOptions, hideBulkCustomer, processBulkOrder, type BulkCodeDiffers, type BulkCustomerMatch, type BulkOrderFull, type BulkReceiverOption } from '../../api/bulkOrders'
import { BULK_CODE_DIFFERS, BULK_FIXED_PRICE, BULK_LIMIT, BULK_PAYMENT, BULK_TEXT, BULK_UNIWARE_TEXT } from '../../constants/bulkOrders'
import { ApiError } from '../../api/client'
import { ChannelSelect } from './ChannelSelect'
import { copyText } from '../../lib/clipboard'
import { rupees } from '../../lib/bulkPrice'
import { errorText } from '../../lib/friendlyError'
import { createOffOf, useSoSettings } from '../../lib/soActions'
import { LOSES_QUANTITY_CHANNELS, UNIWARE_CREATE_TEXT } from '../../constants/poReview'

/*
 * Bulk Orders step 3b (2026-11-12, POST_FG PO Processing & Review > Bulk Orders, PO review editors): an APPROVED
 * order -> warehouse + Uniware channel + Uniware customer code (typed: the person creates the customer in Uniware first)
 * -> Create sale order (a normal saved PO: Processed tab, PO Overview; no Verify step). Payment is shown, never blocks.
 * Marketing (2026-11-13): the same panel; every unit at MARKETING_UNIT_PRICE (BULK_FIXED_PRICE; ₹0.01 since v2).
 * Address book (2026-11-13, user: "fill it, but they have to create the sale order by checking"): every processed
 * order saves its delivery address + channel + code (both types). The SAME delivery address seen before -> channel + code
 * FILLED from the newest one, and "Create sale order" waits for the tick "I checked ...". Same GSTIN / name + pincode =
 * suggestions only ("Use" fills them, the same tick then). "Don't suggest" hides a saved one (never deleted).
 * 2026-12-02 (user): the WAREHOUSE decides the sale order: mother = B2B (customer code required, Uniware takes the
 * address from the customer), child = no code needed (Create in Uniware sends the order's address). Every processed
 * address is saved (also without a code) and fills in next time; one code per address: another code asks first.
 * 2026-12-03 (user: "like the D2C order"): several receivers = one sale order PER RECEIVER: each receiver's own code box
 * (filled from its saved address) + Copy address; the order-level code / suggestions are not used then.
 * 2026-12-04 (user: "each address can go from a separate warehouse"; every address gets all its own items): a warehouse
 * per receiver row (starts as the warehouse above); mother / child and the code rule follow each row's own warehouse.
 */

const input = 'w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] outline-none focus:border-primary'
const day = (s: string) => new Date(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
const oneLine = (a: { line: string; city: string | null; pincode: string | null } | null) => (a ? [a.line, a.city, a.pincode].filter(Boolean).join(', ') : '')

/** Channel + code being typed, and the saved one they came from (null = typed by hand). */
interface Pick { uniwareChannel: string; customerCode: string; fromId: string | null }

export function BulkProcessPanel({ d, onDone }: { d: BulkOrderFull; onDone: (r: BulkOrderFull) => void }) {
  const qc = useQueryClient()
  const key = ['bulk', 'process-options', d.id]
  const opts = useQuery({ queryKey: key, queryFn: () => getBulkProcessOptions(d.id) })
  const customers = useMemo(() => opts.data?.customers ?? [], [opts.data])
  // starts empty (user 2026-11-25: no default); '— None —' in the list clears it again
  const [facilityCode, setFacility] = useState('')
  // null = not touched: the newest saved code of the same delivery address is used (filled)
  const [picked, setPicked] = useState<Pick | null>(null)
  const auto = customers[0]?.matchedBy === 'address' ? customers[0] : null
  // 2026-12-02: no saved address -> the Uniware channel of the order's type + brand (still editable)
  const depChannel = opts.data?.typeChannel ?? ''
  // a saved address may carry a channel Uniware never took (typed wrong once): not suggested again
  const channels = opts.data?.channels ?? []
  const savedChannel = (c: BulkCustomerMatch) => (c.uniwareChannel && (!channels.length || channels.includes(c.uniwareChannel)) ? c.uniwareChannel : depChannel)
  const f: Pick = picked ?? (auto ? { uniwareChannel: savedChannel(auto), customerCode: auto.customerCode ?? '', fromId: auto.id } : { uniwareChannel: depChannel, customerCode: '', fromId: null })
  const from = customers.find((c) => c.id === f.fromId) ?? null
  // still the saved values (with a saved code) -> the person must tick that they checked them
  const fromSaved = from !== null && !!from.customerCode && savedChannel(from) === f.uniwareChannel.trim() && from.customerCode === f.customerCode.trim()
  const [checkedFor, setCheckedFor] = useState<string | null>(null)
  const checked = fromSaved && checkedFor === `${from.id}|${f.uniwareChannel}|${f.customerCode}`
  const [askHide, setAskHide] = useState<string | null>(null)
  const [error, setError] = useState('')
  // 2026-12-02: the address already has another code -> the person picks (use the saved one / save the new one)
  const [differs, setDiffers] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  // 2026-12-03: several receivers: typed codes per receiver (missing = the saved one), and which receivers differ
  const recs = useMemo(() => opts.data?.receivers ?? [], [opts.data])
  const several = recs.length > 1
  const [recCodes, setRecCodes] = useState<Record<number, string>>({})
  const codeOf = (r: BulkReceiverOption) => recCodes[r.receiverNo] ?? r.savedCode ?? ''
  // 2026-12-04: each receiver's own warehouse; not changed = the warehouse above
  const [recWh, setRecWh] = useState<Record<number, string>>({})
  const whOf = (r: BulkReceiverOption) => recWh[r.receiverNo] || facilityCode
  const [recDiffers, setRecDiffers] = useState<BulkCodeDiffers[] | null>(null)
  const [copiedNo, setCopiedNo] = useState<number | null>(null)
  // 2026-12-03 (user): straight into Uniware from here (only when Create in Uniware is switched on); ticked by default
  const createOff = createOffOf(useSoSettings().data)
  const canUniware = !!d.uniware?.createEnabled && createOff === null
  const [toUniware, setToUniware] = useState(true)

  const go = useMutation({
    mutationFn: (replaceCode: boolean) => processBulkOrder(d.id, {
      facilityCode, uniwareChannel: f.uniwareChannel.trim(), customerCode: several ? '' : f.customerCode.trim(), ...(replaceCode ? { replaceCode: true } : {}),
      ...(several ? { receivers: recs.map((r) => ({ receiverNo: r.receiverNo, customerCode: codeOf(r).trim() || null, facilityCode: whOf(r) })) } : {}),
      ...(canUniware && toUniware ? { createInUniware: true } : {}),
    }),
    onSuccess: (r) => { setError(''); setDiffers(null); setRecDiffers(null); onDone(r) },
    onError: (e: Error) => {
      if (several && e instanceof ApiError && e.code === BULK_CODE_DIFFERS && Array.isArray(e.details)) { setError(''); setRecDiffers(e.details as BulkCodeDiffers[]); return }
      const saved = e instanceof ApiError && e.code === BULK_CODE_DIFFERS ? customers.find((c) => c.matchedBy === 'address' && c.customerCode)?.customerCode ?? null : null
      if (saved) { setError(''); setDiffers(saved) } else setError(errorText(e))
    },
  })
  const hide = useMutation({
    mutationFn: (c: BulkCustomerMatch) => hideBulkCustomer(c.id),
    onSuccess: (_r, c) => {
      setAskHide(null)
      // the hidden one was in the fields: empty them (the next saved one of the address fills in by itself)
      if (f.fromId === c.id) setPicked(picked ? { uniwareChannel: '', customerCode: '', fromId: null } : null)
      void qc.invalidateQueries({ queryKey: key })
    },
    onError: (e: Error) => setError(errorText(e)),
  })
  // 2026-12-02: a mother warehouse = B2B, the customer code is required; a child warehouse may leave it empty
  const groupOf = (code: string) => opts.data?.facilities.find((w) => w.code === code)?.group ?? null
  const group = groupOf(facilityCode)
  const needsCode = group === 'mother'
  // several receivers: each row's own warehouse decides whether its code is needed
  const needsCodeFor = (r: BulkReceiverOption) => groupOf(whOf(r)) === 'mother'
  const ready = !!facilityCode && !!f.uniwareChannel.trim() && (several
    ? recs.every((r) => !!whOf(r) && (!needsCodeFor(r) || !!codeOf(r).trim()))
    : (!needsCode || !!f.customerCode.trim()) && (!fromSaved || checked))
  const recAddress = (r: BulkReceiverOption) => [r.name, r.address.line, r.address.city, r.address.state, r.address.pincode, r.phone].filter(Boolean).join(', ')
  const copyRec = async (r: BulkReceiverOption) => { if (await copyText(recAddress(r))) { setCopiedNo(r.receiverNo); setTimeout(() => setCopiedNo(null), 1500) } }
  const addressText = [d.receiverName, d.location.address.line, d.location.address.city, d.location.address.state, d.location.address.pincode, d.receiverPhone].filter(Boolean).join(', ')
  const copyAddress = async () => { if (await copyText(addressText)) { setCopied(true); setTimeout(() => setCopied(false), 1500) } }
  // 2026-11-25: two groups, mother (MWH) and child (D2C / MWH under a mother); search looks through both
  const warehouses = useMemo(() => {
    const item = (w: { code: string; name: string | null; parentCode: string | null }) => ({ value: w.code, label: [w.code, w.name, w.parentCode ? `under ${w.parentCode}` : null].filter(Boolean).join(' · ') })
    const all = opts.data?.facilities ?? []
    return [
      { label: BULK_TEXT.WH_MOTHER, items: all.filter((w) => w.group === 'mother').map(item) },
      { label: BULK_TEXT.WH_CHILD, items: all.filter((w) => w.group === 'child').map(item) },
    ]
  }, [opts.data])
  const fixed = BULK_FIXED_PRICE[d.type]
  const unpaid = !!d.payment && d.payment.status !== BULK_PAYMENT.VERIFIED && d.payment.status !== BULK_PAYMENT.NOT_NEEDED
  const type = (k: 'uniwareChannel' | 'customerCode', v: string) => setPicked({ ...f, [k]: v })

  return (
    <section className="rounded-md border border-primary/40 bg-primary-soft/30 p-3">
      <h3 className="text-[13px] font-semibold text-ink-900">{BULK_TEXT.PROCESS_TITLE}</h3>
      <p className="mb-3 text-[12px] text-ink-600">{BULK_TEXT.PROCESS_SUB}</p>
      {fixed !== undefined && <p className="mb-3 rounded-md bg-primary-soft px-3 py-1.5 text-[12px] text-ink-600">{BULK_TEXT.FIXED_PRICE_NOTE(rupees(fixed))}</p>}
      {unpaid && <p className="mb-3 rounded-md bg-warn-soft px-3 py-1.5 text-[12px] text-ink-600">{BULK_TEXT.PAYMENT_PENDING_NOTE}</p>}
      {opts.isError && <p className="mb-2 text-[12px] text-crit">{opts.error.message}</p>}

      {!several && customers.length > 0 && (
        <div className="mb-3">
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-400">{BULK_TEXT.SUGGESTED}</div>
          <div className="flex flex-col gap-1.5">
            {customers.map((c) => (
              <div key={c.id} className={`pf-fade-in flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-[12px] transition-colors duration-200 ${c.id === f.fromId ? 'border-primary bg-primary-soft/50' : 'border-line bg-surface'}`}>
                <span className="min-w-0 flex-1">
                  <span className="font-semibold text-ink-900">{c.name}</span>{c.gstin ? ` · ${c.gstin}` : ''}
                  {c.deliveryAddress && <span className="block truncate text-ink-600">{c.receiverName ? `${c.receiverName} · ` : ''}{oneLine(c.deliveryAddress)}</span>}
                  <span className="block text-ink-600">
                    <span className="font-mono">{c.uniwareChannel ?? '—'}</span> · {c.customerCode ? <span className="font-mono">{c.customerCode}</span> : <span className="italic text-ink-400">{BULK_TEXT.NO_CODE_SAVED}</span>} · {BULK_TEXT.USED_TIMES(c.usedCount)} · {BULK_TEXT.LAST_USED(day(c.lastUsedAt))} · <span className={c.matchedBy === 'address' ? 'font-semibold text-ok' : ''}>{BULK_TEXT.MATCHED_BY[c.matchedBy] ?? c.matchedBy}</span>
                  </span>
                </span>
                {askHide === c.id ? (
                  <span className="flex items-center gap-1.5">
                    <span className="text-ink-600">{BULK_TEXT.HIDE_ASK}</span>
                    <button type="button" disabled={hide.isPending} onClick={() => hide.mutate(c)} className="rounded-md border border-crit px-2 py-1 font-semibold text-crit hover:bg-crit-soft disabled:opacity-50">{BULK_TEXT.HIDE_YES}</button>
                    <button type="button" onClick={() => setAskHide(null)} className="rounded-md border border-line px-2 py-1 hover:bg-alt">{BULK_TEXT.HIDE_NO}</button>
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <button type="button" onClick={() => setAskHide(c.id)} className="rounded-md px-2 py-1 text-ink-400 hover:bg-alt hover:text-ink-900">{BULK_TEXT.HIDE}</button>
                    <button type="button" onClick={() => setPicked({ uniwareChannel: savedChannel(c), customerCode: c.customerCode ?? '', fromId: c.id })}
                      className="rounded-md border border-line px-2.5 py-1 font-semibold text-primary hover:bg-primary-soft">{BULK_TEXT.USE}</button>
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        <div className="flex flex-col gap-1">
          <span className="text-[12px] font-medium text-ink-600">{several ? BULK_TEXT.WAREHOUSE_ALL : BULK_TEXT.WAREHOUSE}</span>
          {/* 2026-11-25: Mother warehouses (MWH) and Child warehouses, each a group; search looks through both */}
          <GroupedSelect value={facilityCode} onChange={setFacility} groups={warehouses} emptyLabel={BULK_TEXT.WH_NONE} placeholder={opts.isLoading ? BULK_TEXT.LOADING : BULK_TEXT.PICK_WAREHOUSE} />
          {group && !several && <span className="text-[11px] text-ink-400">{group === 'mother' ? BULK_TEXT.KIND_B2B : BULK_TEXT.KIND_ADDRESS}</span>}
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[12px] font-medium text-ink-600">{BULK_TEXT.UNIWARE_CHANNEL}</span>
          <ChannelSelect value={f.uniwareChannel} options={channels} onChange={(v) => type('uniwareChannel', v)} />
          {!!depChannel && !f.fromId && f.uniwareChannel === depChannel && <span className="text-[11px] text-ink-400">{BULK_TEXT.CHANNEL_FROM_TYPE}</span>}
        </div>
        {!several && (
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium text-ink-600">{BULK_TEXT.CUSTOMER_CODE}{!needsCode && <span className="ml-1 font-normal text-ink-400">{BULK_TEXT.OPTIONAL}</span>}</span>
            <input className={`${input} font-mono`} maxLength={100} value={f.customerCode} onChange={(e) => type('customerCode', e.target.value)} />
          </label>
        )}
      </div>
      {/* 2026-12-03: several receivers = one sale order each: a code per receiver (saved one filled) + Copy address */}
      {several && (
        <div className="pf-fade-in mt-3">
          <div className="text-[12px] font-semibold text-ink-900">{BULK_TEXT.SO_RECEIVERS_TITLE(recs.length)}</div>
          <p className="mb-1.5 text-[11px] text-ink-400">{BULK_TEXT.SO_RECEIVERS_SUB} {BULK_TEXT.SO_RECEIVERS_SUB_WH}</p>
          <div className="flex flex-col gap-1.5">
            {recs.map((r) => (
              <div key={r.receiverNo} className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-[12px]">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold text-ink-900">{r.receiverNo}. {r.name}</span> · {BULK_TEXT.RECEIVER_UNITS(r.units)}
                  <span className="block truncate text-ink-600">{recAddress(r)}</span>
                </span>
                {/* 2026-12-04: this address's own warehouse (starts as the warehouse above) */}
                <span className="flex w-60 flex-col gap-0.5" aria-label={BULK_TEXT.RECEIVER_WAREHOUSE(r.receiverNo)}>
                  <GroupedSelect value={whOf(r)} onChange={(v) => setRecWh({ ...recWh, [r.receiverNo]: v })} groups={warehouses} emptyLabel={BULK_TEXT.WH_NONE} placeholder={BULK_TEXT.PICK_WAREHOUSE} />
                  {groupOf(whOf(r)) && <span className="text-[11px] text-ink-400">{groupOf(whOf(r)) === 'mother' ? BULK_TEXT.WH_MOTHER : BULK_TEXT.WH_CHILD}</span>}
                </span>
                <span className="flex flex-col gap-0.5">
                  <input aria-label={`${BULK_TEXT.CUSTOMER_CODE} ${r.receiverNo}`} placeholder={needsCodeFor(r) ? BULK_TEXT.CUSTOMER_CODE : `${BULK_TEXT.CUSTOMER_CODE} ${BULK_TEXT.OPTIONAL}`}
                    className={`${input} w-48 font-mono ${needsCodeFor(r) && !codeOf(r).trim() ? 'border-warn' : ''}`} maxLength={100} value={codeOf(r)}
                    onChange={(e) => { setRecCodes({ ...recCodes, [r.receiverNo]: e.target.value }); setRecDiffers(null) }} />
                  {!!r.savedCode && codeOf(r).trim() === r.savedCode && <span className="text-[11px] text-ok">{BULK_TEXT.SAVED_CODE}</span>}
                </span>
                <button type="button" onClick={() => void copyRec(r)} className="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1 font-semibold text-primary hover:bg-primary-soft">
                  {copiedNo === r.receiverNo ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}{copiedNo === r.receiverNo ? BULK_TEXT.COPIED : BULK_TEXT.COPY_ADDRESS}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {recDiffers && (
        <div role="alert" className="pf-fade-in mt-3 rounded-md border border-warn/40 bg-warn-soft/70 px-3 py-2 text-[12px] text-ink-900">
          <p>{BULK_TEXT.CODES_DIFFER}</p>
          <ul className="mt-1 list-disc pl-5">
            {recDiffers.map((x) => <li key={x.receiverNo ?? 0}>{BULK_TEXT.CODE_DIFFERS_ROW(recs.find((r) => r.receiverNo === x.receiverNo)?.name ?? String(x.receiverNo), x.savedCode, x.typedCode)}</li>)}
          </ul>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => { setRecCodes({ ...recCodes, ...Object.fromEntries(recDiffers.map((x) => [x.receiverNo ?? 0, x.savedCode])) }); setRecDiffers(null) }} className="rounded-md border border-line bg-surface px-2.5 py-1 font-semibold text-primary hover:bg-primary-soft">{BULK_TEXT.USE_SAVED_CODES}</button>
            <button type="button" disabled={go.isPending} onClick={() => go.mutate(true)} className="rounded-md border border-warn px-2.5 py-1 font-semibold text-ink-900 hover:bg-warn-soft disabled:opacity-50">{BULK_TEXT.SAVE_NEW_CODES}</button>
          </div>
        </div>
      )}
      {/* 2026-11-25 (user): a big order from a child warehouse = a clear heads-up, never a block */}
      {d.totalUnits > BULK_LIMIT.MOTHER_WARN_UNITS && opts.data?.facilities.find((w) => w.code === facilityCode)?.group === 'child' && (
        <div role="alert" className="pf-fade-in flex items-start gap-2.5 rounded-lg border border-warn/40 bg-warn-soft/70 px-3.5 py-2.5">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" />
          <div>
            <div className="text-[13px] font-semibold text-ink-900">{BULK_TEXT.WH_CHILD_WARN_TITLE}</div>
            <div className="text-[12.5px] text-ink-600">{BULK_TEXT.WH_CHILD_WARN(d.totalUnits, facilityCode)}</div>
          </div>
        </div>
      )}

      {/* 2026-12-02: mother warehouse, no code for this address yet -> create the customer in Uniware (copy the address) */}
      {!several && needsCode && !f.customerCode.trim() && (
        <div className="pf-fade-in mt-3 flex flex-wrap items-center gap-2 rounded-md border border-primary/30 bg-primary-soft/50 px-3 py-2 text-[12px] text-ink-600">
          <span className="min-w-0 flex-1">{BULK_TEXT.NO_CODE_YET}<span className="mt-0.5 block truncate font-mono text-ink-900">{addressText}</span></span>
          <button type="button" onClick={() => void copyAddress()} className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2.5 py-1 font-semibold text-primary hover:bg-primary-soft">
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}{copied ? BULK_TEXT.COPIED : BULK_TEXT.COPY_ADDRESS}
          </button>
        </div>
      )}
      {differs && (
        <div role="alert" className="pf-fade-in mt-3 rounded-md border border-warn/40 bg-warn-soft/70 px-3 py-2 text-[12px] text-ink-900">
          <p>{BULK_TEXT.CODE_DIFFERS(differs, f.customerCode.trim())}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => { setPicked({ ...f, customerCode: differs }); setDiffers(null) }} className="rounded-md border border-line bg-surface px-2.5 py-1 font-semibold text-primary hover:bg-primary-soft">{BULK_TEXT.USE_SAVED(differs)}</button>
            <button type="button" disabled={go.isPending} onClick={() => go.mutate(true)} className="rounded-md border border-warn px-2.5 py-1 font-semibold text-ink-900 hover:bg-warn-soft disabled:opacity-50">{BULK_TEXT.SAVE_NEW(f.customerCode.trim())}</button>
          </div>
        </div>
      )}
      {!several && fromSaved && (
        <div key={from.id} className="pf-fade-in mt-3 rounded-md border border-warn/40 bg-warn-soft/60 px-3 py-2 text-[12px] text-ink-600">
          <p>{BULK_TEXT.FILLED_FROM(from.usedCount, day(from.lastUsedAt))}</p>
          <label className="mt-1.5 flex cursor-pointer items-center gap-2 font-medium text-ink-900">
            <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={checked}
              onChange={(e) => setCheckedFor(e.target.checked ? `${from.id}|${f.uniwareChannel}|${f.customerCode}` : null)} />
            {BULK_TEXT.CHECKED}
          </label>
        </div>
      )}
      {createOff !== null && (
        <p className="mt-3 rounded-md bg-warn-soft px-3 py-1.5 text-[12px] text-warn">{LOSES_QUANTITY_CHANNELS.includes(f.uniwareChannel.trim()) ? UNIWARE_CREATE_TEXT.OFF_WAIT(1) : UNIWARE_CREATE_TEXT.OFF(createOff)}</p>
      )}
      {canUniware && (
        <label className="mt-3 flex cursor-pointer items-start gap-2 text-[12px] text-ink-900">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-primary)]" checked={toUniware} onChange={(e) => setToUniware(e.target.checked)} />
          <span><span className="font-medium">{BULK_UNIWARE_TEXT.TICK}</span><span className="block text-[11px] text-ink-400">{BULK_UNIWARE_TEXT.TICK_HINT}</span></span>
        </label>
      )}
      {error && <p className="mt-2 rounded-md bg-crit-soft px-3 py-1.5 text-[12px] text-crit">{error}</p>}
      <div className="mt-3 flex justify-end">
        <button type="button" disabled={!ready || go.isPending || !!differs || !!recDiffers} onClick={() => go.mutate(false)}
          className="rounded-md bg-primary px-3 py-1.5 text-[12px] font-semibold text-white transition-opacity duration-200 disabled:opacity-50">{go.isPending ? BULK_TEXT.CREATING : BULK_TEXT.CREATE_SALE_ORDER}</button>
      </div>
    </section>
  )
}
