import type { BulkOrderFull } from '../api/bulkOrders'
import { UNIWARE_CREATE_STATUS as S } from '../constants/poReview'

/** 2026-12-03: a Create in Uniware request of the order still running (the drawer re-reads the order while one is). */
export const uniwareBusy = (d: BulkOrderFull | undefined): boolean =>
  !!d?.uniware?.items.some((i) => i.create?.status === S.QUEUED || i.create?.status === S.CREATING)
