/** Quantities in Indian grouping (1,23,456), up to 3 decimals. */
export const formatQty = (n) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 3 })

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Today's date as yyyy-mm-dd in the device's time zone. */
export function todayIso(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

/**
 * Backend timestamps are local ISO strings ("2026-12-24T18:05:00+05:30"). Shown as written,
 * without time-zone conversion: "today at 18:05" or "24 Dec, 18:05".
 */
export function formatWhen(timestamp, today = todayIso()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(String(timestamp || ''))
  if (!m) return ''
  const [, y, mo, d, time] = m
  if (`${y}-${mo}-${d}` === today) return `today at ${time}`
  return `${Number(d)} ${MONTHS[Number(mo) - 1]}${y !== today.slice(0, 4) ? ` ${y}` : ''}, ${time}`
}

export const isToday = (timestamp, today = todayIso()) => String(timestamp || '').slice(0, 10) === today
