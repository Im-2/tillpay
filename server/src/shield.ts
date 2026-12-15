/** Junk-token shield rules. All thresholds live here. */
export const SHIELD = {
  /** Refuse if the token's total pool liquidity is under this (USD). */
  MIN_LIQUIDITY_USD: 50_000,
  /** Refuse if the oldest pool is younger than this (hours). */
  MIN_OLDEST_POOL_AGE_HOURS: 24,
  /** Refuse if the payment is more than this share of total liquidity. */
  MAX_PAYMENT_SHARE_OF_LIQUIDITY: 0.01,
} as const

export interface PoolSummary {
  /** Sum of reserve_in_usd across the pools CoinGecko returned. */
  totalLiquidityUsd: number
  /** ISO time of the oldest pool, or null if there are no pools. */
  oldestPoolCreatedAt: string | null
  poolCount: number
  buys24h: number
  sells24h: number
}

export type ShieldResult =
  | { accepted: true; liquidityUsd: number; oldestPoolAgeHours: number }
  | { accepted: false; code: ShieldCode; reason: string; liquidityUsd?: number; oldestPoolAgeHours?: number }

export type ShieldCode = 'no_price' | 'no_data' | 'low_liquidity' | 'young_pool' | 'payment_too_large'

const usd = (n: number) =>
  n >= 1000 ? `$${Math.round(n).toLocaleString('en-US')}` : `$${n.toFixed(2)}`

export function evaluateShield(input: {
  priceUsd: number | null
  pools: PoolSummary | null
  paymentUsd: number
  now: number
}): ShieldResult {
  const { priceUsd, pools, paymentUsd, now } = input
  if (pools === null) {
    return { accepted: false, code: 'no_data', reason: 'Price data is unavailable right now, so this token cannot be accepted.' }
  }
  if (priceUsd === null || !(priceUsd > 0)) {
    return { accepted: false, code: 'no_price', reason: 'CoinGecko has no price for this token.' }
  }
  const liquidity = pools.totalLiquidityUsd
  const ageHours = pools.oldestPoolCreatedAt
    ? (now - Date.parse(pools.oldestPoolCreatedAt)) / 3_600_000
    : 0
  const figures = { liquidityUsd: liquidity, oldestPoolAgeHours: ageHours }

  if (liquidity < SHIELD.MIN_LIQUIDITY_USD) {
    return {
      accepted: false,
      code: 'low_liquidity',
      reason: `Only ${usd(liquidity)} of trading liquidity. Till Pay needs at least ${usd(SHIELD.MIN_LIQUIDITY_USD)} so the price is real.`,
      ...figures,
    }
  }
  if (ageHours < SHIELD.MIN_OLDEST_POOL_AGE_HOURS) {
    return {
      accepted: false,
      code: 'young_pool',
      reason: `Its oldest market is only ${Math.max(0, ageHours).toFixed(1)} hours old. Till Pay waits ${SHIELD.MIN_OLDEST_POOL_AGE_HOURS} hours.`,
      ...figures,
    }
  }
  if (paymentUsd > liquidity * SHIELD.MAX_PAYMENT_SHARE_OF_LIQUIDITY) {
    return {
      accepted: false,
      code: 'payment_too_large',
      reason: `This payment (${usd(paymentUsd)}) is more than ${SHIELD.MAX_PAYMENT_SHARE_OF_LIQUIDITY * 100}% of the token's ${usd(liquidity)} liquidity.`,
      ...figures,
    }
  }
  return { accepted: true, ...figures }
}
