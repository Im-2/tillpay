import { generateKeyPairSigner, getAddressCodec, getBase64Decoder, signBytes } from '@solana/kit'
import { describe, expect, it } from 'vitest'

import { completeSignIn, createChallenge } from '../src/auth.js'
import { createMemoryKv } from '../src/store.js'
import {
  addressOf,
  signInWithWallet,
  signTransactionsWithWallet,
  type RunSession,
  type WalletSession,
} from '../../app/src/features/tillpay/wallet-session.js'

const ctx = { chain: 'solana:devnet', identity: { name: 'Till Pay', uri: 'tillpay://app' } }
const b64 = (bytes: Uint8Array) => getBase64Decoder().decode(bytes)

type Signer = Awaited<ReturnType<typeof generateKeyPairSigner>>

/**
 * A wallet that behaves like the two we have seen:
 *  - Fake Wallet: every authorization WITHOUT a token mints a brand new account.
 *  - Phantom: the session is closed as soon as the first authorization finishes
 *    ("Cannot send in CLOSED"), so nothing else can run in that session.
 * Re-authorizing with a token returns the account that token was issued for.
 */
function fakeWallet(opts: { closesAfterFreshAuthorize: boolean }) {
  const byToken = new Map<string, { signer: Signer; addressBase64: string }>()
  const calls = { sessions: 0, freshAuthorize: 0, reauthorize: 0 }
  const run: RunSession = async (fn) => {
    calls.sessions++
    let closed = false
    const guard = () => {
      if (closed) throw new Error('Cannot send in CLOSED')
    }
    const wallet: WalletSession = {
      async authorize(a) {
        guard()
        if (a.auth_token) {
          calls.reauthorize++
          const known = byToken.get(a.auth_token)
          if (!known) throw new Error('-1/auth_token not valid for signing')
          return { accounts: [{ address: known.addressBase64 }], auth_token: a.auth_token }
        }
        calls.freshAuthorize++
        const signer = await generateKeyPairSigner()
        const addressBase64 = b64(new Uint8Array(getAddressCodec().encode(signer.address)))
        const token = `token-${calls.freshAuthorize}`
        byToken.set(token, { signer, addressBase64 })
        if (opts.closesAfterFreshAuthorize) queueMicrotask(() => (closed = true))
        return { accounts: [{ address: addressBase64 }], auth_token: token }
      },
      async signMessages({ addresses, payloads }) {
        guard()
        const entry = [...byToken.values()].find((e) => e.addressBase64 === addresses[0])
        if (!entry) throw new Error('-1/auth_token not valid for signing')
        return Promise.all(payloads.map(async (p) => new Uint8Array(await signBytes(entry.signer.keyPair.privateKey, p))))
      },
      async signTransactions({ transactions }) {
        guard()
        return transactions
      },
    }
    return fn(wallet)
  }
  return { run, calls, byToken }
}

describe('wallet session', () => {
  for (const closes of [false, true]) {
    const name = closes ? 'a wallet that closes after authorizing (Phantom)' : 'a wallet that rotates accounts (Fake Wallet)'
    it(`signs in with the challenged account on ${name}`, async () => {
      const kv = createMemoryKv()
      const { run, calls } = fakeWallet({ closesAfterFreshAuthorize: closes })
      const r = await signInWithWallet(run, ctx, async (addr) => (await createChallenge(kv, addr, Date.now())).message)
      expect(calls.freshAuthorize).toBe(1) // exactly one fresh authorization, so no second account can appear
      expect(calls.reauthorize).toBe(1)
      const res = await completeSignIn(kv, { wallet: r.address, message: r.message, signature: r.payload })
      expect(res.ok).toBe(true)
    })
  }

  it('reproduces the old bug: connect, then sign with a second fresh authorization, fails the server check', async () => {
    const kv = createMemoryKv()
    const { run } = fakeWallet({ closesAfterFreshAuthorize: false })
    const first = await run((w) => w.authorize({ chain: ctx.chain, identity: ctx.identity }))
    const addr = addressOf(first.accounts[0]!.address)
    const challenge = await createChallenge(kv, addr, Date.now())
    const sig = await run(async (w) => {
      const second = await w.authorize({ chain: ctx.chain, identity: ctx.identity }) // stale empty token => new account
      const [s] = await w.signMessages({ addresses: [second.accounts[0]!.address], payloads: [new TextEncoder().encode(challenge.message)] })
      return s!
    })
    expect(await completeSignIn(kv, { wallet: addr, message: challenge.message, signature: sig })).toEqual({
      ok: false,
      error: 'Signature did not verify.',
    })
  })

  it('also shows the one-session design cannot work on Phantom', async () => {
    const { run } = fakeWallet({ closesAfterFreshAuthorize: true })
    await expect(
      run(async (w) => {
        const a = await w.authorize({ chain: ctx.chain, identity: ctx.identity })
        await Promise.resolve()
        return w.signMessages({ addresses: [a.accounts[0]!.address], payloads: [new Uint8Array([1])] })
      }),
    ).rejects.toThrow('Cannot send in CLOSED')
  })

  it('signs a refund on a wallet that closes after authorizing, when it is the shop owner', async () => {
    const { run, byToken } = fakeWallet({ closesAfterFreshAuthorize: true })
    // First session mints the account; learn its address the way the app would.
    const probe = await run((w) => w.authorize({ chain: ctx.chain, identity: ctx.identity }))
    const owner = addressOf(probe.accounts[0]!.address)
    byToken.clear() // a new app launch has no token; the flow must authorize itself
    // The fake mints a new account each fresh authorize, so use a wallet that always returns the owner instead.
    const ownerRun: RunSession = (fn) =>
      run(async (w) => fn({ ...w, authorize: async (a) => (a.auth_token ? w.authorize(a) : { accounts: probe.accounts, auth_token: 'owner' }) }))
    byToken.set('owner', { signer: await generateKeyPairSigner(), addressBase64: probe.accounts[0]!.address })
    const out = await signTransactionsWithWallet(ownerRun, ctx, owner, [{ tx: 1 }])
    expect(out).toEqual([{ tx: 1 }])
  })

  it('refuses to sign a refund with an account other than the shop owner', async () => {
    const { run } = fakeWallet({ closesAfterFreshAuthorize: false })
    await expect(signTransactionsWithWallet(run, ctx, 'SomeoneElse1111111111111111111111111111111', [{}])).rejects.toThrow(
      'Connect the shop owner wallet to refund.',
    )
  })

  it('refuses when the account changes between the two sessions', async () => {
    const { run, byToken } = fakeWallet({ closesAfterFreshAuthorize: false })
    const switching: RunSession = (fn) =>
      run(async (w) =>
        fn({
          ...w,
          authorize: async (a) => {
            const r = await w.authorize(a)
            if (!a.auth_token) return r
            const other = await generateKeyPairSigner()
            const addressBase64 = b64(new Uint8Array(getAddressCodec().encode(other.address)))
            byToken.set('other', { signer: other, addressBase64 })
            return { accounts: [{ address: addressBase64 }], auth_token: 'other' }
          },
        }),
      )
    await expect(signInWithWallet(switching, ctx, async () => 'm')).rejects.toThrow('switched accounts')
  })

  it('refuses when the wallet returns no account', async () => {
    const { run } = fakeWallet({ closesAfterFreshAuthorize: false })
    const empty: RunSession = (fn) => run((w) => fn({ ...w, authorize: async () => ({ accounts: [], auth_token: 'x' }) }))
    await expect(signInWithWallet(empty, ctx, async () => 'm')).rejects.toThrow('did not return an account')
  })
})
