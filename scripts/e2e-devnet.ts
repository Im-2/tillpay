/**
 * End-to-end run of the real server code against Solana devnet.
 *
 *   npx tsx e2e-devnet.ts
 *
 * Real: the Hono app, transaction building, wallet signatures (local test
 * keypairs standing in for Mobile Wallet Adapter), treasury co-signing, devnet
 * sends, on-chain verification, refund. Storage is in-memory instead of Redis.
 * Prices come from CoinGecko when COINGECKO_API_KEY is set (server/.env.local);
 * otherwise from fixed test values, and the run says so.
 */
import { generateKeyPairSync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createKeyPairSignerFromBytes,
  getBase64Decoder,
  getBase64Encoder,
  getTransactionDecoder,
  getTransactionEncoder,
  partiallySignTransaction,
  type KeyPairSigner,
  type Transaction,
} from '@solana/kit'

import { createApp } from '../server/src/create-app.js'
import { createCoinGecko, type PriceSource } from '../server/src/coingecko.js'
import { createRpcChain, loadTreasury } from '../server/src/solana.js'
import { createMemoryKv } from '../server/src/store.js'
import { createSeekerChecker } from '../server/src/seeker.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const env = Object.fromEntries(
  (() => {
    try {
      return readFileSync(resolve(root, 'server/.env.local'), 'utf8')
        .split('\n')
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^(["'])(.*)\1$/, '$2')])
    } catch {
      return []
    }
  })(),
)

async function newSigner(): Promise<KeyPairSigner> {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const bytes = new Uint8Array([
    ...privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32),
    ...publicKey.export({ format: 'der', type: 'spki' }).subarray(-32),
  ])
  return createKeyPairSignerFromBytes(bytes)
}

const FIXED: PriceSource = {
  async tokenPricesUsd(mints) {
    const table: Record<string, number> = {
      So11111111111111111111111111111111111111112: 55.8,
      EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 1,
      SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3: 0.0084,
      DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: 0.00000178,
      JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: 0.18,
    }
    return Object.fromEntries(mints.map((m) => [m, table[m] ?? null]))
  },
  async pools() {
    return { totalLiquidityUsd: 10_000_000, oldestPoolCreatedAt: '2024-01-01T00:00:00Z', poolCount: 10, buys24h: 100, sells24h: 100 }
  },
  async fiatPerUsd(f) {
    return ({ USD: 1, EUR: 0.93, GBP: 0.78, INR: 92, NGN: 1370 } as const)[f]
  },
  async tokenInfo() {
    return { name: '', symbol: '', imageUrl: null }
  },
}

const b64 = { enc: getBase64Encoder(), dec: getBase64Decoder() }
async function sign(signer: KeyPairSigner, txB64: string) {
  const tx = getTransactionDecoder().decode(new Uint8Array(b64.enc.encode(txB64))) as Transaction
  const signed = await partiallySignTransaction([signer.keyPair], tx)
  return b64.dec.decode(new Uint8Array(getTransactionEncoder().encode(signed)))
}

