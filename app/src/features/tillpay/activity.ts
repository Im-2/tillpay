import type { Receipt } from './api'

export interface Bar {
  label: string
  value: number
}

export interface Activity {
  total: number
  previousTotal: number
  bars: Bar[]
  /** True when we hold fewer sales than the window could contain, so the numbers may be incomplete. */
  maybeIncomplete: boolean
}

const DAY = 86_400_000

/** Local day number for a timestamp, given the phone's UTC offset in minutes. */
const dayOf = (t: number, tzMin: number) => Math.floor((t + tzMin * 60_000) / DAY)

/**
 * Real sales per local day over the last `days` days, and the same total for the `days` before that.
 * Only counts sales in the shop currency that were not refunded. Nothing is estimated.
 */
export function buildActivity(receipts: Receipt[], currency: string, days: number, now: number, tzMin: number, listCap = 100): Activity {
  const today = dayOf(now, tzMin)
  const first = today - days + 1
  const buckets = new Array<number>(days).fill(0)
  let previousTotal = 0
  let oldest = Infinity
  for (const r of receipts) {
    const t = Date.parse(r.paidAt)
    oldest = Math.min(oldest, t)
    if (r.refund || r.currency !== currency) continue
    const d = dayOf(t, tzMin)
    const amt = Number(r.fiatAmount)
    if (d >= first && d <= today) buckets[d - first] += amt
    else if (d >= first - days && d < first) previousTotal += amt
  }
  const bars = buckets.map((value, i) => ({
    value,
    label: new Date((first + i) * DAY - tzMin * 60_000 + tzMin * 60_000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
  }))
  const total = buckets.reduce((a, b) => a + b, 0)
  // If we got a full page of receipts and the oldest one is newer than the start of the previous window, older sales may be missing.
  const maybeIncomplete = receipts.length >= listCap && oldest > (first - days) * DAY - tzMin * 60_000
  return { total, previousTotal, bars, maybeIncomplete }
}

/** Percentage change versus the previous window, or null when there is nothing real to compare with. */
export function changePct(a: Activity): number | null {
  if (a.previousTotal <= 0) return null
  return ((a.total - a.previousTotal) / a.previousTotal) * 100
}
