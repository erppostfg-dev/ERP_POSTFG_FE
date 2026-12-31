/*
 * Bulk Orders portal (2026-11-11): its own app (bulk.html, src/bulk-main.tsx, `npm run dev:bulk` on :5174, built to
 * <domain>/bulk-orders/), same backend (POST_FG constants/bulk-orders.ts, API #124-129). Marketing / Institutional
 * people order in bulk; an approver approves (next step). Access = the /bulk-orders pages in GET /auth/me.
 */

/** A pincode: 6 digits, not starting with 0 (the server's BULK_ORDERS.PINCODE_RE). */
export const BULK_PIN_RE = /^[1-9]\d{5}$/

export const BULK_ENDPOINT = {
  ORDERS: '/bulk-orders',
  /** 2026-12-08: city + state of a pincode (404 = not in our list). */
  PINCODE: (pin: string) => `/bulk-orders/pincodes/${encodeURIComponent(pin)}`,
  /** 2026-12-08: the 36 states (State dropdown; the server checks the same list). */
  STATES: '/bulk-orders/states',
  /** v2 piece 2: an uploaded receivers file checked (nothing saved). */
  RECEIVERS_CHECK: '/bulk-orders/receivers/check',
  /** 2026-11-24: duplicate warning before Submit. */
  DUPLICATE_CHECK: '/bulk-orders/duplicate-check',
  /** 2026-11-24: buyer organisations (admin). */
  ORGS: '/bulk-orders/settings/orgs',
  /** 2026-11-25: the head office address (admin). */
  HEAD_OFFICE: '/bulk-orders/settings/head-office',
  ORG: (id: string) => `/bulk-orders/settings/orgs/${encodeURIComponent(id)}`,
  /** v2 piece 5a: Institutional customers. */
  CUSTOMERS: '/bulk-orders/customers',
  CUSTOMER: (id: string) => `/bulk-orders/customers/${encodeURIComponent(id)}`,
  CUSTOMER_ADDRESSES: (id: string) => `/bulk-orders/customers/${encodeURIComponent(id)}/addresses`,
  CUSTOMER_GSTIN: (id: string) => `/bulk-orders/customers/${encodeURIComponent(id)}/gstin`,
  CUSTOMER_ADDRESS: (id: string, addressId: string) => `/bulk-orders/customers/${encodeURIComponent(id)}/addresses/${encodeURIComponent(addressId)}`,
  ORDER: (id: string) => `/bulk-orders/${encodeURIComponent(id)}`,
  CANCEL: (id: string) => `/bulk-orders/${encodeURIComponent(id)}/cancel`,
  APPROVE: (id: string) => `/bulk-orders/${encodeURIComponent(id)}/approve`,
  REJECT: (id: string) => `/bulk-orders/${encodeURIComponent(id)}/reject`,
  DOCUMENTS: (id: string) => `/bulk-orders/${encodeURIComponent(id)}/documents`,
  DOCUMENT: (id: string, docId: string) => `/bulk-orders/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}`,
  PAYMENT: (id: string) => `/bulk-orders/${encodeURIComponent(id)}/payment`,
  SETTINGS: '/bulk-orders/settings',
  /** v2 piece 3: email switches (admin) + the requester's reminder. */
  NOTIFY_SETTINGS: '/bulk-orders/settings/notifications',
  REMIND: (id: string) => `/bulk-orders/${encodeURIComponent(id)}/remind`,
  /** Re-punch v2 step 2 (2026-12-23): ask to cancel / change a placed order; its requests. */
  SO_REQUEST: (id: string) => `/bulk-orders/${encodeURIComponent(id)}/so-request`,
  SO_REQUESTS: (id: string) => `/bulk-orders/${encodeURIComponent(id)}/so-requests`,
  SETTING: (type: string) => `/bulk-orders/settings/${encodeURIComponent(type)}`,
  SKUS: '/bulk-orders/skus',
  LOCATIONS: '/bulk-orders/locations',
  /** Our team's read-only view in POST_FG (PO Processing & Review > Bulk Orders, step 3a). */
  TEAM: '/po-review/bulk-orders',
  TEAM_ORDER: (id: string) => `/po-review/bulk-orders/${encodeURIComponent(id)}`,
  /** 2026-11-24: stock of the order's SKUs at the mother warehouses (approvers / our team). */
  STOCK: (id: string) => `/bulk-orders/${encodeURIComponent(id)}/stock`,
  TEAM_STOCK: (id: string) => `/po-review/bulk-orders/${encodeURIComponent(id)}/stock`,
  TEAM_DOCUMENTS: (id: string) => `/po-review/bulk-orders/${encodeURIComponent(id)}/documents`,
  TEAM_DOCUMENT: (id: string, docId: string) => `/po-review/bulk-orders/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}`,
  /** Step 3b (2026-11-12): warehouses + matching saved customers; create the sale order (PO review editor). */
  TEAM_PROCESS_OPTIONS: (id: string) => `/po-review/bulk-orders/${encodeURIComponent(id)}/process-options`,
  TEAM_PROCESS: (id: string) => `/po-review/bulk-orders/${encodeURIComponent(id)}/process`,
  /** 2026-12-18: lower qty / remove lines before the sale order (PO review editor). */
  TEAM_TRIM: (id: string) => `/po-review/bulk-orders/${encodeURIComponent(id)}/lines`,
  TEAM_CUSTOMER_HIDE: (customerId: string) => `/po-review/bulk-orders/customers/${encodeURIComponent(customerId)}/hide`,
  TEAM_PAYMENT: (id: string) => `/po-review/bulk-orders/${encodeURIComponent(id)}/payment`,
  /** Sign-in started here comes back to the portal (backend BULK_PORTAL_URL). */
  GOOGLE: '/auth/google?app=bulk',
} as const

/** Head office (Bulk Orders Portal v2, 2026-11-23): works exactly like Marketing (backend MARKETING_LIKE_TYPES). */
export const BULK_TYPE = { MARKETING: 'marketing', HEAD_OFFICE: 'head_office', INSTITUTIONAL: 'institutional' } as const
export type BulkType = (typeof BULK_TYPE)[keyof typeof BULK_TYPE]
export const BULK_TYPES: BulkType[] = [BULK_TYPE.MARKETING, BULK_TYPE.HEAD_OFFICE, BULK_TYPE.INSTITUTIONAL]
export const BULK_TYPE_LABEL: Record<BulkType, string> = { marketing: 'Marketing', head_office: 'Head office', institutional: 'Institutional' }
/** Types that behave like Marketing: delivery mode, no amounts on the portal, no institution details (backend isMarketingLike). */
export const isMarketingLike = (type: string): boolean => type === BULK_TYPE.MARKETING || type === BULK_TYPE.HEAD_OFFICE

/** Backend page keys (POST_FG constants/auth.ts PAGES). */
/** 2026-12-02: the server's answer when a saved address already has another customer code. */
export const BULK_CODE_DIFFERS = 'BULK_CUSTOMER_CODE_DIFFERS'

