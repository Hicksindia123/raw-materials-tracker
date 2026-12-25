// The purchase pipeline as the board sees it. The backend enforces the same rules.

export const STATUS = {
  NEW: 'New',
  PLACED: 'Order placed',
  UNABLE: 'Unable to get parts',
  PI: 'PI received',
  DISPATCHED: 'Dispatched',
  EXPECTED: 'Expected shipment',
  RECEIVED: 'Goods received',
  HANDED: 'Handed to production',
}

/** Fallbacks if the backend doesn't send them (it does: listOrders returns both). */
export const ALL_STATUSES = Object.values(STATUS)
export const MANUAL_STATUSES = [STATUS.NEW, STATUS.PLACED, STATUS.UNABLE, STATUS.PI, STATUS.DISPATCHED, STATUS.EXPECTED]

/** The one-tap next step on a card, and which field to fill in for it. */
export const NEXT_STEP = {
  [STATUS.NEW]: { to: STATUS.PLACED, label: 'Mark order placed', focus: 'supplier' },
  [STATUS.UNABLE]: { to: STATUS.PLACED, label: 'Retry: order placed', focus: 'supplier' },
  [STATUS.PLACED]: { to: STATUS.PI, label: 'PI received', focus: 'pi_no' },
  [STATUS.PI]: { to: STATUS.DISPATCHED, label: 'Mark dispatched', focus: 'dispatch_date' },
  [STATUS.DISPATCHED]: { to: STATUS.EXPECTED, label: 'Set expected shipment', focus: 'expected_shipment' },
}

/** Colour accents per column. Status is always written out too, never shown by colour alone. */
export const STATUS_STYLE = {
  [STATUS.NEW]: { dot: 'bg-slate-400', badge: 'bg-slate-100 text-slate-700' },
  [STATUS.PLACED]: { dot: 'bg-blue-500', badge: 'bg-blue-50 text-blue-800' },
  [STATUS.UNABLE]: { dot: 'bg-amber-500', badge: 'bg-amber-100 text-amber-900' },
  [STATUS.PI]: { dot: 'bg-indigo-500', badge: 'bg-indigo-50 text-indigo-800' },
  [STATUS.DISPATCHED]: { dot: 'bg-violet-500', badge: 'bg-violet-50 text-violet-800' },
  [STATUS.EXPECTED]: { dot: 'bg-cyan-600', badge: 'bg-cyan-50 text-cyan-900' },
  [STATUS.RECEIVED]: { dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-800' },
  [STATUS.HANDED]: { dot: 'bg-emerald-700', badge: 'bg-emerald-100 text-emerald-900' },
}

/** Orders that left the manual pipeline can't be dragged or moved by hand. */
export const isLocked = (order) => order.status === STATUS.RECEIVED || order.status === STATUS.HANDED

/** Goods can be received once an order is placed, until nothing is outstanding. */
export const canReceive = (order) =>
  ![STATUS.NEW, STATUS.UNABLE, STATUS.HANDED].includes(order.status) && order.outstanding_qty > 0

export const EDITABLE_FIELDS = ['status', 'supplier', 'pi_no', 'pi_url', 'dispatch_date', 'expected_shipment', 'note']
