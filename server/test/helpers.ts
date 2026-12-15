import {
  generateKeyPairSigner,
  getBase64Decoder,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getSignatureFromTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  partiallySignTransaction,
  type KeyPairSigner,
  type Transaction,
} from '@solana/kit'
import { TOKEN_PROGRAM_ADDRESS, ASSOCIATED_TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'
import { SYSTEM_PROGRAM_ADDRESS } from '@solana-program/system'

import { createApp, type Deps } from '../src/create-app.js'
import type { PriceSource } from '../src/coingecko.js'
import { PriceUnavailableError } from '../src/coingecko.js'
import type { PoolSummary } from '../src/shield.js'
import type { BalanceDelta, Chain, ConfirmedTx } from '../src/solana.js'
import { createMemoryKv } from '../src/store.js'
import { signInMessage } from '../src/auth.js'

export const b64enc = (bytes: Uint8Array) => getBase64Decoder().decode(bytes)
export const b64dec = (s: string) => new Uint8Array(getBase64Encoder().encode(s))

const readU64 = (d: Uint8Array, off: number) => new DataView(d.buffer, d.byteOffset).getBigUint64(off, true)

/**
 * A chain that "executes" token and SOL transfers by reading the compiled
 * instructions, so balance checks are made against what the transaction really does.
 */
export function createFakeChain() {
  const sent: Transaction[] = []
  const results = new Map<string, ConfirmedTx>()
  let failNext: string | null = null

  const chain: Chain & { sent: Transaction[]; failNext(msg: string): void } = {
    sent,
    failNext(msg) {
      failNext = msg
    },
    async latestLifetime() {
      return { blockhash: '11111111111111111111111111111111' as never, lastValidBlockHeight: 1000n }
    },
    async sendAndConfirm(tx) {
      for (const [, sig] of Object.entries(tx.signatures)) {
        if (!sig) throw new Error('missing signature')
      }
      if (failNext) {
        const m = failNext
        failNext = null
        throw new Error(m)
      }
      sent.push(tx)
      const signature = getSignatureFromTransaction(tx)
      const msg = getCompiledTransactionMessageDecoder().decode(tx.messageBytes) as unknown as {
        staticAccounts: string[]
        instructions: { programAddressIndex: number; accountIndices?: number[]; data?: Uint8Array }[]
      }
      const keys = msg.staticAccounts
      const ataOwner = new Map<string, { owner: string; mint: string }>()
      const deltas = new Map<string, bigint>()
      const add = (owner: string, mint: string | null, d: bigint) => {
        const k = `${owner}|${mint ?? ''}`
        deltas.set(k, (deltas.get(k) ?? 0n) + d)
      }
      for (const ix of msg.instructions) {
        const program = keys[ix.programAddressIndex]
        const acc = (ix.accountIndices ?? []).map((i) => keys[i])
        const data = ix.data ?? new Uint8Array()
        if (program === ASSOCIATED_TOKEN_PROGRAM_ADDRESS) {
          ataOwner.set(acc[1], { owner: acc[2], mint: acc[3] })
        } else if (program === TOKEN_PROGRAM_ADDRESS && data[0] === 12) {
          const [, mint, dest, authority] = acc
          const amount = readU64(data, 1)
          add(authority, mint, -amount)
          add(ataOwner.get(dest)?.owner ?? `ata:${dest}`, mint, amount)
        } else if (program === SYSTEM_PROGRAM_ADDRESS && data[0] === 2) {
          const amount = readU64(data, 4)
          add(acc[0], null, -amount)
          add(acc[1], null, amount)
        }
      }
      const list: BalanceDelta[] = [...deltas].map(([k, delta]) => {
        const [owner, mint] = k.split('|')
        return { owner, mint: mint || null, delta }
      })
      results.set(signature, { signature, err: null, deltas: list, memos: [] })
      return signature
    },
    async getConfirmedTx(signature) {
      return results.get(signature) ?? null
    },
    async balances() {
      return new Proxy({} as Record<string, bigint>, { get: () => 10n ** 15n })
    },
  }
  return chain
}

export function createFakePrices(overrides: Partial<Record<string, { price: number | null; pools: PoolSummary }>> = {}) {
  let down = false
  const old = '2024-01-01T00:00:00Z'
  const deep: PoolSummary = { totalLiquidityUsd: 50_000_000, oldestPoolCreatedAt: old, poolCount: 20, buys24h: 1000, sells24h: 1000 }
  const table: Record<string, { price: number | null; pools: PoolSummary }> = {
    So11111111111111111111111111111111111111112: { price: 150, pools: deep },
    EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { price: 1, pools: deep },
    SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3: { price: 0.0084, pools: { ...deep, totalLiquidityUsd: 900_000 } },
    DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: { price: 0.0000018, pools: deep },
    JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { price: 0.5, pools: deep },
    ...(overrides as Record<string, { price: number | null; pools: PoolSummary }>),
  }
  const source: PriceSource & { setDown(v: boolean): void; calls: number } = {
    calls: 0,
    setDown(v) {
      down = v
    },
    async tokenPricesUsd(mints) {
      source.calls++
      if (down) throw new PriceUnavailableError('down')
      return Object.fromEntries(mints.map((m) => [m, table[m]?.price ?? null]))
    },
    async pools(mint) {
      if (down) throw new PriceUnavailableError('down')
      return table[mint]?.pools ?? { totalLiquidityUsd: 0, oldestPoolCreatedAt: null, poolCount: 0, buys24h: 0, sells24h: 0 }
    },
    async fiatPerUsd(fiat) {
      if (down) throw new PriceUnavailableError('down')
      return { USD: 1, EUR: 0.93, GBP: 0.78, INR: 92, NGN: 1370 }[fiat]
    },
    async tokenInfo() {
      return { name: 'x', symbol: 'x', imageUrl: null }
    },
  }
  return source
}

export async function setup() {
  let clock = Date.parse('2026-12-15T12:00:00Z')
  const kv = createMemoryKv(() => clock)
  const chain = createFakeChain()
  const prices = createFakePrices()
  const treasury = await generateKeyPairSigner()
  const pushed: unknown[] = []
  const seekerHolders = new Set<string>()
  let seekerDown = false
  const deps: Deps = {
    kv,
    chain,
    prices,
    treasury: async () => treasury,
    push: async (m) => {
      pushed.push(...m)
    },
    seeker: {
      async sgtMints(wallet) {
        if (seekerDown) throw new Error('mainnet unreachable')
        return seekerHolders.has(wallet) ? ['SGTmintFake111111111111111111111111111111111'] : []
      },
    },
    baseUrl: 'https://tillpay.test',
    now: () => clock,
  }
  const app = createApp(deps)

  async function call(method: string, path: string, opts: { body?: unknown; token?: string; ip?: string } = {}) {
    const res = await app.request(path, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
        ...(opts.ip ? { 'x-forwarded-for': opts.ip } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    })
    return { status: res.status, json: (await res.json().catch(() => null)) as any }
  }

  async function signInOwner(owner: KeyPairSigner) {
    const ch = await call('POST', '/auth/challenge', { body: { wallet: owner.address } })
    const [sig] = await owner.signMessages([{ content: new TextEncoder().encode(ch.json.message), signatures: {} }])
    const res = await call('POST', '/auth/verify', {
      body: { wallet: owner.address, message: ch.json.message, signature: b64enc(new Uint8Array(sig[owner.address])) },
    })
    return res.json.token as string
  }

  async function ownerWithShop(payout = 'tUSDC', currency = 'USD') {
    const owner = await generateKeyPairSigner()
    const token = await signInOwner(owner)
    await call('PUT', '/shops/me', { token, body: { name: 'Corner Shop', currency, payout } })
    return { owner, token }
  }

  /** Buyer signs exactly the bytes the server returned. */
  async function signQuote(buyer: KeyPairSigner, txB64: string) {
    const tx = getTransactionDecoder().decode(b64dec(txB64)) as Transaction
    // Partial: the treasury signature is added by the server after it checks the bytes.
    const signed = await partiallySignTransaction([buyer.keyPair], tx)
    return b64enc(new Uint8Array(getTransactionEncoder().encode(signed)))
  }

  return {
    app,
    kv,
    chain,
    prices,
    treasury,
    pushed,
    seekerHolders,
    setSeekerDown: (v: boolean) => {
      seekerDown = v
    },
    call,
    signInOwner,
    ownerWithShop,
    signQuote,
    advance: (ms: number) => {
      clock += ms
    },
    signInMessage,
  }
}