export const BULK_PAGE = {
  /** Head office = the Marketing page (the same people, user 2026-11-23). */
  // head office: its own page since 2026-12-02 (role Bulk Orders: Head Office)
  TYPE: { marketing: '/bulk-orders/marketing', head_office: '/bulk-orders/head-office', institutional: '/bulk-orders/institutional' } as Record<BulkType, string>,
  APPROVE: '/bulk-orders/approve',
} as const

/** v2 1c (2026-11-23): SUBMITTED = no approval needed, with our team; READY = list filter approved + submitted (team tab). */
export const BULK_STATUS = { DISPATCHED: 'dispatched', DELIVERED: 'delivered', DRAFT: 'draft', PENDING: 'pending_approval', SUBMITTED: 'submitted', APPROVED: 'approved', REJECTED: 'rejected', CANCELLED: 'cancelled', PROCESSING: 'processing' } as const
/** v2 1g: list filter "active" (submitted + pending + approved; backend BULK_LIST_ACTIVE). */
export const BULK_LIST_ACTIVE = 'active'
export const BULK_LIST_READY = 'ready'
/** Statuses the requester may still edit / cancel (backend BULK_EDITABLE_STATUSES). */
export const BULK_EDITABLE: string[] = [BULK_STATUS.PENDING, BULK_STATUS.SUBMITTED, BULK_STATUS.DRAFT]
/** Statuses our team may turn into a sale order (backend BULK_PROCESSABLE_STATUSES). */
export const BULK_PROCESSABLE: string[] = [BULK_STATUS.APPROVED, BULK_STATUS.SUBMITTED]
export type BulkStatus = (typeof BULK_STATUS)[keyof typeof BULK_STATUS]
/** v2 1g: "processing" (our team made the sale order) reads "Order placed". */
export const BULK_STATUS_LABEL: Record<string, string> = { dispatched: 'Dispatched', delivered: 'Delivered', draft: 'Draft', pending_approval: 'Pending approval', submitted: 'Submitted', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled', processing: 'Order placed' }
export const BULK_STATUS_TONE: Record<string, 'warn' | 'ok' | 'crit' | 'neutral' | 'info'> = { dispatched: 'info', delivered: 'ok', draft: 'neutral', pending_approval: 'warn', submitted: 'ok', approved: 'ok', rejected: 'crit', cancelled: 'neutral', processing: 'info' }
/** Institutional requester checks (same as the backend BULK_INSTITUTION). */
export const BULK_INSTITUTION_RE = {
  GSTIN: /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
  EMAIL: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
} as const
/** Order types our team can process into a sale order now (backend BULK_SALE.TYPES; Marketing since 2026-11-13). */
export const BULK_PROCESS_TYPES: BulkType[] = [BULK_TYPE.INSTITUTIONAL, BULK_TYPE.MARKETING, BULK_TYPE.HEAD_OFFICE]
/**
 * Every unit of a Marketing / Head office order in Uniware (backend MARKETING_UNIT_PRICE; v2 2026-11-23: ₹0.01, was ₹1,
 * a constant until Uniware confirms it).
 */
export const MARKETING_UNIT_PRICE = 0.01
/**
 * Fixed price per unit by type (backend BULK_ORDERS.FIXED_UNIT_PRICE; user 2026-11-13, "don't show the amount to them"):
 * the PORTAL shows no MRP / discount / price / totals for these types (only SKU + qty and "Free order", v2 2026-11-23);
 * our team in POST_FG sees the real price.
 */
export const BULK_FIXED_PRICE: Partial<Record<BulkType, number>> = { [BULK_TYPE.MARKETING]: MARKETING_UNIT_PRICE, [BULK_TYPE.HEAD_OFFICE]: MARKETING_UNIT_PRICE }
/** v2 (2026-11-23, backend BULK_ORDERS.DISCOUNT_MAX / LINE_TOTAL_MIN): discount below 100%, every priced line at least ₹1. */
export const BULK_DISCOUNT_BELOW = 100
export const BULK_LINE_TOTAL_MIN = 1
/** The portal hides every amount on orders of this type. */
export const bulkHidesMoney = (type: string): boolean => BULK_FIXED_PRICE[type as BulkType] !== undefined

/** Timeline words per event (backend BULK_EVENT). */
export const BULK_EVENT_LABEL: Record<string, string> = {
  created: 'Created', edited: 'Edited', cancelled: 'Cancelled', approved: 'Approved', rejected: 'Rejected', document_added: 'Document uploaded', payment: 'Payment',
  processed: 'Sale order created', sent_back: 'Sale order sent back', submitted: 'Submitted', tracking: 'Courier update (Uniware)', reminded: 'Reminder sent to our team',
  trimmed: 'Lines changed by our team before placing',
  so_cancelled: 'Sale order cancelled', so_repunched: 'Sale order re-punched',
  so_asked: 'Cancellation / change asked', so_changed: 'Sale order changed (lines lowered / removed)',
}

/*
 * Re-punch v2 step 2 (2026-12-23, PM point 9): 'Request cancellation / change' on a placed order (its sale order is made).
 * Reasons = backend SO_REASON_FOR (cancel / re-punch lists); a remark always.
 */
export const BULK_SO_REASONS: Record<'cancel' | 'change', { value: string; label: string }[]> = {
  cancel: [
    { value: 'price_issue', label: 'Price issue' }, { value: 'wrong_sku_or_quantity', label: 'Wrong SKU or quantity' },
    { value: 'order_changed', label: 'Order changed' }, { value: 'duplicate_order', label: 'Duplicate order' },
    { value: 'channel_cancelled_po', label: 'Order no longer needed' }, { value: 'other', label: 'Other' },
  ],
  change: [
    { value: 'wrong_sku_or_quantity', label: 'Wrong SKU or quantity' }, { value: 'order_changed', label: 'Order changed' },
    { value: 'price_issue', label: 'Price issue' }, { value: 'other', label: 'Other' },
  ],
}
export const BULK_SO_TEXT = {
  TITLE: 'Cancel or change this order',
  SUB: 'The sale order is made: our team approves a cancellation or change (it may be too late once it is packed).',
  ASK: 'Request cancellation / change',
  CANCEL: 'Cancel', CHANGE: 'Change quantities',
  WHO: 'Receiver', ALL: 'All receivers', PICK_RECEIVER: 'Pick the receiver',
  REASON: 'Reason', PICK_REASON: 'Pick the reason', NOTE: 'Remark (required)', NOTE_PH: 'What changed and why',
  LINES: 'Lower a quantity or remove a line (at least one line stays)', NEW_QTY: 'New qty', REMOVE: 'Remove',
  SEND: 'Send request', SENDING: 'Sending…', CLOSE: 'Close',
  SENT: (n: number, refused: number) => `${n} request${n === 1 ? '' : 's'} sent for approval${refused ? `, ${refused} not possible` : ''}`,
  REQUESTS: 'Requests',
  STATUS: { pending: 'Waiting for approval', approved: 'Approved', rejected: 'Rejected', returned: 'Closed: not possible any more' } as Record<string, string>,
  ACTION: { cancel: 'Cancel', repunch: 'Change' } as Record<string, string>,
  WAITING: (who: string) => `waits for ${who}`,
  PART: { ops: 'Operations Manager', warehouse: 'Warehouse Manager' } as Record<string, string>,
  COPY: 'Copy as new order', COPY_HINT: 'A new order with the same receiver(s) and SKUs (change what you need, then send it)',
  LINE: (no: number, sku: string, from: number, to: number | null) => `Line ${no} ${sku}: ${from} → ${to === null ? 'removed' : to}`,
}

/**
 * 2026-12-18 (user): our team lowers qty / removes lines before the sale order (no stock, another channel first); the
 * proforma invoice + invoice follow the sale order. Reasons = backend BULK_TRIM.REASONS; 'other' needs a note.
 */
export const BULK_TRIM_REASONS: { value: string; label: string }[] = [
  { value: 'no_stock', label: 'No stock' },
  { value: 'other_channel', label: 'Kept for another channel' },
  { value: 'other', label: 'Other' },
]
export const BULK_TRIM_REASON_LABEL: Record<string, string> = Object.fromEntries(BULK_TRIM_REASONS.map((r) => [r.value, r.label]))
export const BULK_TRIM_NOTE_MAX = 300
export const BULK_TRIM_TEXT = {
  START: 'Change lines',
  HINT: 'Lower a qty or remove a line before the sale order is made (the proforma invoice and invoice follow the sale order). The requester gets a bell message.',
  REASON: 'Reason',
  PICK_REASON: 'Pick a reason',
  NOTE: 'Note (required for Other)',
  SAVE: (n: number) => `Save changes (${n})`,
  CANCEL: 'Cancel',
  SAVED: (po: string) => `${po}: lines changed`,
  QTY_MAX: (n: number) => `1 to ${n}: only lower`,
  EVENT_REASON: (why: string) => `Reason: ${why}`,
  AFTER_PAYMENT: (from: string, to: string, diff: string) => `Changed after payment: ${from} -> ${to} (${diff} to refund / adjust). Finance was told.`,
  AFTER_PAYMENT_NO_MONEY: 'Changed after payment: finance was told.',
} as const

/**
 * Payment check (backend BULK_PAYMENT_STATUS, 2026-11-12): only orders whose type has it ON (Settings); never blocks
 * approval or processing; people with "Bulk Orders: verify payments" verify / refuses the proof or marks it not needed.
 */
/** v2 piece 5b (2026-11-24, PRD): Unbilled -> Invoiced -> Payment submitted -> Paid (a refused proof = back to Invoiced). */
export const BULK_PAYMENT = { AWAITING: 'unbilled', INVOICED: 'invoiced', UPLOADED: 'payment_submitted', VERIFIED: 'paid', NOT_NEEDED: 'not_needed' } as const
export const BULK_PAYMENT_LABEL: Record<string, string> = {
  unbilled: 'Unbilled', invoiced: 'Invoiced', payment_submitted: 'Payment submitted · to check', paid: 'Paid', not_needed: 'Not needed',
}
export const BULK_PAYMENT_TONE: Record<string, 'warn' | 'ok' | 'crit' | 'neutral' | 'info'> = {
  unbilled: 'neutral', invoiced: 'info', payment_submitted: 'warn', paid: 'ok', not_needed: 'neutral',
}
export const BULK_PAYMENT_ACTION = { VERIFY: 'verify', REFUSE: 'refuse', NOT_NEEDED: 'not_needed', SET_DETAILS: 'set_details' } as const
/** 2026-11-24 (user: 'put 3'): proof screenshots per payment (backend BULK_ORDERS.PAYMENT_PROOFS_MAX). */
export const BULK_PAYMENT_PROOFS_MAX = 3
export type BulkPaymentAction = (typeof BULK_PAYMENT_ACTION)[keyof typeof BULK_PAYMENT_ACTION]

/** Documents on an order (backend BULK_DOC_KIND); PDF / PNG / JPG up to 10 MB. */
export const BULK_DOC_KIND = {
  PROFORMA: 'proforma_invoice', INVOICE: 'invoice', PAYMENT_PROOF: 'payment_proof', PAYMENT_QR: 'payment_qr',
  /** 2026-11-30 (PM): an Institutional buyer's documents (BULK_KYC_KINDS), Institutional orders only. */
  GST_CERTIFICATE: 'gst_certificate', PAN_CARD: 'pan_card', CANCELLED_CHEQUE: 'cancelled_cheque',
} as const
/** Asked of every Institutional order; never blocking (backend BULK_KYC_KINDS). */
export const BULK_KYC_KINDS: readonly string[] = [BULK_DOC_KIND.GST_CERTIFICATE, BULK_DOC_KIND.PAN_CARD, BULK_DOC_KIND.CANCELLED_CHEQUE]
/** A document's content type -> the file viewer's type (the name may have no extension). */
export const BULK_DOC_EXT: Record<string, string> = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' }
export const BULK_DOC_KIND_LABEL: Record<string, string> = { proforma_invoice: 'Proforma invoice', invoice: 'Invoice', payment_proof: 'Proof of payment', gst_certificate: 'GST certificate', pan_card: 'PAN card', cancelled_cheque: 'Cancelled cheque', payment_qr: 'Payment QR' }
export const BULK_DOC_ACCEPT = '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg'
export const BULK_DOC_MAX_BYTES = 10 * 1024 * 1024

/**
 * The status timeline's steps (design figma-make-bulk-orders Timeline). Today the backend reaches Submitted + Approved;
 * Processing comes with step 3b, Ready to Dispatch / Dispatched / Delivered with the Uniware status of its sale order.
 */
/** v2 1g: "Ready to Dispatch" removed; Dispatched / Delivered come from courier tracking (later piece). */
export const BULK_STEPS = ['Submitted', 'Approved', 'Order placed', 'Dispatched', 'Delivered'] as const
/** How far an order status is on BULK_STEPS (index of the last step done). */
export const BULK_STEP_OF: Record<string, number> = { draft: -1, pending_approval: 0, submitted: 1, approved: 1, processing: 2, dispatched: 3, delivered: 4 }

/** The design's markers (figma-make-bulk-orders): mode for Marketing only. */
/** v2 1d (2026-11-23): Porter / Regular, Normal / Fast-track (backend BULK_DELIVERY_MODES / BULK_PRIORITIES). */
export const BULK_MODES = ['Porter', 'Regular'] as const
export const BULK_PRIORITIES = ['Normal', 'Fast-track'] as const
export const BULK_FAST_TRACK = 'Fast-track'
/** v2 1d: Purpose is asked on Marketing orders only (not Head office / Institutional). */
export const BULK_PURPOSE_TYPES: string[] = ['marketing']

export const BULK_LIMIT = {
  PAGE_SIZE: 50,
  /** The server allows up to 200 a page (backend BULK_ORDERS.PAGE_SIZE_MAX): CSV export reads with it. */
  PAGE_SIZE_MAX: 200,
  SKU_QUERY_MIN: 2,
  /** Wait after the last key before the SKU search is sent (ms): one search per word typed, not per letter. Each text's
   *  answer is kept (STALE_MS), and an older search still on its way is cancelled (2026-11-11). */
  SKU_DEBOUNCE_MS: 350,
  LINES_MAX: 200,
  /** 2026-11-25 (user): a bigger order than this from a CHILD warehouse gets an 'are you sure?' note (never blocks). */
  MOTHER_WARN_UNITS: 100,
  /** v2 piece 2 (backend BULK_ORDERS.RECEIVERS_MAX / RECEIVER_LINES_MAX). */
  RECEIVERS_MAX: 50,
  /** Head office addresses an admin may keep (backend BULK_HEAD_OFFICE.MAX). */
  HEAD_OFFICES_MAX: 20,
  RECEIVER_LINES_MAX: 500,
} as const

/** 2026-12-03: the order's sale orders in Uniware (team drawer) + the tick in Create sale order. */
export const BULK_UNIWARE_TEXT = {
  TITLE: 'Uniware',
  IN_UNIWARE_API: 'In Uniware (created from POST_FG)',
  IN_UNIWARE_MARKED: 'In Uniware (marked uploaded)',
  CREATING: 'Creating in Uniware…',
  FAILED: 'Failed',
  NOT_SENT: 'Not in Uniware yet',
  CSV_HINT: 'Download its CSV on the Processed tab and upload it into Uniware (Create in Uniware is switched off here).',
  SEND: 'Create in Uniware',
  TRY_AGAIN: 'Try again',
  SEND_ALL: (n: number) => `Create all in Uniware (${n})`,
  TICK: 'Also create it in Uniware now (no CSV to download / upload)',
  TICK_HINT: 'Each sale order goes straight into Uniware; once Uniware confirms it is marked uploaded and shows in PO Overview. Never upload its CSV as well.',
} as const

export const BULK_TEXT = {
  // 2026-12-31: the channel is picked, not typed
  CHANNEL_PICK: 'Pick the Uniware channel', CHANNEL_OTHER: 'Other (type it)…', CHANNEL_BACK: 'Back to the list',
  CHANNEL_OTHER_HINT: 'It must exist in Uniware with exactly this spelling, else Uniware refuses the order.',
  APP: 'Bulk orders',
  BRAND: 'Post FG',
  NAV_ORDERS: 'Orders',
  NAV_LOCATIONS: 'Saved locations',
  // v2 piece 5a: Institutional customers
  NAV_CUSTOMERS: 'Customers',
  FIX_RED: 'Fix the fields in red, then press Next.',
  // 2026-11-25: our team's Bulk Orders tab: two views + a Filters panel (like Processed / In Review)
  VIEW_TO_PLACE: 'To place',
  VIEW_ALL: 'All orders',
  F_TYPE: 'Type',
  F_STATUS: 'Status',
  F_PAYMENT: 'Payment',
  /** 2026-12-02: the order's total units, from / to. */
  F_UNITS_MIN: 'Total units from',
  F_UNITS_MAX: 'Total units to',
  F_UNITS_HINT: 'e.g. 100',
  F_WAITING: 'Waiting more than (days)',
  F_WAITING_HINT: 'e.g. 3',
  F_ANY: 'Any',
  WH_MOTHER: 'Mother warehouses (MWH)',
  WH_CHILD: 'Child warehouses',
  WH_CHILD_WARN_TITLE: 'Big order from a child warehouse: are you sure?',
  WH_CHILD_WARN: (units: number, wh: string) => `This order has ${units} units. Orders above 100 units usually ship from a mother warehouse (MWH); ${wh} is a child warehouse. You can still create the sale order.`,
  WH_NONE: '— None —',
  ORGS_TITLE: 'Buyer organisations',
  ORGS_SUB: 'Outside companies that order in the portal. Their people see only their own orders and customers; our people see everything. Add the people in Users & Roles first (with the Bulk Orders: Institutional role), then their emails here.',
  ORG_NAME: 'Organisation name',
  ORG_EMAILS: 'People (emails, comma separated)',
  ORG_ADD: 'Add organisation',
  ORG_NO_PEOPLE: 'No people yet',
  STOCK_LINE: (parts: string) => `Stock on hand: ${parts}`,
  STOCK_NONE: 'Stock: not in the stock report (a combo counts as its items)',
  STOCK_AS_OF: (day: string) => `Stock from the in-transit report of ${day} (mother warehouses, on hand).`,
  // 2026-11-24 quick wins
  DUPLICATE_WARN: (list: string) => `Looks like a repeat of your recent order ${list} (same SKUs to the same pincode). Submit only if you need it again.`,
  WAITING_MORE_THAN: 'Waiting more than',
  WAITING_DAYS: 'days',
  EXPORT_EXCEL: 'Excel',
  CUSTOMERS_TITLE: 'Customers',
  CUSTOMERS_SUB: 'The companies Institutional orders are placed for. Pick one in a new order: its billing details, addresses and discount fill in.',
  CUSTOMER_ADD: 'Add a customer',
  CUSTOMER_EDIT: 'Change',
  CUSTOMER_SAVE: 'Save customer',
  CUSTOMER_SEARCH: 'Search company, GSTIN, contact',
  CUSTOMER_NONE: 'No customers yet.',
  CUSTOMER_OFF: 'Switched off',
  CUSTOMER_SWITCH_OFF: 'Switch off',
  CUSTOMER_SWITCH_ON: 'Switch on',
  COMPANY_NAME: 'Company name',
  CONTACT_NAME: 'Contact person',
  CONTACT_PHONE: 'Contact number',
  DEFAULT_DISCOUNT: 'Default discount %',
  BILLING_ADDRESS: 'Billing address',
  SHIP_ADDRESSES: 'Shipping addresses',
  SHIP_ADD: 'Add a shipping address',
  SHIP_LABEL: 'Name (e.g. Main campus)',
  GSTIN_UNVERIFIED: 'GSTIN unverified',
  GSTIN_VERIFIED: 'GSTIN verified',
  ORDER_CUSTOMER: 'Customer',
  ORDER_CUSTOMER_TYPED: 'Type the institution details',
  ORDER_SHIP_PICK: 'Ship to (from the customer)',
  ORDER_SHIP_PICK_NONE: 'Pick an address…',
  ORDER_CUSTOMER_HINT: 'Billing details come from the customer. Its default discount fills the lines that have none.',
  NAV_APPROVALS: 'Approvals',
  APPROVALS_TITLE: 'Approval queue',
  APPROVALS_SUB: "Orders waiting for approval. Open one to change quantities or discounts, then approve or reject. Prices use today's MRP.",
  APPROVALS_EMPTY: 'Nothing waiting for approval',
  ORDERS_TITLE: 'Order worklist',
  ORDERS_SUB: 'Create, submit and track bulk orders. Prices are our MRP less your discount; an approver checks every order.',
  LOCATIONS_TITLE: 'Saved locations',
  LOCATIONS_SUB: 'Delivery addresses saved from the order form. Pick one in a new order instead of typing it again.',
  /** PRD v2: the order is placed later by our team, so the portal asks for it. */
  CREATE: 'Create order request',
  SIGN_IN_TITLE: 'Bulk orders portal',
  SIGN_IN_SUB: 'Marketing and institutional bulk orders for mCaffeine.',
  SIGN_IN: 'Sign in with Google',
  SIGN_OUT: 'Sign out',
  NO_ACCESS_TITLE: 'No access to bulk orders',
  NO_ACCESS: 'Your account has no Bulk Orders role yet. Ask an admin to give you Marketing, Institutional or Approver.',
  LOADING: 'Loading…',
  EMPTY: 'No orders yet',
  EMPTY_FILTERED: 'No order matches the search or filter.',
  SEARCH: 'Search PO number, ordered by, receiver, city…',
  ALL_STATUSES: 'All statuses',
  ALL_TYPES: 'All',
  STAT_TOTAL: 'All orders',
  /** v2 1g worklist cards. */
  STAT_ACTIVE: 'Active',
  STAT_PLACED: 'Order placed',
  STAT_DISPATCHED: 'Dispatched',
  STAT_DISPATCHED_HINT: 'Set by Uniware when the shipment leaves the warehouse',
  /** v2 piece 4: courier tracking (from Uniware). */
  TRACKING: 'Courier tracking',
  /** v2 piece 3: bell, remind, email switches. */
  BELL: 'Notifications',
  BELL_EMPTY: 'Nothing new.',
  REMIND: 'Remind our team',
  REMIND_AT: (t: string) => `Remind possible from ${t}`,
  REMIND_HINT: 'Sends a reminder to our team (bell + email) to place this order.',
  REMINDED: (po: string) => `Reminder sent for ${po}`,
  NOTIFY_TITLE: 'Notifications (email)',
  NOTIFY_SUB: 'The bell always shows these. These switches only control the emails.',
  NOTIFY_EMAILS: 'Send emails',
  NOTIFY_APPROVAL: 'Approval needed (to the approvers)',
  NOTIFY_DECISION: 'Approved / rejected (to the requester)',
  NOTIFY_REMIND: 'Remind (to our COPT team)',
  NOTIFY_PAYMENT: 'Payment (to the requester: details added, payment verified / refused)',
  AWB: 'AWB',
  COURIER: 'Courier',
  COURIER_STATUS: 'Courier status',
  DISPATCHED_ON: 'Dispatched',
  DELIVERED_ON: 'Delivered',
  INVOICE: 'Invoice',
  TRACK_LINK: 'Track',
  TRACKING_UPDATED: (t: string) => `Updated from Uniware ${t}`,
  COL_COURIER: 'Courier',
  SAVE_DRAFT: 'Save as draft',
  DRAFT_SAVED: (po: string) => `Draft ${po} saved: open it from the list to continue`,
  CONTINUE_DRAFT: 'Continue',
  DISCARD_DRAFT: 'Discard draft',
  ARCHIVE: 'Archive',
  ARCHIVE_HINT: 'Rejected / cancelled orders older than 30 days',
  EXPORT_CSV: 'Export CSV',
  EXPORTING: 'Exporting...',
  STAT_PENDING: 'Pending approval',
  STAT_APPROVED: 'Approved',
  STAT_SUBMITTED: 'Submitted (no approval)',
  /** v2 1c timeline: why the order needs approval / moved. */
  EVENT_APPROVAL: (why: string) => `Needs approval: ${why}`,
  EVENT_NO_APPROVAL: 'No approval needed',
  EVENT_STATUS: (from: string, to: string) => `${from} → ${to}`,
  STAT_REJECTED: 'Rejected',
  LOAD_MORE: 'Load more',
  SHOWING: (n: number, total: number) => `${n} of ${total}`,
  // create
  STEPS: ['Order items', 'Delivery details', 'Review & submit'],
  ITEMS_TITLE: 'What would you like to order?',
  ITEMS_SUB: 'Search our SKUs by code or name. The MRP fills in; add your discount % per SKU.',
  /** v2 1f: one brand per order (the SKU master's brand). */
  BRAND_LABEL: 'Brand',
  BRAND_PICK: 'Select the brand',
  BRAND_HINT: 'One brand per order. Only SKUs of this brand can be added.',
  BRAND_FIRST: 'Select the brand first',
  BRAND_CHANGED: 'Brand changed: the SKUs of the other brand were removed.',
  BRAND_NONE: 'No brands yet: the SKU master has no brand filled in. Ask the masters team.',
  ITEMS_SUB_QTY_ONLY: 'Search our SKUs by code or name and type the quantity of each.',
  SKU_SEARCH: 'Search SKU code or name',
  SKU_NONE: 'No active SKU with an MRP matches',
  SKU_TYPE_MORE: 'Type at least 2 characters of the SKU code or name',
  ADD_LINE: 'Add another SKU',
  // v2 piece 2: several receivers (Marketing / Head office)
  RECEIVERS_TITLE: 'Receivers',
  RECEIVERS_SUB: 'One receiver, or several: each gets their own shipment (one sale order each). Quantities from step 1 are filled in for every new receiver.',
  RECEIVER_N: (n: number) => `Receiver ${n}`,
  ADD_RECEIVER: 'Add another receiver',
  REMOVE_RECEIVER: 'Remove this receiver',
  COPY_QTY_ALL: 'Copy the step 1 quantities to every receiver',
  RECEIVER_QTY_HINT: 'Leave a SKU empty or 0 if this receiver does not get it.',
  ERR_RECEIVER_NO_SKU: 'Give this receiver at least one SKU',
  RECEIVER_INCOMPLETE: 'fill in the name, phone and address',
  INSTITUTION_INCOMPLETE: 'fill in the name and billing address (GSTIN / email in the right format, if given)',
  ERR_QTY_WHOLE: 'Whole numbers only',
  UPLOAD_RECEIVERS: 'Upload receivers (Excel / CSV)',
  UPLOAD_TEMPLATE: 'Download the template',
  UPLOAD_HINT: 'One row per receiver and SKU: Receiver name, Receiver number, Address, City, State, Pincode, SKU code, Qty. The upload replaces the receivers below.',
  UPLOAD_BRAND_FIRST: 'Pick the brand in step 1 first',
  UPLOAD_READING: 'Checking the file…',
  UPLOAD_MISSING: (cols: string) => `Columns not found in row 1: ${cols}`,
  UPLOAD_DONE: (n: number, rows: number) => `${n} receiver(s) loaded from ${rows} row(s).`,
  UPLOAD_BAD: (n: number) => `${n} row problem(s): fix them in the file and upload again, or fix the receivers below.`,
  UPLOAD_ERRORS_FILE: 'Download the problems',
  UPLOAD_ROW: (row: number) => (row ? `Row ${row}` : 'File'),
  DRAWER_RECEIVERS: 'Receivers',
  RECEIVER_TAG: (n: number) => `R${n}`,
  RECEIVER_ADDED: (n: number, name: string) => `Receiver ${n} added: ${name}`,
  RECEIVER_REMOVED: (n: number, name: string) => `Receiver ${n} removed: ${name}`,
  RECEIVER_CHANGED: (n: number) => `Receiver ${n}:`,
  RECEIVER_UNITS: (n: number) => `${n} units`,
  DELIVERY_TITLE: 'Delivery & receiving details',
  DELIVERY_SUB: 'Where and when this order is needed. Our team decides the warehouse after approval.',
  ORDERED_BY: 'Ordered by',
  ORDERED_BY_HINT: { marketing: 'Your team or campaign', institutional: 'Buyer / institution name' } as Record<BulkType, string>,
  NEEDED_BY: 'Needed by',
  RECEIVER_NAME: "Receiver's name",
  RECEIVER_PHONE: "Receiver's number",
  LOCATION: 'Delivery location',
  NEW_ADDRESS: 'New address',
  ADDRESS_LINE: 'Address',
  CITY: 'City',
  STATE: 'State',
  /** 2026-12-08: the state comes from the pincode list (the server saves that one). */
  STATE_FROM_PIN: 'Fills itself from the pincode',
  /** 2026-12-08: State dropdown. */
  STATE_PICK: '— Pick the state —',
  STATE_NOT_LISTED: '(not a state: pick one)',
  PINCODE: 'Pincode',
  SAVE_AS: 'Save this address as (optional)',
  SAVE_AS_HINT: 'e.g. Andheri store. Saved addresses can be picked in later orders.',
  MODE: 'Order mode',
  PRIORITY: 'Priority',
  NOTE: 'Special instructions (optional)',
  NOTE_HINT: 'Shown to our team when they place the order',
  NEEDED_BY_OPTIONAL: 'Needed by (optional for Normal)',
  FAST_TRACK_REMARKS: 'Why is it urgent?',
  PURPOSE: 'Purpose (optional)',
  /** 2026-12-02: the Uniware channel comes from the order type + brand. */
  CHANNEL_FROM_TYPE: 'Filled from the order type and brand; change it if needed',
  PURPOSE_HINT: 'e.g. influencer seeding, an event name',
  ERR_REQUIRED: 'Required',
  ERR_PHONE: 'Enter a 10-digit phone number (+91, 0 and spaces are fine)',
  ERR_PIN: 'The pincode should be 6 digits (not starting with 0)',
  ERR_DATE_PAST: 'Pick today or a later date',
  ERR_NEEDED_BY_FAST: 'Pick the date it is needed by (Fast-track)',
  ERR_REMARKS: 'Say why it is urgent (Fast-track)',
  /** 2026-11-30 (user): each empty field says what to enter (was only 'Required'). */
  NEED: {
    ORDERED_BY: 'Enter who is placing the order',
    RECEIVER_NAME: "Enter the receiver's name",
    PHONE: 'Enter a 10-digit phone number',
    ADDRESS: 'Enter the address (house / building, street)',
    CITY: 'Enter the city',
    STATE: 'Enter the state',
    PIN: 'Enter the 6-digit pincode',
    INSTITUTION: "Enter the institution's name",
    BILLING_ADDRESS: 'Enter the billing address',
    LOCATION: 'Pick a saved address or type a new one',
    HEAD_OFFICE: 'Pick a head office address',
  },
  /** The top note after Next: how many are left (people know when they are done). */
  FIX_COUNT: (n: number) => `${n} ${n === 1 ? 'thing' : 'things'} to fix (in red), then press Next.`,
  REVIEW_FIX: 'Fix these before you submit:',
  ERR_FIELD: (label: string, why: string) => `${label}: ${why}`,
  /** 2026-11-30 (user: "proper warnings, user readable; make it smooth"): step 1 says what is missing. */
  ITEMS_FIX: (n: number) => `${n} ${n === 1 ? 'thing' : 'things'} to fix, then press Next:`,
  ERR_PICK_BRAND: 'Pick a brand first',
  ERR_PICK_SKU: 'Pick a SKU',
  ERR_QTY: 'Enter a whole number, 1 or more',
  ERR_LINE: (n: number, why: string) => `Line ${n}: ${why}`,
  /** The server refused the order (its problems listed under it, in people's words: lib/bulkErrors). */
  SERVER_FIX: 'The order was not saved. Please fix:',
  REQUIRED_MARK: 'Required',
  REVIEW_TITLE: 'Review & submit',
  REVIEW_SUB: 'Check the order before you submit it.',
  /** v2 1c: what happens on Submit (from the approval rules of the type). */
  NEEDS_APPROVAL: (why: string) => `Needs approval: ${why}. The approver may change quantities or discounts before approving.`,
  NO_APPROVAL: 'No approval needed: the order goes straight to our team.',
  WHY_UNITS: (units: number, over: number) => `${units} units (over ${over})`,
  WHY_MODE: (mode: string) => `${mode} delivery`,
  /** 2026-11-25 (user): Head office orders go to the head office; any other address needs approval (backend approvalNeed). */
  /** 2026-11-30 (user): Head office orders go only to an address of this admin list (picked on the order, never typed). */
  HO_TITLE: 'Head office addresses',
  HO_SUB: 'Head office orders can only go to these addresses: the person placing the order picks one (they cannot type another). Add every office that receives Head office orders.',
  HO_NOT_SET: 'None yet: Head office orders cannot be placed until an address is added here.',
  HO_ADDRESS_N: (n: number) => `Address ${n}`,
  HO_LABEL: 'Name (what people pick, e.g. Mumbai HO)',
  HO_ADD: 'Add another address',
  HO_REMOVE: 'Remove this address',
  HO_SAVE: 'Save addresses',
  HO_SAVING: 'Saving…',
  HO_PICK: 'Head office address',
  HO_PICK_PLACEHOLDER: 'Pick a head office address',
  HO_PICK_HINT: 'Head office orders go only to the addresses set by the admin.',
  HO_NONE: 'No head office address yet: ask an admin to add one (Users & Roles > Settings > Bulk Orders).',
  HO_SAVED: 'Saved',
  STEP_NO_APPROVAL: 'No approval needed',
  TEAM_READY: 'To process',
  BACK: 'Back',
  NEXT: 'Next',
  SUBMIT: 'Submit for approval',
  SUBMITTING: 'Submitting…',
  CANCEL: 'Cancel',
  SUBMITTED: (po: string) => `${po} submitted for approval`,
  TYPE: 'Order type',
  // lines
  COL_SKU: 'SKU',
  COL_MRP: 'MRP',
  COL_QTY: 'Qty',
  COL_DISCOUNT: 'Discount %',
  COL_PRICE: 'Price',
  COL_TOTAL: 'Line total',
  TOTAL_UNITS: 'units',
  TOTAL_MRP: 'At MRP',
  TOTAL_VALUE: 'Order value',
  /** v2 (2026-11-23): shown instead of amounts on Marketing / Head office orders. */
  FREE_ORDER: 'Free order',
  LINE_UNDER_MIN: (min: string) => `Each line must come to at least ${min}: lower the discount or raise the qty`,
  DISCOUNT_RULE: 'Discount below 100%',
  // list / drawer
  COL_PO: 'PO number',
  COL_BUYER: 'Ordered by / type',
  COL_ITEMS: 'Items',
  COL_NEEDED: 'Needed by',
  COL_LOCATION: 'Delivery location',
  /** Receiver name + phone in the team's Bulk Orders table (2026-12-08, user); several receivers = receiver 1 + "+n more". */
  COL_RECEIVER: 'Receiver',
  MORE_RECEIVERS: (n: number) => `+${n} more receiver${n === 1 ? '' : 's'}`,
  COL_VALUE: 'Value',
  COL_STATUS: 'Status',
  DRAWER_ORDER: 'Order',
  DRAWER_DELIVERY: 'Delivery',
  DRAWER_LINES: 'SKUs',
  CREATED_BY: 'Created by',
  CHANGED_BY_APPROVER: (qty: number, d: number) => `Asked: ${qty} at ${d}%`,
  // locations
  ADD_LOCATION: 'Save a location',
  LABEL: 'Name',
  SAVE: 'Save',
  NO_LOCATIONS: 'No saved locations yet. Save one here or while creating an order.',
  // POST_FG PO Processing & Review > Bulk Orders (step 3a)
  TEAM_TAB: 'Bulk Orders',
  TEAM_SUB: 'Marketing and Institutional orders from the Bulk Orders portal. Approved ones wait for our team; processing them (warehouse, customer code, sale order) comes next.',
  TEAM_ALL: 'All',
  /** POST_FG Bulk Orders filter (2026-11-13): proofs of payment waiting to be checked. */
  PAYMENTS_TO_VERIFY: 'Payments to verify',
  TEAM_WAITING: (n: number) => `${n} approved, waiting for us`,
  COL_APPROVED: 'Approved by',
  LOCATION_SAVED: (label: string) => `"${label}" saved`,
  // step 2
  EDIT: 'Edit order',
  EDIT_TITLE: (po: string) => `Edit ${po}`,
  SAVE_CHANGES: 'Save changes',
  SAVED: (po: string) => `${po} updated: still waiting for approval`,
  CANCEL_ORDER: 'Cancel order',
  CANCEL_REASON: 'Why cancel? (optional)',
  CANCEL_CONFIRM: 'Cancel this order',
  CANCELLED: (po: string) => `${po} cancelled`,
  KEEP: 'Keep it',
  APPROVE: 'Approve',
  APPROVE_HINT: "Change a quantity or discount if needed; prices are worked out again on today's MRP when you approve.",
  APPROVE_HINT_QTY_ONLY: 'Change a quantity or remove a SKU if needed, then approve.',
  ASKED_QTY: (qty: number) => `Asked: ${qty}`,
  APPROVER_NOTE: 'Note for the requester (optional)',
  REJECT: 'Reject',
  REJECT_REASON: 'Reason (required)',
  REJECT_CONFIRM: 'Reject order',
  APPROVED: (po: string) => `${po} approved`,
  REJECTED: (po: string) => `${po} rejected`,
  REMOVE_LINE: 'Remove this line',
  RESTORE_LINE: 'Keep this line',
  DECISION: 'Decision',
  TIMELINE: 'History',
  // payment + documents (2026-11-12)
  PAYMENT: 'Payment',
  DOCUMENTS: 'Payments & documents',
  DOCUMENTS_SUB: 'Proforma, invoice and proof of payment: PDF, PNG or JPG up to 10 MB. A new file of the same kind replaces the old one (kept).',
  NO_DOCUMENTS: 'No documents uploaded yet.',
  KYC_TITLE: 'Buyer documents',
  KYC_MISSING: (n: number) => (n ? `${n} still to upload` : 'All uploaded'),
  UPLOAD: 'Upload file',
  UPLOADING: 'Uploading…',
  UPLOADED: (name: string) => `${name} uploaded`,
  TOO_BIG: 'The file is bigger than 10 MB',
  VIEW: 'View',
  REPLACED: 'replaced',
  PAYMENT_NOTE: 'Note (required to refuse)',
  VERIFY_PAYMENT: 'Verify payment',
  VERIFY_HERE: 'Check the proof on the left against the order, then verify it or refuse it with a reason.',
  CHECKED_BY: 'Checked by',
  REFUSE_PROOF: 'Refuse proof',
  PAYMENT_NOT_NEEDED: 'Payment not needed',
  /** Payment card + documents (2026-11-13, BulkDocumentsSection). */
  DOCUMENTS_ONLY: 'Documents',
  PAY_AWAITING: 'Unbilled · waiting for the invoice',
  PAY_AWAITING_SUB: 'Finance uploads the invoice and the payment link here. It never holds the order.',
  PAY_INVOICED: 'Invoiced · waiting for the payment',
  PAY_INVOICED_SUB: 'Pay with the link, then upload the proof of payment (PDF / JPG / PNG with the UTR / reference no.).',
  PAY_UPLOADED: 'Payment submitted · waiting to be checked',
  PAY_UPLOADED_SUB: 'Open the proof to check it against the order.',
  PAY_VERIFIED: 'Paid',
  PAY_NOW: 'Pay now',
  PAY_LINK: 'Payment link (https://…)',
  PAY_LINK_SAVE: 'Save payment details',
  PAY_LINK_HINT: 'Paste the https:// link: the buyer sees a Pay now button.',
  PAY_DETAILS_TITLE: 'Pay with',
  PAY_DETAILS_EDIT: 'Payment details (any of: link, QR, bank details)',
  PAY_BANK: 'Bank details (account, IFSC, UPI …)',
  PAY_QR_HINT: 'To add a QR code, upload it below as “Payment QR”.',
  PAY_COPY: 'Copy',
  PAY_COPIED: 'Copied',
  PAY_PROOF_HINT: (n: number) => `Up to ${n} screenshots / files for one payment (UTR / reference visible).`,
  GSTIN_VERIFY: 'Verify GSTIN',
  GSTIN_UNVERIFY: 'Mark unverified',
  PAY_NOT_NEEDED: 'Payment not needed',
  PAY_BY: (name: string, at: string) => `by ${name} · ${at}`,
  REVIEW_VERIFY: 'Review & verify',
  DROP_FILE: (kind: string) => `Drop the ${kind.toLowerCase()} here, or click to choose`,
  DROP_TYPES: 'PDF, PNG or JPG · up to 10 MB · a new file of the same kind replaces the old one (kept)',
  PAYMENT_SAVED: (label: string) => `Payment: ${label}`,
  PAYMENT_HINT: 'Payment never holds the order: approve and process as usual, check the proof whenever it comes.',
  COL_PAYMENT: 'Payment',
  // POST_FG Users & Roles -> Settings -> Bulk Orders (central admin)
  SETTINGS_SUB: 'Bulk Orders portal, per order type. A change applies to orders created after it.',
  PAYMENT_CHECK: 'Proof of payment check',
  APPROVAL_OVER: 'Approval needed above',
  APPROVAL_OVER_UNITS: 'units',
  APPROVAL_NEVER: 'Never by size',
  APPROVAL_HINT: 'An order with MORE units than this needs approval; Porter delivery always does (Marketing, Head office). Empty = never by size. Applies to orders created or edited after the change.',
  PAYMENT_CHECK_HINT: 'ON: new orders get a payment status (awaiting proof); people with "Bulk Orders: verify payments" (admin, developer, or a role it is on for) verify the proof. Never blocks the order.',
  CHANGED_BY: (name: string, at: string) => `Changed by ${name} · ${at}`,
  STATUS_TIMELINE: 'Status timeline',
  CLOSED: 'Order closed',
  CHANGED: (what: string, from: string, to: string) => `${what} ${from} → ${to}`,
  REMOVED: 'removed',
  EDITED_FIELDS: (n: number) => `${n} detail${n === 1 ? '' : 's'} changed`,
  /** v2 1e: edits need a remark; the history shows old -> new. */
  EDIT_REMARK: 'Why are you changing this order?',
  EDIT_REMARK_HINT: 'Required. Kept in the order history with the changes.',
  EDITED_TAG: 'Edited',
  EDITED_TAG_TITLE: (n: number) => `Changed ${n} time${n === 1 ? '' : 's'} after it was submitted: see History`,
  EDITED_BANNER: (n: number) => `This order was changed ${n} time${n === 1 ? '' : 's'} after it was submitted. The changes are in History below.`,
  CHANGE_FROM_TO: (label: string, from: string, to: string) => `${label}: ${from} → ${to}`,
  LINE_ADDED: (code: string, qty: number) => `${code}: added (${qty})`,
  LINE_REMOVED: (code: string) => `${code}: removed`,
  EMPTY_VALUE: '(empty)',
  // Institutional requester details (2026-11-12, required where marked)
  INSTITUTION_TITLE: 'Institution (billing)',
  INSTITUTION_SUB: 'Used for the invoice and the customer in Uniware.',
  INSTITUTION_NAME: 'Institution name',
  GSTIN: 'GSTIN (optional)',
  CONTACT_EMAIL: 'Contact email (optional)',
  BILLING_SAME: 'Billing address is the same as the delivery address',
  BILLING_LINE: 'Billing address',
  BAD_GSTIN: 'GSTIN: 15 characters, e.g. 27AAAAA0000A1Z5',
  BAD_EMAIL: 'Not an email address',
  // Step 3b: our team creates the sale order in POST_FG
  SALE_ORDER: 'Sale order',
  PROCESS_TITLE: 'Create sale order',
  PROCESS_SUB: 'Create the customer in Uniware if needed, then fill these. The sale order goes to Processed and PO Overview like any PO.',
  WAREHOUSE: 'Warehouse',
  PICK_WAREHOUSE: 'Pick a warehouse',
  SEARCH_WAREHOUSE: 'Search warehouse code or name…',
  NO_WAREHOUSE: 'No warehouse matches',
  UNIWARE_CHANNEL: 'Uniware channel',
  CUSTOMER_CODE: 'Uniware customer code',
  /** 2026-12-02: only Institutional needs the customer code. */
  OPTIONAL: '(optional)',
  /** 2026-12-02 (user): the warehouse decides the sale order. */
  KIND_B2B: 'Mother warehouse = B2B sale order: customer code required; Uniware takes the address from that customer.',
  KIND_ADDRESS: "Child warehouse: no customer code needed; Create in Uniware sends this order's delivery address.",
  NO_CODE_YET: 'No Uniware customer for this address yet: create one in Uniware with this address, then type its code here. It is saved for this address, so the next order fills it in.',
  COPY_ADDRESS: 'Copy address',
  COPIED: 'Copied',
  NO_CODE_SAVED: 'no customer code yet',
  CODE_DIFFERS: (saved: string, typed: string) => `This address already has the customer code ${saved}. Use ${saved}, or save ${typed} for this address instead?`,
  USE_SAVED: (code: string) => `Use ${code}`,
  /** 2026-12-03 (user: "like the D2C order"): several receivers = one sale order each. */
  SO_RECEIVERS_TITLE: (n: number) => `${n} receivers: one sale order each`,
  SO_RECEIVERS_SUB: 'Each receiver gets its own sale order code, address and CSV, with all its own items (nothing is split).',
  /** 2026-12-04: each receiver may ship from its own warehouse (starts as the warehouse above). */
  SO_RECEIVERS_SUB_WH: 'Each address can ship from its own warehouse: change it on the row (it starts as the warehouse above). Mother warehouse = that address needs its Uniware customer code.',
  RECEIVER_WAREHOUSE: (n: number) => `Warehouse for receiver ${n}`,
  WAREHOUSE_ALL: 'Warehouse (all addresses)',
  SAVED_CODE: 'saved for this address',
  CODES_DIFFER: 'These addresses already have another customer code:',
  CODE_DIFFERS_ROW: (who: string, saved: string, typed: string) => `${who}: saved ${saved}, typed ${typed}`,
  USE_SAVED_CODES: 'Use the saved codes',
  SAVE_NEW_CODES: 'Save the typed codes for these addresses',
  SAVE_NEW: (code: string) => `Save ${code} for this address`,
  NO_CUSTOMER_CODE: 'no customer code',
  SUGGESTED: 'Saved before for this address / customer',
  USE: 'Use',
  USED_TIMES: (n: number) => `used on ${n} order${n === 1 ? '' : 's'}`,
  MATCHED_BY: { address: 'same delivery address', gstin: 'same GSTIN, other address', name: 'same name + pincode' } as Record<string, string>,
  // address book (2026-11-13, user: "fill it, but they have to create the sale order by checking")
  FILLED_FROM: (n: number, at: string) => `Filled from a saved address (${n === 1 ? 'used once' : `used ${n} times`}, last on ${at}). Check the Uniware channel and customer code before creating.`,
  CHECKED: 'I checked the Uniware channel and customer code for this address',
  HIDE: "Don't suggest",
  HIDE_ASK: 'Stop suggesting this?',
  HIDE_YES: 'Yes',
  HIDE_NO: 'No',
  LAST_USED: (at: string) => `last ${at}`,
  CREATE_SALE_ORDER: 'Create sale order',
  CREATING: 'Creating…',
  CREATED: (code: string) => `Sale order ${code} created`,
  PROCESS_LATER: 'Marketing orders are processed in POST_FG in the next step.',
  FIXED_PRICE_NOTE: (price: string) => `Every unit goes to Uniware at ${price} (no discount). Type the Uniware channel (e.g. JIVA) and its customer code.`,
  PAYMENT_PENDING_NOTE: 'Payment not verified yet: you can still create the sale order; check payment before dispatch.',
} as const

/** v2 1e: names of the order fields in the history (backend field keys -> words). */
export const BULK_FIELD_LABEL: Record<string, string> = {
  orderedBy: 'Ordered by', receiverName: 'Receiver', receiverPhone: 'Receiver phone', neededBy: 'Needed by',
  deliveryMode: 'Order mode', priority: 'Priority', note: 'Special instructions', fastTrackRemarks: 'Why urgent', purpose: 'Purpose',
  locationId: 'Saved location', locationLabel: 'Location name', addressLine: 'Address', city: 'City', state: 'State', pincode: 'Pincode',
  institutionName: 'Institution', gstin: 'GSTIN', contactEmail: 'Contact email',
  billingAddressLine: 'Billing address', billingCity: 'Billing city', billingState: 'Billing state', billingPincode: 'Billing pincode',
}
