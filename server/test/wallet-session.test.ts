import { generateKeyPairSigner, getAddressCodec, getBase64Decoder, signBytes } from '@solana/kit'
import { describe, expect, it } from 'vitest'

import { completeSignIn, createChallenge } from '../src/auth.js'
import { createMemoryKv } from '../src/store.js'
import { signInInSession, signTransactionsInSession, type WalletSession } from '../../app/src/features/tillpay/wallet-session.js'

const ctx = { chain: 'solana:devnet', identity: { name: 'Till Pay', uri: 'tillpay://app' } }
const b64 = (bytes: Uint8Array) => getBase64Decoder().decode(bytes)

/**
 * A wallet like Fake Wallet: every authorization WITHOUT a token mints a brand new
 * account, and signing only works for accounts it has authorized.
 */
function rotatingWallet() {
  const accounts = new Map<string, Awaited<ReturnType<typeof generateKeyPairSigner>>>()
  const calls = { authorize: 0 }
  const wallet: WalletSession = {
    async authorize() {
      calls.authorize++
      const signer = await generateKeyPairSigner()
      const addressBase64 = b64(new Uint8Array(getAddressCodec().encode(signer.address)))
      accounts.set(addressBase64, signer)
      return { accounts: [{ address: addressBase64 }], auth_token: `token-${calls.authorize}` }
    },
    async signMessages({ addresses, payloads }) {
      const signer = accounts.get(addresses[0]!)
      if (!signer) throw new Error('-1/auth_token not valid for signing')
      return Promise.all(payloads.map(async (p) => new Uint8Array(await signBytes(signer.keyPair.privateKey, p))))
    },
    async signTransactions({ transactions }) {
      return transactions
    },
  }
  return { wallet, calls }
}

describe('wallet session', () => {
  it('signs in with the same account it was challenged for, using one authorization', async () => {
    const kv = createMemoryKv()
    const { wallet, calls } = rotatingWallet()
    const r = await signInInSession(wallet, ctx, async (addr) => (await createChallenge(kv, addr, Date.now())).message)
    expect(calls.authorize).toBe(1)
    const res = await completeSignIn(kv, { wallet: r.address, message: r.message, signature: r.payload })
    expect(res.ok).toBe(true)
  })

  it('reproduces the release bug: connect then sign in separate sessions fails the server check', async () => {
    const kv = createMemoryKv()
    const { wallet } = rotatingWallet()
    // The old flow: connect() authorizes once to learn the address...
    const first = await wallet.authorize({ chain: ctx.chain, identity: ctx.identity })
    const addr = getAddressCodec().decode(new Uint8Array(Buffer.from(first.accounts[0]!.address, 'base64')))
    const challenge = await createChallenge(kv, addr, Date.now())
    // ...then signMessages() ran a SECOND authorize (stale empty token) and got another account.
    const second = await wallet.authorize({ chain: ctx.chain, identity: ctx.identity })
    const [sig] = await wallet.signMessages({ addresses: [second.accounts[0]!.address], payloads: [new TextEncoder().encode(challenge.message)] })
    const res = await completeSignIn(kv, { wallet: addr, message: challenge.message, signature: sig! })
    expect(res).toEqual({ ok: false, error: 'Signature did not verify.' })
  })

  it('refuses to sign a refund with an account other than the shop owner', async () => {
    const { wallet } = rotatingWallet()
    await expect(signTransactionsInSession(wallet, ctx, 'SomeoneElse1111111111111111111111111111111', [{}])).rejects.toThrow(
      'Connect the shop owner wallet to refund.',
    )
  })

  it('refuses when the wallet returns no account', async () => {
    const { wallet } = rotatingWallet()
    wallet.authorize = async () => ({ accounts: [], auth_token: 'x' })
    await expect(signInInSession(wallet, ctx, async () => 'm')).rejects.toThrow('did not return an account')
  })
})
