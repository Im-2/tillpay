import Constants from 'expo-constants'
import { AppState } from 'react-native'

import { getSessionToken } from './session'

/** The Till Pay backend. Public URL, no secrets: every key lives on the server. */
export const API_URL: string = (Constants.expoConfig?.extra?.apiUrl as string | undefined) ?? 'https://tillpay-pi.vercel.app'

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message)
  }
}

/**
 * Android blocks network access for background apps. When a wallet hands control back,
 * our code can run a moment before this app is in the foreground again, so wait for it.
 */
function waitForForeground(timeoutMs = 4000): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(done, timeoutMs)
    const sub = AppState.addEventListener('change', (s) => s === 'active' && done())
    function done() {
      clearTimeout(timer)
      sub.remove()
      resolve()
    }
  })
}

/** Errors where the request never reached the server, so sending it again is safe. */
function neverSent(e: unknown) {
  return /UnknownHost|Unable to resolve host|ConnectException|Failed to connect|ENOTFOUND/i.test(String(e))
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function api<T>(
  path: string,
  opts: { method?: string; body?: unknown; auth?: boolean; signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  if (opts.auth !== false) {
    const token = getSessionToken()
    if (token) headers.authorization = `Bearer ${token}`
  }
  let res: Response | undefined
  for (let attempt = 0; ; attempt++) {
    await waitForForeground()
    try {
      res = await fetch(`${API_URL}${path}`, {
        method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: opts.signal,
      })
      break
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
      if (attempt < 3 && neverSent(e)) {
        await sleep(400 * (attempt + 1))
        continue
      }
      if (__DEV__) console.warn('[api] fetch failed', `${API_URL}${path}`, String(e))
      throw new ApiError(0, 'offline', 'No connection to Till Pay. Check your internet.')
    }
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    throw new ApiError(res.status, String(json.error ?? 'error'), String(json.message ?? `Request failed (${res.status})`), json)
  }
  return json as T
}

// ---- shared response types (mirror server/src/app.ts) ----

export type Fiat = 'USD' | 'EUR' | 'GBP' | 'INR' | 'NGN'
export type Payout = 'tUSDC' | 'SOL' | 'tSKR' | 'keep'

export interface Shop {
  id: string
  ownerWallet: string
  name: string
  currency: Fiat
  payout: Payout
}

export interface Receipt {
  id: string
  chargeId: string
  seller: string
  buyer: string
  fiatAmount: string
  currency: Fiat
  usdAmount: number
  fiatPerUsd: number
  paid: { symbol: string; amount: string; priceUsd: number }
  received: { symbol: string; amount: string; priceUsd: number }
  priceSource: 'CoinGecko'
  signature: string
  explorerUrl: string
  paidAt: string
  takenBy: { role: 'owner' } | { role: 'attendant'; deviceName: string }
  refund?: { signature: string; explorerUrl: string; at: string }
}

export interface ChargeStatus {
  id: string
  shopName: string
  fiatAmount: string
  currency: Fiat
  payout: Payout
  status: 'open' | 'paid' | 'cancelled' | 'expired'
  expiresAt: number
  receipt: Receipt | null
}

export interface TokenOption {
  symbol: string
  name: string
  isTest: boolean
  balance: string
  required?: string | null
  covers?: boolean
  accepted: boolean
  reason: string | null
  priceUsd?: number | null
  liquidityUsd?: number | null
}

export interface QuoteResponse {
  quoteId: string
  transaction: string
  expiresAt: number
  pay: { symbol: string; amount: string; priceUsd: number }
  sellerGets: { symbol: string; amount: string }
  usdAmount: number
}

export const PAYOUT_LABEL: Record<Payout, string> = {
  tUSDC: 'Test USDC',
  SOL: 'SOL (devnet)',
  tSKR: 'Test SKR',
  keep: 'Keep what the buyer sends',
}
