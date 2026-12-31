import { useState } from 'react'
import { SelectBox } from '../../components/pickers'
import { BULK_TEXT } from '../../constants/bulkOrders'

/** A bulk order's Uniware channel: picked from the known ones (2026-12-31: a name typed wrong = Uniware refuses the order); a
 *  new one can still be typed, on purpose. */
export function ChannelSelect({ value, options, onChange }: { value: string; options: readonly string[]; onChange: (v: string) => void }) {
  const [typing, setTyping] = useState(false)
  if (typing || !options.length) {
    return (
      <>
        <input autoFocus={typing} className="h-9 w-full rounded-[var(--radius)] border border-line bg-surface px-3 font-mono text-[13px] outline-none focus:border-primary" maxLength={100} value={value} onChange={(e) => onChange(e.target.value)} />
        {typing && (
          <span className="text-[11px] text-warn">
            {BULK_TEXT.CHANNEL_OTHER_HINT}{' '}
            <button type="button" className="font-semibold text-primary hover:underline" onClick={() => { setTyping(false); onChange('') }}>{BULK_TEXT.CHANNEL_BACK}</button>
          </span>
        )}
      </>
    )
  }
  return (
    <SelectBox value={value} options={[...options, BULK_TEXT.CHANNEL_OTHER]} allowEmpty={false} placeholder={BULK_TEXT.CHANNEL_PICK}
      onChange={(v) => { if (v === BULK_TEXT.CHANNEL_OTHER) { setTyping(true); onChange('') } else onChange(v) }} />
  )
}
