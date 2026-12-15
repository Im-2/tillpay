import { useEffect, useState } from 'react'

import { api } from './api'

/** Real mainnet SKR market data, read-only, via our server and CoinGecko. */
export interface SkrMarket {
  symbol: 'SKR'
  network: 'mainnet'
  mint: string
  priceUsd: number
  liquidityUsd: number
  poolCount: number
  buys24h: number
  sells24h: number
  source: 'CoinGecko'
  note: string
}

export type SkrMarketState = { status: 'loading' } | { status: 'ready'; data: SkrMarket } | { status: 'unavailable' }

export function useSkrMarket(enabled: boolean): SkrMarketState {
  const [state, setState] = useState<SkrMarketState>({ status: 'loading' })
  useEffect(() => {
    if (!enabled) return
    let live = true
    api<SkrMarket>('/skr/market', { auth: false })
      .then((data) => live && setState({ status: 'ready', data }))
      .catch(() => live && setState({ status: 'unavailable' }))
    return () => {
      live = false
    }
  }, [enabled])
  return state
}

/** Whether the wallet holds a Seeker Genesis Token on mainnet. 'unknown' means the check could not run. */
export function useSeekerOwner(wallet: string | undefined): 'yes' | 'no' | 'unknown' {
  const [result, setResult] = useState<{ wallet: string; holds: boolean } | null>(null)
  useEffect(() => {
    if (!wallet) return
    let live = true
    api<{ holdsSgt: boolean }>(`/seeker/status?wallet=${wallet}`, { auth: false })
      .then((r) => live && setResult({ wallet, holds: r.holdsSgt }))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [wallet])
  if (!wallet || !result || result.wallet !== wallet) return 'unknown'
  return result.holds ? 'yes' : 'no'
}
