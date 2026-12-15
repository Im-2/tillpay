import type { Kv } from './store.js'
import type { PoolSummary } from './shield.js'
import type { FiatCurrency } from './tokens.js'

/**
 * Everything Till Pay needs from CoinGecko. Implemented against the Demo API
 * (https://api.coingecko.com/api/v3, header x-cg-demo-api-key). The key never
 * leaves the server.
 */
export interface PriceSource {
  /** USD price per token for each mainnet mint; null where CoinGecko has none. */
  tokenPricesUsd(mints: string[]): Promise<Record<string, number | null>>
  pools(mint: string): Promise<PoolSummary>
  /** How many units of `fiat` one US dollar buys. */
  fiatPerUsd(fiat: FiatCurrency): Promise<number>
  tokenInfo(mint: string): Promise<{ name: string; symbol: string; imageUrl: string | null }>
}

export class PriceUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PriceUnavailableError'
  }
}

export const CACHE_SECONDS = { price: 20, pools: 300, fx: 60, info: 86_400 } as const

const BASE = 'https://api.coingecko.com/api/v3'

export function createCoinGecko(opts: { apiKey: string; kv: Kv; fetchImpl?: typeof fetch }): PriceSource {
  const { apiKey, kv } = opts
  const fetchImpl = opts.fetchImpl ?? fetch

  async function call<T>(path: string): Promise<T> {
    let res: Response
    try {
      res = await fetchImpl(`${BASE}${path}`, {
        headers: { accept: 'application/json', 'x-cg-demo-api-key': apiKey },
        signal: AbortSignal.timeout(8000),
      })
    } catch (e) {
      throw new PriceUnavailableError(`CoinGecko unreachable: ${(e as Error).message}`)
    }
    if (!res.ok) {
      throw new PriceUnavailableError(`CoinGecko ${path.split('?')[0]} returned ${res.status}`)
    }
    return (await res.json()) as T
  }

  return {
    async tokenPricesUsd(mints) {
      const out: Record<string, number | null> = {}
      const missing: string[] = []
      for (const m of mints) {
        const cached = await kv.get<{ p: number | null }>(`cg:price:${m}`)
        if (cached) out[m] = cached.p
        else missing.push(m)
      }
      if (missing.length) {
        const json = await call<{ data: { attributes: { token_prices: Record<string, string | null> } } }>(
          `/onchain/simple/networks/solana/token_price/${missing.join(',')}`,
        )
        const prices = json.data?.attributes?.token_prices ?? {}
        for (const m of missing) {
          const raw = prices[m] ?? null
          const p = raw === null ? null : Number(raw)
          out[m] = p !== null && Number.isFinite(p) && p > 0 ? p : null
          await kv.set(`cg:price:${m}`, { p: out[m] }, { ex: CACHE_SECONDS.price })
        }
      }
      return out
    },

    async pools(mint) {
      const cached = await kv.get<PoolSummary>(`cg:pools:${mint}`)
      if (cached) return cached
      const json = await call<{
        data: {
          attributes: {
            reserve_in_usd: string | null
            pool_created_at: string | null
            transactions?: { h24?: { buys?: number; sells?: number } }
          }
        }[]
      }>(`/onchain/networks/solana/tokens/${mint}/pools`)
      const pools = json.data ?? []
      let total = 0
      let oldest: string | null = null
      let buys = 0
      let sells = 0
      for (const p of pools) {
        const a = p.attributes
        const r = Number(a.reserve_in_usd ?? 0)
        if (Number.isFinite(r)) total += r
        if (a.pool_created_at && (!oldest || Date.parse(a.pool_created_at) < Date.parse(oldest))) {
          oldest = a.pool_created_at
        }
        buys += a.transactions?.h24?.buys ?? 0
        sells += a.transactions?.h24?.sells ?? 0
      }
      const summary: PoolSummary = {
        totalLiquidityUsd: total,
        oldestPoolCreatedAt: oldest,
        poolCount: pools.length,
        buys24h: buys,
        sells24h: sells,
      }
      await kv.set(`cg:pools:${mint}`, summary, { ex: CACHE_SECONDS.pools })
      return summary
    },

    async fiatPerUsd(fiat) {
      if (fiat === 'USD') return 1
      const key = `cg:fx`
      let rates = await kv.get<Record<string, number>>(key)
      if (!rates) {
        const json = await call<{ rates: Record<string, { value: number }> }>(`/exchange_rates`)
        rates = Object.fromEntries(Object.entries(json.rates).map(([k, v]) => [k, v.value]))
        await kv.set(key, rates, { ex: CACHE_SECONDS.fx })
      }
      const usd = rates['usd']
      const f = rates[fiat.toLowerCase()]
      if (!usd || !f) throw new PriceUnavailableError(`No CoinGecko exchange rate for ${fiat}`)
      return f / usd
    },

    async tokenInfo(mint) {
      const cached = await kv.get<{ name: string; symbol: string; imageUrl: string | null }>(`cg:info:${mint}`)
      if (cached) return cached
      const json = await call<{ data: { attributes: { name: string; symbol: string; image_url: string | null } } }>(
        `/onchain/networks/solana/tokens/${mint}/info`,
      )
      const a = json.data.attributes
      const info = { name: a.name, symbol: a.symbol, imageUrl: a.image_url && a.image_url !== 'missing.png' ? a.image_url : null }
      await kv.set(`cg:info:${mint}`, info, { ex: CACHE_SECONDS.info })
      return info
    },
  }
}
