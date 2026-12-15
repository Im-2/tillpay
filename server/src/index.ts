import { Hono } from 'hono'
import type { KeyPairSigner } from '@solana/kit'

import { createApp } from './create-app.js'
import { createCoinGecko } from './coingecko.js'
import { expoPushSender } from './push.js'
import { createSeekerChecker } from './seeker.js'
import { createRpcChain, loadTreasury } from './solana.js'
import { createUpstashKv, type Kv } from './store.js'

// Vercel entrypoint (Hono zero-config). Secrets come from environment variables only.

// Created on first use, so a missing Redis config fails the request that needs it, not every request.
let real: Kv | null = null
const kv = new Proxy({} as Kv, {
  get: (_t, prop: keyof Kv) => {
    real ??= createUpstashKv()
    const v = real[prop]
    return typeof v === 'function' ? v.bind(real) : v
  },
})

let treasury: Promise<KeyPairSigner> | null = null

const api = createApp({
  kv,
  chain: createRpcChain(process.env.SOLANA_RPC_URL ?? 'https://api.devnet.solana.com'),
  prices: createCoinGecko({ apiKey: process.env.COINGECKO_API_KEY ?? '', kv }),
  treasury: () => (treasury ??= loadTreasury(process.env.TREASURY_SECRET_KEY)),
  push: expoPushSender,
  // The Seeker Genesis Token only exists on mainnet; this is a read-only lookup.
  seeker: createSeekerChecker(process.env.SOLANA_MAINNET_RPC_URL ?? 'https://api.mainnet-beta.solana.com'),
  baseUrl: (process.env.PUBLIC_BASE_URL ?? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? 'localhost'}`).replace(/\/$/, ''),
  now: Date.now,
})

const app = new Hono()
app.route('/', api)

export default app
