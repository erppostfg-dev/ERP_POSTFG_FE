import { FACILITY_TEXT } from '../constants/poReview'

/** Facility selection (2026-12-24): the reviewer's warehouse for one PO ('' code = the location's master one). */
export type FacilityChoice = { code: string; reason: string; note: string; updateMaster: boolean }

export const NO_FACILITY_CHOICE: FacilityChoice = { code: '', reason: '', note: '', updateMaster: false }

/** What is missing before the choice can be sent ('' = nothing). */
export const facilityMissing = (v: FacilityChoice, masterCode: string | null): string =>
  v.code && v.code !== masterCode && (!v.reason || (v.reason === 'other' && !v.note.trim())) ? FACILITY_TEXT.REASON_NEEDED : ''