async function main() {
  const kv = createMemoryKv()
  const cgKey = process.env.COINGECKO_API_KEY ?? env.COINGECKO_API_KEY
  const prices = cgKey ? createCoinGecko({ apiKey: cgKey, kv }) : FIXED
  console.log(cgKey ? 'PRICES: live CoinGecko (Demo API)' : 'PRICES: FIXED TEST VALUES (no CoinGecko key yet). Chain activity below is real.')
  const treasurySecret = readFileSync(resolve(root, '.secrets/treasury.json'), 'utf8')
  const app = createApp({
    kv,
    chain: createRpcChain(process.env.SOLANA_RPC_URL ?? 'https://api.devnet.solana.com'),
    prices,
    treasury: () => loadTreasury(treasurySecret),
    push: async () => undefined,
    seeker: createSeekerChecker('https://api.mainnet-beta.solana.com'),
    baseUrl: 'https://tillpay-pi.vercel.app',
    now: Date.now,
  })
  const call = async (method: string, path: string, body?: unknown, token?: string) => {
    const res = await app.request(path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-forwarded-for': '127.0.0.1' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const json = (await res.json()) as any
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json)}`)
    return json
  }
  const step = (s: string) => console.log(`\n== ${s}`)

  const owner = await newSigner()
  const buyer = await newSigner()
  console.log('owner', owner.address, '\nbuyer', buyer.address)

  step('Faucet: test money to buyer (real devnet tx)')
  const f = await call('POST', '/faucet', { wallet: buyer.address })
  console.log(f.explorerUrl)

  step('Owner signs in with a wallet message signature')
  const ch = await call('POST', '/auth/challenge', { wallet: owner.address })
  const [sig] = await owner.signMessages([{ content: new TextEncoder().encode(ch.message), signatures: {} }])
  const { token } = await call('POST', '/auth/verify', { wallet: owner.address, message: ch.message, signature: b64.dec.decode(new Uint8Array(sig[owner.address])) })
  await call('PUT', '/shops/me', { name: 'E2E Corner Shop', currency: 'USD', payout: 'tUSDC' }, token)

  step('Charge $2.00, buyer pays in tBONK, seller receives tUSDC (one atomic tx)')
  const c1 = await call('POST', '/charges', { amount: '2.00' }, token)
  const opts = await call('GET', `/charges/${c1.charge.id}/options?buyer=${buyer.address}`)
  for (const o of opts.options) console.log(`  ${o.symbol.padEnd(6)} balance ${o.balance.padEnd(14)} needs ${String(o.required).padEnd(14)} ${o.accepted ? 'accepted' : 'REFUSED: ' + o.reason}`)
  const q1 = await call('POST', '/quotes', { chargeId: c1.charge.id, buyer: buyer.address, token: 'tBONK' })
  console.log(`  quote: pay ${q1.pay.amount} tBONK, seller gets ${q1.sellerGets.amount} tUSDC`)
  const r1 = (await call('POST', `/quotes/${q1.quoteId}/submit`, { transaction: await sign(buyer, q1.transaction) })).receipt
  console.log('  paid + verified on chain:', r1.explorerUrl)
  const status = await call('GET', `/charges/${c1.charge.id}`)
  console.log('  seller poll sees:', status.status)

  step('Second payment on the same charge is refused')
  const second = await app.request('/quotes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chargeId: c1.charge.id, buyer: buyer.address, token: 'tUSDC' }) })
  console.log('  ', second.status, (await second.json() as any).error)

  step('Owner refunds the sale (owner signs, treasury pays the fee)')
  const rf = await call('POST', `/receipts/${r1.id}/refund`, {}, token)
  const refunded = (await call('POST', `/refunds/${rf.refundId}/submit`, { transaction: await sign(owner, rf.transaction) }, token)).receipt
  console.log('  refunded:', refunded.refund.explorerUrl)
  const again = await app.request(`/receipts/${r1.id}/refund`, { method: 'POST', headers: { authorization: `Bearer ${token}` } })
  console.log('  second refund attempt:', again.status, (await again.json() as any).error)

  step('Shop switches to "keep what the buyer sends"; buyer pays $1.50 in SOL directly')
  await call('PUT', '/shops/me', { name: 'E2E Corner Shop', currency: 'USD', payout: 'keep' }, token)
  const c2 = await call('POST', '/charges', { amount: '1.50' }, token)
  const q2 = await call('POST', '/quotes', { chargeId: c2.charge.id, buyer: buyer.address, token: 'SOL' })
  const r2 = (await call('POST', `/quotes/${q2.quoteId}/submit`, { transaction: await sign(buyer, q2.transaction) })).receipt
  console.log(`  paid ${r2.paid.amount} SOL directly:`, r2.explorerUrl)

  console.log('\nE2E OK')
}

main().catch((e) => {
  console.error('\nE2E FAILED:', e.message ?? e)
  process.exit(1)
})
