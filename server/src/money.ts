/** Exact decimal helpers. Amounts on the wire are strings of base units or fixed decimals. */

export function formatUnits(amount: bigint, decimals: number): string {
  const neg = amount < 0n
  const s = (neg ? -amount : amount).toString().padStart(decimals + 1, '0')
  const whole = s.slice(0, s.length - decimals)
  const frac = decimals ? s.slice(s.length - decimals).replace(/0+$/, '') : ''
  return `${neg ? '-' : ''}${whole}${frac ? `.${frac}` : ''}`
}

/** Parses a positive fiat amount like "5", "5.5", "1200.75". At most 2 decimals. */
export function parseFiat(input: unknown): string | null {
  if (typeof input !== 'string' && typeof input !== 'number') return null
  const s = String(input).trim()
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null
  const n = Number(s)
  if (!(n > 0)) return null
  return n.toFixed(2)
}

/** Base units needed to cover `usd` at `priceUsd`, rounded up so the seller is never short. */
export function usdToBaseUnitsCeil(usd: number, priceUsd: number, decimals: number): bigint {
  const raw = (usd / priceUsd) * 10 ** decimals
  return BigInt(Math.ceil(raw - 1e-9))
}

/** Base units worth `usd`, rounded down (what the treasury pays out). */
export function usdToBaseUnitsFloor(usd: number, priceUsd: number, decimals: number): bigint {
  const raw = (usd / priceUsd) * 10 ** decimals
  return BigInt(Math.floor(raw + 1e-9))
}
