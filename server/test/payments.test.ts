import { beforeEach, describe, expect, it, vi } from 'vitest'
import { generateKeyPairSigner, getTransactionDecoder, getTransactionEncoder, partiallySignTransaction, type Transaction } from '@solana/kit'

// Test mints: real-format addresses that exist only in this test run.
vi.mock('../src/devnet-setup.js', async () => {
  const { generateKeyPairSigner } = await import('@solana/kit')
  const a = async () => (await generateKeyPairSigner()).address as string
  return {
    DEVNET_SETUP: {
      treasury: null,
      mints: { tUSDC: await a(), tSKR: await a(), tBONK: await a(), tJUP: await a(), tJUNK: await a() },
      faucetAmounts: { tSKR: 3000, tBONK: 10_000_000, tJUP: 40, tJUNK: 1000 },
      junk: {
        symbol: 'THIN',
        name: 'Thin',
        mainnetMint: 'ThinMint1111111111111111111111111111111111',
        decimals: 6,
        chosenBecause: 'test',
      },
    },
  }
})

import { b64dec, b64enc, createFakePrices, setup } from './helpers.js'

type S = Awaited<ReturnType<typeof setup>>

async function chargeFor(s: S, token: string, amount = '5.00') {
  const res = await s.call('POST', '/charges', { token, body: { amount } })
  expect(res.status).toBe(200)
  return res.json.charge.id as string
}

async function quote(s: S, chargeId: string, buyer: { address: string }, token = 'tUSDC') {
  return s.call('POST', '/quotes', { body: { chargeId, buyer: buyer.address, token } })
}

