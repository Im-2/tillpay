import type { KeyPairSigner } from '@solana/kit'

import { createApp } from './app.js'
import { createCoinGecko } from './coingecko.js'
import { expoPushSender } from './push.js'
import { createRpcChain, loadTreasury } from './solana.js'
import { createUpstashKv } from './store.js'

// Vercel entrypoint (Hono zero-config). Secrets come from environment variables only.
const kv = createUpstashKv()
let treasury: Promise<KeyPairSigner> | null = null

const app = createApp({
  kv,
  chain: createRpcChain(process.env.SOLANA_RPC_URL ?? 'https://api.devnet.solana.com'),
  prices: createCoinGecko({ apiKey: process.env.COINGECKO_API_KEY ?? '', kv }),
  treasury: () => (treasury ??= loadTreasury(process.env.TREASURY_SECRET_KEY)),
  push: expoPushSender,
  baseUrl: (process.env.PUBLIC_BASE_URL ?? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? 'localhost'}`).replace(/\/$/, ''),
  now: Date.now,
})

export default app
