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
 * A wallet like the two we have run the release build against:
 *  - Fake Wallet: every authorization WITHOUT a token mints a brand new account.
 *  - Phantom: rejects `reauthorize` ("-1/authorization request failed").
 * Re-authorizing is therefore never an option; this fake refuses it.
 */
function fakeWallet(fixedOwner?: Signer) {
  const signers = new Map<string, Signer>()
  const calls = { sessions: 0, authorize: 0 }
  const run: RunSession = async (fn) => {
    calls.sessions++
    const wallet: WalletSession = {
      async authorize(a) {
        if (a.auth_token) throw new Error('-1/authorization request failed')
        calls.authorize++
        const signer = fixedOwner ?? (await generateKeyPairSigner())
        const addressBase64 = b64(new Uint8Array(getAddressCodec().encode(signer.address)))
        signers.set(addressBase64, signer)
        return { accounts: [{ address: addressBase64 }], auth_token: `token-${calls.authorize}` }
      },
      async signMessages({ addresses, payloads }) {
        const signer = signers.get(addresses[0]!)
        if (!signer) throw new Error('-1/auth_token not valid for signing')
        return Promise.all(payloads.map(async (p) => new Uint8Array(await signBytes(signer.keyPair.privateKey, p))))
      },
      async signTransactions({ transactions }) {
        return transactions
      },
    }
    return fn(wallet)
  }
  return { run, calls }
}

describe('wallet session', () => {
  it('signs in with a walletless challenge using exactly one authorization and no reauthorize', async () => {
    const kv = createMemoryKv()
    const { run, calls } = fakeWallet()
    const challenge = await createChallenge(kv, null, Date.now()) // fetched BEFORE the wallet opens
    expect(challenge.message).not.toContain('Wallet:')
    const r = await signInWithWallet(run, ctx, challenge.message)
    expect(calls).toEqual({ sessions: 1, authorize: 1 })
    const res = await completeSignIn(kv, { wallet: r.address, message: challenge.message, signature: r.payload })
    expect(res.ok).toBe(true)
  })

  it('a walletless challenge is single use', async () => {
    const kv = createMemoryKv()
    const { run } = fakeWallet()
    const challenge = await createChallenge(kv, null, Date.now())
    const r = await signInWithWallet(run, ctx, challenge.message)
    const input = { wallet: r.address, message: challenge.message, signature: r.payload }
    expect((await completeSignIn(kv, input)).ok).toBe(true)
    expect(await completeSignIn(kv, input)).toEqual({ ok: false, error: 'Sign-in expired. Try again.' })
  })

  it('a walletless challenge cannot be completed with a signature from a different key over a different message', async () => {
    const kv = createMemoryKv()
    const { run } = fakeWallet()
    const challenge = await createChallenge(kv, null, Date.now())
    const r = await signInWithWallet(run, ctx, challenge.message)
    const other = await generateKeyPairSigner()
    // Signature belongs to r.address, claim it is `other`: must not verify.
    expect(await completeSignIn(kv, { wallet: other.address, message: challenge.message, signature: r.payload })).toEqual({
      ok: false,
      error: 'Signature did not verify.',
    })
  })

  it('a challenge issued for one wallet is refused for another', async () => {
    const kv = createMemoryKv()
    const a = await generateKeyPairSigner()
    const b = await generateKeyPairSigner()
    const ch = await createChallenge(kv, a.address, Date.now())
    const sig = new Uint8Array(await signBytes(b.keyPair.privateKey, new TextEncoder().encode(ch.message)))
    expect((await completeSignIn(kv, { wallet: b.address, message: ch.message, signature: sig })).ok).toBe(false)
  })

  it('reproduces the old bug: challenge for the first account, signature from a second fresh authorization', async () => {
    const kv = createMemoryKv()
    const { run } = fakeWallet()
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

  it('signs a refund when the wallet is the shop owner', async () => {
    const owner = await generateKeyPairSigner()
    const { run, calls } = fakeWallet(owner)
    const out = await signTransactionsWithWallet(run, ctx, owner.address, [{ tx: 1 }])
    expect(out).toEqual([{ tx: 1 }])
    expect(calls).toEqual({ sessions: 1, authorize: 1 })
  })

  it('refuses to sign a refund with an account other than the shop owner', async () => {
    const { run } = fakeWallet()
    await expect(signTransactionsWithWallet(run, ctx, 'SomeoneElse1111111111111111111111111111111', [{}])).rejects.toThrow(
      'Connect the shop owner wallet to refund.',
    )
  })

  it('refuses when the wallet returns no account', async () => {
    const { run } = fakeWallet()
    const empty: RunSession = (fn) => run((w) => fn({ ...w, authorize: async () => ({ accounts: [], auth_token: 'x' }) }))
    await expect(signInWithWallet(empty, ctx, 'm')).rejects.toThrow('did not return an account')
  })
})