describe('payment', () => {
  let s: S
  beforeEach(async () => {
    s = await setup()
  })

  it('pays a charge once, verified on chain, and records a receipt', async () => {
    const { token, owner } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    const buyer = await generateKeyPairSigner()
    const q = await quote(s, chargeId, buyer, 'tBONK')
    expect(q.status).toBe(200)
    expect(q.json.sellerGets).toEqual({ symbol: 'tUSDC', amount: '5' })
    const signed = await s.signQuote(buyer, q.json.transaction)
    const sub = await s.call('POST', `/quotes/${q.json.quoteId}/submit`, { body: { transaction: signed } })
    expect(sub.status).toBe(200)
    expect(sub.json.receipt.seller).toBe(owner.address)
    expect(sub.json.receipt.priceSource).toBe('CoinGecko')
    const status = await s.call('GET', `/charges/${chargeId}`)
    expect(status.json.status).toBe('paid')
  })

  it('rejects a tampered transaction even when the buyer signed the tampered bytes', async () => {
    const { token } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    const buyer = await generateKeyPairSigner()
    const q = await quote(s, chargeId, buyer)
    const tx = getTransactionDecoder().decode(b64dec(q.json.transaction)) as Transaction
    const bytes = new Uint8Array(tx.messageBytes)
    bytes[bytes.length - 20] ^= 0xff // change something inside the instructions
    const tampered = { ...tx, messageBytes: bytes } as unknown as Transaction
    const signed = await partiallySignTransaction([buyer.keyPair], tampered)
    const sub = await s.call('POST', `/quotes/${q.json.quoteId}/submit`, {
      body: { transaction: b64enc(new Uint8Array(getTransactionEncoder().encode(signed))) },
    })
    expect(sub.status).toBe(400)
    expect(sub.json.error).toBe('tampered')
    expect(s.chain.sent).toHaveLength(0)
  })

  it('rejects a transaction without a valid buyer signature', async () => {
    const { token } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    const buyer = await generateKeyPairSigner()
    const q = await quote(s, chargeId, buyer)
    const sub = await s.call('POST', `/quotes/${q.json.quoteId}/submit`, { body: { transaction: q.json.transaction } })
    expect(sub.status).toBe(400)
    expect(sub.json.error).toBe('bad_signature')
    expect(s.chain.sent).toHaveLength(0)
  })

  it('accepts a signature that arrives within the wallet grace after the 30 s lock (Phantom needs time to open)', async () => {
    const { token } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    const buyer = await generateKeyPairSigner()
    const q = await quote(s, chargeId, buyer)
    const signed = await s.signQuote(buyer, q.json.transaction)
    s.advance(45_000)
    const sub = await s.call('POST', `/quotes/${q.json.quoteId}/submit`, { body: { transaction: signed } })
    expect(sub.status).toBe(200)
  })

  it('rejects a quote signed after the lock plus the wallet grace', async () => {
    const { token } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    const buyer = await generateKeyPairSigner()
    const q = await quote(s, chargeId, buyer)
    const signed = await s.signQuote(buyer, q.json.transaction)
    s.advance(91_000)
    const sub = await s.call('POST', `/quotes/${q.json.quoteId}/submit`, { body: { transaction: signed } })
    expect(sub.status).toBe(410)
    expect(sub.json.error).toBe('quote_expired')
    expect(s.chain.sent).toHaveLength(0)
  })

  it('rejects reusing a quote', async () => {
    const { token } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    const buyer = await generateKeyPairSigner()
    const q = await quote(s, chargeId, buyer)
    const signed = await s.signQuote(buyer, q.json.transaction)
    expect((await s.call('POST', `/quotes/${q.json.quoteId}/submit`, { body: { transaction: signed } })).status).toBe(200)
    const again = await s.call('POST', `/quotes/${q.json.quoteId}/submit`, { body: { transaction: signed } })
    expect(again.status).toBe(409)
    expect(s.chain.sent).toHaveLength(1)
  })

  it('lets only one of two buyers pay the same charge, even at the same moment', async () => {
    const { token } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    const [a, b] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner()])
    const [qa, qb] = await Promise.all([quote(s, chargeId, a), quote(s, chargeId, b)])
    const [sa, sb] = await Promise.all([s.signQuote(a, qa.json.transaction), s.signQuote(b, qb.json.transaction)])
    const results = await Promise.all([
      s.call('POST', `/quotes/${qa.json.quoteId}/submit`, { body: { transaction: sa } }),
      s.call('POST', `/quotes/${qb.json.quoteId}/submit`, { body: { transaction: sb } }),
    ])
    expect(results.map((r) => r.status).sort()).toEqual([200, 409])
    expect(s.chain.sent).toHaveLength(1)
  })

  it('releases the charge if the transaction fails, so the buyer can retry', async () => {
    const { token } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    const buyer = await generateKeyPairSigner()
    const q1 = await quote(s, chargeId, buyer)
    s.chain.failNext('insufficient funds')
    const r1 = await s.call('POST', `/quotes/${q1.json.quoteId}/submit`, { body: { transaction: await s.signQuote(buyer, q1.json.transaction) } })
    expect(r1.status).toBe(502)
    const q2 = await quote(s, chargeId, buyer)
    const r2 = await s.call('POST', `/quotes/${q2.json.quoteId}/submit`, { body: { transaction: await s.signQuote(buyer, q2.json.transaction) } })
    expect(r2.status).toBe(200)
  })

  it('"keep what the buyer sends" is a direct buyer-to-seller transfer', async () => {
    const { token, owner } = await s.ownerWithShop('keep')
    const chargeId = await chargeFor(s, token)
    const buyer = await generateKeyPairSigner()
    const q = await quote(s, chargeId, buyer, 'tJUP')
    expect(q.json.sellerGets.symbol).toBe('tJUP')
    const sub = await s.call('POST', `/quotes/${q.json.quoteId}/submit`, { body: { transaction: await s.signQuote(buyer, q.json.transaction) } })
    expect(sub.status).toBe(200)
    expect(sub.json.receipt.received.symbol).toBe('tJUP')
    const confirmed = await s.chain.getConfirmedTx(sub.json.receipt.signature)
    // Treasury never touches the tokens in a direct payment.
    expect(confirmed!.deltas.some((d) => d.owner === s.treasury.address && d.mint)).toBe(false)
    expect(confirmed!.deltas.find((d) => d.owner === owner.address)!.delta > 0n).toBe(true)
  })

  it('lets the shop owner pay their own charge through the exchange (one-device testing)', async () => {
    const { token, owner } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    const q = await quote(s, chargeId, owner, 'tBONK')
    expect(q.status).toBe(200)
    const sub = await s.call('POST', `/quotes/${q.json.quoteId}/submit`, { body: { transaction: await s.signQuote(owner, q.json.transaction) } })
    expect(sub.status).toBe(200)
    expect(sub.json.receipt.received.symbol).toBe('tUSDC')
    // Nothing to send back to yourself: refused before any transaction is built.
    const ref = await s.call('POST', `/receipts/${sub.json.receipt.id}/refund`, { token, body: {} })
    expect(ref.status).toBe(400)
    expect(ref.json.error).toBe('self_refund')
  })

  it('refuses a self-payment that would be a direct transfer to the same wallet', async () => {
    const { token, owner } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    const same = await quote(s, chargeId, owner, 'tUSDC')
    expect(same.status).toBe(400)
    expect(same.json.error).toBe('self_pay')
    const keepShop = await s.ownerWithShop('keep')
    const keepCharge = await chargeFor(s, keepShop.token)
    const keep = await quote(s, keepCharge, keepShop.owner, 'tJUP')
    expect(keep.json.error).toBe('self_pay')
  })

  it('converts the fiat amount using the CoinGecko rate', async () => {
    const { token } = await s.ownerWithShop('tUSDC', 'INR')
    const chargeId = await chargeFor(s, token, '920')
    const q = await quote(s, chargeId, await generateKeyPairSigner(), 'tUSDC')
    expect(q.json.usdAmount).toBeCloseTo(10, 6)
  })
})

