import { inputCls } from '../../components/kit'
import { FACILITY_REASONS, FACILITY_TEXT as T } from '../../constants/poReview'
import type { FacilityChoice } from '../../lib/facilityPick'

/*
 * Facility selection (2026-12-24, PRD): ship this PO from another warehouse than its location's master one (this PO
 * only). A reason when it differs; 'Also update the channel master' = the location's warehouse changes too (approved
 * with the PO in review; in Processed only Operations Manager / admin / developer). Used by the review panel and the
 * Processed PO panel.
 */


export function FacilityPick({ options, masterCode, billedGstin, value, onChange, disabled, canUpdateMaster = true }: {
  options: { code: string; name: string | null }[]
  /** The location's warehouse in the master (what the PO ships from when nothing is picked). */
  masterCode: string | null
  billedGstin?: string | null
  value: FacilityChoice
  onChange: (v: FacilityChoice) => void
  disabled?: boolean
  canUpdateMaster?: boolean
}) {
  const differs = !!value.code && value.code !== masterCode
  const set = (p: Partial<FacilityChoice>) => onChange({ ...value, ...p })
  const lab = 'mb-1 block text-[11.5px] font-medium text-ink-600'
  return (
    <div className="space-y-2">
      <label className="block">
        <span className={lab}>{T.LABEL}</span>
        <select value={value.code || masterCode || ''} disabled={disabled} onChange={(e) => set({ code: e.target.value })} className={`${inputCls} font-mono`}>
          {options.map((o) => <option key={o.code} value={o.code}>{o.code}{o.code === masterCode ? T.MASTER_MARK : ''}{o.name ? ` · ${o.name}` : ''}</option>)}
        </select>
        <span className="mt-1 block text-[11px] text-ink-400">
          {T.MASTER(masterCode ?? '—')}{billedGstin ? ` · ${T.BILLED(billedGstin)}` : ''}
        </span>
      </label>
      {differs && (
        <div className="space-y-2 rounded-[var(--radius)] border border-warn/40 bg-warn-soft/40 p-2.5">
          <div className="text-[12px] text-ink-900">{T.DIFFERS(masterCode ?? '—', value.code)}</div>
          <label className="block">
            <span className={lab}>{T.REASON}</span>
            <select value={value.reason} disabled={disabled} onChange={(e) => set({ reason: e.target.value })} className={`${inputCls} ${value.reason ? '' : 'border-crit/60'}`}>
              <option value="">{T.PICK_REASON}</option>
              {Object.entries(FACILITY_REASONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={lab}>{T.NOTE}{value.reason === 'other' ? ' *' : ''}</span>
            <input value={value.note} disabled={disabled} maxLength={500} onChange={(e) => set({ note: e.target.value })} className={inputCls} placeholder={T.NOTE_PH} />
          </label>
          <label className={`flex items-start gap-2 text-[12px] ${canUpdateMaster ? 'text-ink-900' : 'text-ink-400'}`} title={canUpdateMaster ? undefined : T.MASTER_ROLE_ONLY}>
            <input type="checkbox" className="mt-0.5" checked={value.updateMaster} disabled={disabled || !canUpdateMaster} onChange={(e) => set({ updateMaster: e.target.checked })} />
            <span>{T.UPDATE_MASTER}<span className="block text-[11px] text-ink-600">{T.UPDATE_MASTER_SUB}</span></span>
          </label>
        </div>
      )}
    </div>
  )
}