describe('junk-token shield', () => {
  it('refuses a token with weak liquidity, with the real reason and figure', async () => {
    const s = await setup()
    Object.assign(
      s.prices,
      createFakePrices({
        ThinMint1111111111111111111111111111111111: {
          price: 0.02,
          pools: { totalLiquidityUsd: 3120.55, oldestPoolCreatedAt: '2025-03-01T00:00:00Z', poolCount: 1, buys24h: 2, sells24h: 1 },
        },
      }),
    )
    const { token } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    const buyer = await generateKeyPairSigner()
    const q = await quote(s, chargeId, buyer, 'tJUNK')
    expect(q.status).toBe(422)
    expect(q.json.error).toBe('token_refused')
    expect(q.json.message).toContain('$3,121')
    expect(q.json.shield.code).toBe('low_liquidity')
    const opts = await s.call('GET', `/charges/${chargeId}/options?buyer=${buyer.address}`)
    const junk = opts.json.options.find((o: { symbol: string }) => o.symbol === 'tJUNK')
    expect(junk.accepted).toBe(false)
    expect(junk.liquidityUsd).toBeCloseTo(3120.55)
    expect(opts.json.options.find((o: { symbol: string }) => o.symbol === 'tUSDC').accepted).toBe(true)
  })

  it('refuses rather than guessing when CoinGecko is unreachable', async () => {
    const s = await setup()
    const { token } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    s.prices.setDown(true)
    const q = await quote(s, chargeId, await generateKeyPairSigner(), 'tUSDC')
    expect(q.status).toBe(503)
    expect(q.json.error).toBe('price_unavailable')
  })
})

describe('attendants', () => {
  async function pairAttendant(s: S, ownerToken: string) {
    const p = await s.call('POST', '/shops/pairing', { token: ownerToken })
    const res = await s.call('POST', '/devices/pair', { body: { code: p.json.code, name: 'Till 2' } })
    expect(res.status).toBe(200)
    return { token: res.json.token as string, deviceId: res.json.device.id as string, code: p.json.code as string }
  }

  it('pairing codes are single use', async () => {
    const s = await setup()
    const { token } = await s.ownerWithShop()
    const { code } = await pairAttendant(s, token)
    const again = await s.call('POST', '/devices/pair', { body: { code, name: 'x' } })
    expect(again.status).toBe(410)
  })

  it('an attendant cannot change where the money goes', async () => {
    const s = await setup()
    const { token, owner } = await s.ownerWithShop('tUSDC')
    const att = await pairAttendant(s, token)
    const thief = await generateKeyPairSigner()
    const put = await s.call('PUT', '/shops/me', { token: att.token, body: { name: 'Mine', currency: 'USD', payout: 'SOL' } })
    expect(put.status).toBe(403)
    const res = await s.call('POST', '/charges', {
      token: att.token,
      body: { amount: '3', seller: thief.address, payout: 'keep', sellerWallet: thief.address },
    })
    expect(res.status).toBe(200)
    expect(res.json.charge.seller).toBe(owner.address)
    expect(res.json.charge.payout).toBe('tUSDC')
    // And the transaction it produces pays the owner.
    const buyer = await generateKeyPairSigner()
    const q = await quote(s, res.json.charge.id, buyer)
    const sub = await s.call('POST', `/quotes/${q.json.quoteId}/submit`, { body: { transaction: await s.signQuote(buyer, q.json.transaction) } })
    expect(sub.json.receipt.seller).toBe(owner.address)
    expect(sub.json.receipt.takenBy).toMatchObject({ role: 'attendant', deviceName: 'Till 2' })
    expect(s.pushed).toHaveLength(0) // no push token registered in this test
  })

  it('an attendant cannot refund', async () => {
    const s = await setup()
    const { token } = await s.ownerWithShop('tUSDC')
    const att = await pairAttendant(s, token)
    const chargeId = (await s.call('POST', '/charges', { token: att.token, body: { amount: '2' } })).json.charge.id
    const buyer = await generateKeyPairSigner()
    const q = await quote(s, chargeId, buyer)
    const sub = await s.call('POST', `/quotes/${q.json.quoteId}/submit`, { body: { transaction: await s.signQuote(buyer, q.json.transaction) } })
    const refund = await s.call('POST', `/receipts/${sub.json.receipt.id}/refund`, { token: att.token })
    expect(refund.status).toBe(403)
  })

  it('a removed attendant loses access at once', async () => {
    const s = await setup()
    const { token } = await s.ownerWithShop()
    const att = await pairAttendant(s, token)
    expect((await s.call('DELETE', `/devices/${att.deviceId}`, { token })).status).toBe(200)
    const res = await s.call('POST', '/charges', { token: att.token, body: { amount: '1' } })
    expect(res.status).toBe(401)
  })

  it('notifies the owner for each sale when a push token is registered', async () => {
    const s = await setup()
    const { token } = await s.ownerWithShop()
    await s.call('POST', '/push/register', { token, body: { token: 'ExponentPushToken[abc]' } })
    const att = await pairAttendant(s, token)
    const chargeId = (await s.call('POST', '/charges', { token: att.token, body: { amount: '4.50' } })).json.charge.id
    const buyer = await generateKeyPairSigner()
    const q = await quote(s, chargeId, buyer)
    await s.call('POST', `/quotes/${q.json.quoteId}/submit`, { body: { transaction: await s.signQuote(buyer, q.json.transaction) } })
    expect(s.pushed).toEqual([
      expect.objectContaining({ to: 'ExponentPushToken[abc]', title: 'Received $4.50 USD', body: 'Taken by Till 2 · paid in tUSDC' }),
    ])
  })
})

describe('refunds', () => {
  it('refunds once; a second refund is rejected', async () => {
    const s = await setup()
    const { token, owner } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    const buyer = await generateKeyPairSigner()
    const q = await quote(s, chargeId, buyer, 'tBONK')
    const sub = await s.call('POST', `/quotes/${q.json.quoteId}/submit`, { body: { transaction: await s.signQuote(buyer, q.json.transaction) } })
    const receiptId = sub.json.receipt.id

    const r1 = await s.call('POST', `/receipts/${receiptId}/refund`, { token })
    const r2 = await s.call('POST', `/receipts/${receiptId}/refund`, { token }) // built twice before either is sent
    expect(r1.status).toBe(200)
    expect(r1.json.to).toBe(buyer.address)
    const s1 = await s.call('POST', `/refunds/${r1.json.refundId}/submit`, { token, body: { transaction: await s.signQuote(owner, r1.json.transaction) } })
    expect(s1.status).toBe(200)
    expect(s1.json.receipt.refund.signature).toBeTruthy()
    const s2 = await s.call('POST', `/refunds/${r2.json.refundId}/submit`, { token, body: { transaction: await s.signQuote(owner, r2.json.transaction) } })
    expect(s2.status).toBe(409)
    const r3 = await s.call('POST', `/receipts/${receiptId}/refund`, { token })
    expect(r3.status).toBe(409)
    // Refund pays the buyer back what the seller received.
    const confirmed = await s.chain.getConfirmedTx(s1.json.receipt.refund.signature)
    expect(confirmed!.deltas.find((d) => d.owner === buyer.address)!.delta).toBe(BigInt(sub.json.receipt.received.baseUnits))
  })

  it('rejects a refund transaction the owner altered', async () => {
    const s = await setup()
    const { token, owner } = await s.ownerWithShop('tUSDC')
    const chargeId = await chargeFor(s, token)
    const buyer = await generateKeyPairSigner()
    const q = await quote(s, chargeId, buyer)
    const sub = await s.call('POST', `/quotes/${q.json.quoteId}/submit`, { body: { transaction: await s.signQuote(buyer, q.json.transaction) } })
    const r = await s.call('POST', `/receipts/${sub.json.receipt.id}/refund`, { token })
    const tx = getTransactionDecoder().decode(b64dec(r.json.transaction)) as Transaction
    const bytes = new Uint8Array(tx.messageBytes)
    bytes[bytes.length - 3] ^= 1
    const signed = await partiallySignTransaction([owner.keyPair], { ...tx, messageBytes: bytes } as never)
    const res = await s.call('POST', `/refunds/${r.json.refundId}/submit`, {
      token,
      body: { transaction: b64enc(new Uint8Array(getTransactionEncoder().encode(signed))) },
    })
    expect(res.json.error).toBe('tampered')
  })
})

describe('owner sign-in', () => {
  it('rejects a signature from a different wallet and burns the nonce', async () => {
    const s = await setup()
    const owner = await generateKeyPairSigner()
    const other = await generateKeyPairSigner()
    const ch = await s.call('POST', '/auth/challenge', { body: { wallet: owner.address } })
    const [sig] = await other.signMessages([{ content: new TextEncoder().encode(ch.json.message), signatures: {} }])
    const bad = await s.call('POST', '/auth/verify', {
      body: { wallet: owner.address, message: ch.json.message, signature: b64enc(new Uint8Array(sig[other.address])) },
    })
    expect(bad.status).toBe(401)
    const [good] = await owner.signMessages([{ content: new TextEncoder().encode(ch.json.message), signatures: {} }])
    const retry = await s.call('POST', '/auth/verify', {
      body: { wallet: owner.address, message: ch.json.message, signature: b64enc(new Uint8Array(good[owner.address])) },
    })
    expect(retry.status).toBe(401) // nonce already consumed
  })

  it('accepts a wallet that returns message+signature', async () => {
    const s = await setup()
    const owner = await generateKeyPairSigner()
    const ch = await s.call('POST', '/auth/challenge', { body: { wallet: owner.address } })
    const msg = new TextEncoder().encode(ch.json.message)
    const [sig] = await owner.signMessages([{ content: msg, signatures: {} }])
    const payload = new Uint8Array([...msg, ...new Uint8Array(sig[owner.address])])
    const res = await s.call('POST', '/auth/verify', { body: { wallet: owner.address, message: ch.json.message, signature: b64enc(payload) } })
    expect(res.status).toBe(200)
  })
})

describe('faucet', () => {
  it('rate-limits per wallet and per IP', async () => {
    const s = await setup()
    const w = await generateKeyPairSigner()
    expect((await s.call('POST', '/faucet', { body: { wallet: w.address }, ip: '1.1.1.1' })).status).toBe(200)
    expect((await s.call('POST', '/faucet', { body: { wallet: w.address }, ip: '1.1.1.1' })).status).toBe(429)
    for (let i = 0; i < 4; i++) {
      const x = await generateKeyPairSigner()
      expect((await s.call('POST', '/faucet', { body: { wallet: x.address }, ip: '1.1.1.1' })).status).toBe(200)
    }
    const y = await generateKeyPairSigner()
    const over = await s.call('POST', '/faucet', { body: { wallet: y.address }, ip: '1.1.1.1' })
    expect(over.status).toBe(429)
    expect(over.json.error).toBe('faucet_ip')
  })
})

describe('SKR market data and Seeker badge (read-only, mainnet)', () => {
  it('returns the real mainnet SKR price and liquidity, labelled as such', async () => {
    const s = await setup()
    const r = await s.call('GET', '/skr/market')
    expect(r.status).toBe(200)
    expect(r.json.network).toBe('mainnet')
    expect(r.json.mint).toBe('SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3')
    expect(r.json.priceUsd).toBe(0.0084)
    expect(r.json.liquidityUsd).toBe(900_000)
    expect(r.json.note).toContain('devnet')
  })

  it('says so when CoinGecko is down instead of guessing', async () => {
    const s = await setup()
    s.prices.setDown(true)
    const r = await s.call('GET', '/skr/market')
    expect(r.status).toBe(503)
    expect(r.json.error).toBe('price_unavailable')
  })

  it('reports whether a wallet holds a Seeker Genesis Token', async () => {
    const s = await setup()
    const holder = (await generateKeyPairSigner()).address
    const other = (await generateKeyPairSigner()).address
    s.seekerHolders.add(holder)
    expect((await s.call('GET', `/seeker/status?wallet=${holder}`)).json).toMatchObject({ holdsSgt: true, count: 1, network: 'mainnet' })
    expect((await s.call('GET', `/seeker/status?wallet=${other}`)).json.holdsSgt).toBe(false)
  })

  it('refuses a malformed wallet and reports a mainnet outage plainly', async () => {
    const s = await setup()
    expect((await s.call('GET', '/seeker/status?wallet=nope')).status).toBe(400)
    s.setSeekerDown(true)
    const w = (await generateKeyPairSigner()).address
    const r = await s.call('GET', `/seeker/status?wallet=${w}`)
    expect(r.status).toBe(503)
    expect(r.json.error).toBe('seeker_check_unavailable')
  })
})
