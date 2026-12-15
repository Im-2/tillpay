import { isBuiltMessageWithComputeBudget, sendFailureCode, sendFailureMessage } from './tx-guard.js'
import { aboutPage, privacyPage, termsPage } from './legal.js'
import { Hono, type Context } from 'hono'
import {
  address,
  getBase64Decoder,
  getBase64Encoder,
  getBase64EncodedWireTransaction,
  getTransactionDecoder,
  isAddress,
  partiallySignTransaction,
  type KeyPairSigner,
  type Transaction,
} from '@solana/kit'

import {
  PAIRING_TTL_SECONDS,
  completeSignIn,
  createChallenge,
  issueAttendantSession,
  randomId,
  readSession,
  type Session,
} from './auth.js'
import { PriceUnavailableError, type PriceSource } from './coingecko.js'
import { SGT_GROUP, type SeekerChecker } from './seeker.js'
import { formatUnits, parseFiat, usdToBaseUnitsCeil, usdToBaseUnitsFloor } from './money.js'
import { evaluateShield, type ShieldResult } from './shield.js'
import {
  buildFaucetTransaction,
  buildPaymentTransaction,
  buildRefundTransaction,
  bytesEqual,
  hasValidSignature,
  type Chain,
  type ConfirmedTx,
} from './solana.js'
import type { Kv } from './store.js'
import {
  getToken,
  getTokens,
  isFiat,
  isPayoutChoice,
  type FiatCurrency,
  type PayoutChoice,
  type TokenInfo,
} from './tokens.js'
import { pushToShopOwner, type PushSender } from './push.js'
import { payPageHtml } from './pay-page.js'

export const LIMITS = {
  /** How long a buyer has to sign once they see the price. */
  QUOTE_TTL_SECONDS: 30,
  /** After Approve, the wallet needs time to open and be approved. The 30 s lock guards the Approve press; the signature may arrive this long after. */
  SIGN_GRACE_SECONDS: 60,
  /** How long an unpaid charge stays open. */
  CHARGE_TTL_SECONDS: 15 * 60,
  /** Devnet treasury protection: the largest sale we will settle. */
  MAX_CHARGE_USD: 200,
  FAUCET_PER_IP_PER_DAY: 5,
  REFUND_TTL_SECONDS: 60,
} as const

export interface Deps {
  kv: Kv
  chain: Chain
  prices: PriceSource
  treasury: () => Promise<KeyPairSigner>
  push: PushSender
  /** Read-only mainnet check for the Seeker Genesis Token. */
  seeker: SeekerChecker
  baseUrl: string
  now: () => number
}

export interface Shop {
  id: string
  ownerWallet: string
  name: string
  currency: FiatCurrency
  payout: PayoutChoice
  createdAt: string
}

export interface Charge {
  id: string
  shopId: string
  seller: string
  payout: PayoutChoice
  fiatAmount: string
  currency: FiatCurrency
  status: 'open' | 'paid' | 'cancelled'
  createdAt: number
  expiresAt: number
  createdBy: { role: 'owner' } | { role: 'attendant'; deviceId: string; deviceName: string }
  receiptId?: string
}

export interface Quote {
  id: string
  kind: 'payment'
  chargeId: string
  buyer: string
  inSymbol: string
  inAmount: string
  payoutSymbol: string
  payoutAmount: string
  direct: boolean
  usdAmount: number
  fiatPerUsd: number
  inPriceUsd: number
  payoutPriceUsd: number
  reference: string
  messageBytes: string
  lastValidBlockHeight: string
  expiresAt: number
}

export interface Receipt {
  id: string
  chargeId: string
  shopId: string
  seller: string
  buyer: string
  fiatAmount: string
  currency: FiatCurrency
  usdAmount: number
  fiatPerUsd: number
  paid: { symbol: string; amount: string; baseUnits: string; priceUsd: number }
  received: { symbol: string; amount: string; baseUnits: string; priceUsd: number }
  priceSource: 'CoinGecko'
  signature: string
  explorerUrl: string
  paidAt: string
  takenBy: Charge['createdBy']
  refund?: { signature: string; explorerUrl: string; at: string }
}

interface PendingRefund {
  id: string
  receiptId: string
  messageBytes: string
  lastValidBlockHeight: string
  expiresAt: number
}

interface Device {
  id: string
  shopId: string
  name: string
  tokenHash: string
  createdAt: string
  revoked?: boolean
}

type Env = { Variables: { session: Session | null } }

const explorer = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`
const b64 = { enc: getBase64Encoder(), dec: getBase64Decoder() }
const toB64 = (bytes: Uint8Array) => b64.dec.decode(bytes)
const fromB64 = (s: string) => new Uint8Array(b64.enc.encode(s))

class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message)
  }
}

const fail = (status: number, code: string, message: string, extra?: Record<string, unknown>): never => {
  throw new HttpError(status, code, message, extra)
}

async function body<T = Record<string, unknown>>(c: Context): Promise<T> {
  try {
    return (await c.req.json()) as T
  } catch {
    return fail(400, 'bad_json', 'Request body must be JSON.')
  }
}

export function createApp(deps: Deps) {
  const { kv, chain, prices } = deps
  const app = new Hono<Env>()

  app.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json({ error: err.code, message: err.message, ...err.extra }, err.status as 400)
    }
    console.error(err)
    return c.json({ error: 'internal', message: 'Something went wrong on the server.' }, 500)
  })

  app.use('*', async (c, next) => {
    c.set('session', await readSession(kv, c.req.header('authorization')))
    await next()
  })

  // ---------- helpers bound to deps ----------

  async function loadShop(id: string) {
    return (await kv.get<Shop>(`shop:${id}`)) ?? fail(404, 'no_shop', 'Shop not found.')
  }

  async function ownerShop(c: Context<Env>) {
    const s = c.get('session')
    if (!s || s.role !== 'owner') return fail(403, 'owner_only', 'Only the shop owner can do this.')
    const shopId = await kv.get<string>(`shop:byOwner:${s.wallet}`)
    if (!shopId) return fail(404, 'no_shop', 'Set up your shop first.')
    return loadShop(shopId)
  }

  /** Owner or attendant: the shop this session takes payments for. */
  async function sessionShop(c: Context<Env>) {
    const s = c.get('session')
    if (!s) return fail(401, 'unauthenticated', 'Sign in first.')
    if (s.role === 'owner') return { shop: await ownerShop(c), session: s }
    return { shop: await loadShop(s.shopId), session: s }
  }

  async function loadCharge(id: string) {
    const ch = await kv.get<Charge>(`charge:${id}`)
    return ch ?? fail(404, 'no_charge', 'This payment request does not exist.')
  }

  function chargeIsOpen(ch: Charge) {
    return ch.status === 'open' && deps.now() < ch.expiresAt
  }

  async function usdFor(ch: Charge) {
    const fiatPerUsd = await prices.fiatPerUsd(ch.currency)
    return { fiatPerUsd, usd: Number(ch.fiatAmount) / fiatPerUsd }
  }

  async function shieldFor(token: TokenInfo, priceUsd: number | null, usd: number): Promise<ShieldResult> {
    let pools = null
    try {
      pools = await prices.pools(token.mainnetMint)
    } catch (e) {
      if (!(e instanceof PriceUnavailableError)) throw e
    }
    return evaluateShield({ priceUsd, pools, paymentUsd: usd, now: deps.now() })
  }

  async function verifyAndCosign(opts: {
    signedB64: unknown
    messageBytesB64: string
    signer: string
  }): Promise<Transaction> {
    if (typeof opts.signedB64 !== 'string') return fail(400, 'bad_tx', 'Missing signed transaction.')
    let tx: Transaction
    try {
      tx = getTransactionDecoder().decode(fromB64(opts.signedB64)) as Transaction
    } catch {
      return fail(400, 'bad_tx', 'Could not decode the transaction.')
    }
    // Never sign anything other than exactly what we built.
    const builtBytes = fromB64(opts.messageBytesB64)
    if (!bytesEqual(new Uint8Array(tx.messageBytes), builtBytes) && !isBuiltMessageWithComputeBudget(new Uint8Array(tx.messageBytes), builtBytes)) {
      return fail(400, 'tampered', 'The transaction was changed after it was built. Refused.')
    }
    if (!(await hasValidSignature(tx, opts.signer))) {
      return fail(400, 'bad_signature', 'The wallet signature is missing or invalid.')
    }
    const treasury = await deps.treasury()
    return partiallySignTransaction([treasury.keyPair], tx)
  }

  function deltaFor(confirmed: ConfirmedTx, owner: string, token: TokenInfo) {
    const mint = token.devnetMint
    return confirmed.deltas
      .filter((d) => d.owner === owner && d.mint === mint)
      .reduce((a, d) => a + d.delta, 0n)
  }

  // ---------- health ----------

  app.get('/', (c) => c.json({ name: 'Till Pay API', cluster: 'devnet' }))
  app.get('/about', (c) => c.html(aboutPage))
  app.get('/privacy', (c) => c.html(privacyPage))
  app.get('/terms', (c) => c.html(termsPage))
  app.get('/health', (c) => c.json({ ok: true }))

  // ---------- owner auth ----------

  app.post('/auth/challenge', async (c) => {
    const { wallet } = await body<{ wallet?: string }>(c)
    if (wallet !== undefined && !isAddress(wallet)) return fail(400, 'bad_wallet', 'Invalid wallet address.')
    return c.json(await createChallenge(kv, wallet ?? null, deps.now()))
  })

  app.post('/auth/verify', async (c) => {
    const { wallet, message, signature } = await body<{ wallet?: string; message?: string; signature?: string }>(c)
    if (!wallet || !isAddress(wallet) || typeof message !== 'string' || typeof signature !== 'string') {
      return fail(400, 'bad_request', 'wallet, message and signature are required.')
    }
    const res = await completeSignIn(kv, { wallet, message, signature: fromB64(signature) })
    if (!res.ok) return fail(401, 'sign_in_failed', res.error)
    const shopId = await kv.get<string>(`shop:byOwner:${wallet}`)
    return c.json({ token: res.token, role: 'owner', shop: shopId ? await kv.get<Shop>(`shop:${shopId}`) : null })
  })

  // ---------- shop ----------

  app.get('/shops/me', async (c) => {
    const s = c.get('session')
    if (!s) return fail(401, 'unauthenticated', 'Sign in first.')
    if (s.role === 'owner') {
      const shopId = await kv.get<string>(`shop:byOwner:${s.wallet}`)
      return c.json({ role: 'owner', wallet: s.wallet, shop: shopId ? await kv.get<Shop>(`shop:${shopId}`) : null })
    }
    const device = await kv.get<Device>(`device:${s.deviceId}`)
    return c.json({ role: 'attendant', deviceName: device?.name, shop: await loadShop(s.shopId) })
  })

  app.put('/shops/me', async (c) => {
    const s = c.get('session')
    if (!s || s.role !== 'owner') return fail(403, 'owner_only', 'Only the shop owner can change the shop.')
    const b = await body<{ name?: string; currency?: string; payout?: string }>(c)
    const name = (b.name ?? '').toString().trim().slice(0, 40)
    if (!name) return fail(400, 'bad_name', 'Give the shop a name.')
    if (!isFiat(b.currency)) return fail(400, 'bad_currency', 'Unsupported currency.')
    if (!isPayoutChoice(b.payout)) return fail(400, 'bad_payout', 'Unsupported payout choice.')
    let shopId = await kv.get<string>(`shop:byOwner:${s.wallet}`)
    const existing = shopId ? await kv.get<Shop>(`shop:${shopId}`) : null
    if (!shopId) {
      shopId = randomId(9)
      await kv.set(`shop:byOwner:${s.wallet}`, shopId)
    }
    const shop: Shop = {
      id: shopId,
      ownerWallet: s.wallet,
      name,
      currency: b.currency,
      payout: b.payout,
      createdAt: existing?.createdAt ?? new Date(deps.now()).toISOString(),
    }
    await kv.set(`shop:${shopId}`, shop)
    return c.json({ shop })
  })

  // ---------- attendants ----------

  app.post('/shops/pairing', async (c) => {
    const shop = await ownerShop(c)
    const code = randomId(18)
    await kv.set(`pair:${code}`, { shopId: shop.id }, { ex: PAIRING_TTL_SECONDS })
    return c.json({
      code,
      expiresAt: deps.now() + PAIRING_TTL_SECONDS * 1000,
      link: `tillpay://pair/${code}`,
    })
  })

  app.post('/devices/pair', async (c) => {
    const b = await body<{ code?: string; name?: string }>(c)
    if (typeof b.code !== 'string') return fail(400, 'bad_code', 'Missing pairing code.')
    const pairing = await kv.getdel<{ shopId: string }>(`pair:${b.code}`)
    if (!pairing) return fail(410, 'pairing_expired', 'This pairing code was already used or has expired.')
    const shop = await loadShop(pairing.shopId)
    const deviceId = randomId(9)
    const { token, tokenHash } = await issueAttendantSession(kv, shop.id, deviceId)
    const device: Device = {
      id: deviceId,
      shopId: shop.id,
      name: (b.name ?? 'Attendant').toString().trim().slice(0, 30) || 'Attendant',
      tokenHash,
      createdAt: new Date(deps.now()).toISOString(),
    }
    await kv.set(`device:${deviceId}`, device)
    await kv.sadd(`shop:${shop.id}:devices`, deviceId)
    return c.json({ token, role: 'attendant', shop, device: { id: device.id, name: device.name } })
  })

  app.get('/devices', async (c) => {
    const shop = await ownerShop(c)
    const ids = await kv.smembers(`shop:${shop.id}:devices`)
    const devices = (await Promise.all(ids.map((id) => kv.get<Device>(`device:${id}`))))
      .filter((d): d is Device => !!d && !d.revoked)
      .map(({ id, name, createdAt }) => ({ id, name, createdAt }))
    return c.json({ devices })
  })

  app.delete('/devices/:id', async (c) => {
    const shop = await ownerShop(c)
    const device = await kv.get<Device>(`device:${c.req.param('id')}`)
    if (!device || device.shopId !== shop.id) return fail(404, 'no_device', 'Device not found.')
    await kv.set(`device:${device.id}`, { ...device, revoked: true })
    await kv.del(`session:${device.tokenHash}`)
    await kv.srem(`shop:${shop.id}:devices`, device.id)
    return c.json({ removed: device.id })
  })

  app.post('/push/register', async (c) => {
    const shop = await ownerShop(c)
    const { token } = await body<{ token?: string }>(c)
    if (typeof token !== 'string' || !/^Expo(nent)?PushToken\[.+\]$/.test(token)) {
      return fail(400, 'bad_push_token', 'Invalid Expo push token.')
    }
    await kv.sadd(`push:${shop.id}`, token)
    return c.json({ ok: true })
  })

  // ---------- charges ----------

  app.post('/charges', async (c) => {
    const { shop, session } = await sessionShop(c)
    const b = await body<{ amount?: string }>(c)
    const fiatAmount = parseFiat(b.amount)
    if (!fiatAmount) return fail(400, 'bad_amount', 'Enter an amount greater than zero.')
    // Seller wallet and payout come from the shop record only, never from the request.
    let createdBy: Charge['createdBy'] = { role: 'owner' }
    if (session.role === 'attendant') {
      const device = await kv.get<Device>(`device:${session.deviceId}`)
      createdBy = { role: 'attendant', deviceId: session.deviceId, deviceName: device?.name ?? 'Attendant' }
    }
    const now = deps.now()
    const charge: Charge = {
      id: randomId(12),
      shopId: shop.id,
      seller: shop.ownerWallet,
      payout: shop.payout,
      fiatAmount,
      currency: shop.currency,
      status: 'open',
      createdAt: now,
      expiresAt: now + LIMITS.CHARGE_TTL_SECONDS * 1000,
      createdBy,
    }
    await kv.set(`charge:${charge.id}`, charge, { ex: 7 * 86_400 })
    return c.json({ charge, payUrl: `${deps.baseUrl}/pay/${charge.id}` })
  })

  app.post('/charges/:id/cancel', async (c) => {
    const { shop } = await sessionShop(c)
    const ch = await loadCharge(c.req.param('id'))
    if (ch.shopId !== shop.id) return fail(404, 'no_charge', 'This payment request does not exist.')
    if (ch.status !== 'open') return c.json({ charge: ch })
    // Taking the lock stops any buyer who has not started paying.
    const locked = await kv.set(`charge:${ch.id}:lock`, 'cancelled', { nx: true })
    if (!locked) return fail(409, 'in_progress', 'A payment is already going through.')
    const next = { ...ch, status: 'cancelled' as const }
    await kv.set(`charge:${ch.id}`, next, { ex: 7 * 86_400 })
    return c.json({ charge: next })
  })

  /** Public: what the buyer sees, and what the seller polls. */
  app.get('/charges/:id', async (c) => {
    const ch = await loadCharge(c.req.param('id'))
    const shop = await kv.get<Shop>(`shop:${ch.shopId}`)
    const receipt = ch.receiptId ? await kv.get<Receipt>(`receipt:${ch.receiptId}`) : null
    const expired = ch.status === 'open' && deps.now() >= ch.expiresAt
    return c.json({
      id: ch.id,
      shopName: shop?.name ?? 'Shop',
      fiatAmount: ch.fiatAmount,
      currency: ch.currency,
      payout: ch.payout,
      status: expired ? 'expired' : ch.status,
      expiresAt: ch.expiresAt,
      receipt,
    })
  })

  /** Buyer: every token, what it would cost, whether they hold enough, and whether it is accepted. */
  app.get('/charges/:id/options', async (c) => {
    const ch = await loadCharge(c.req.param('id'))
    if (!chargeIsOpen(ch)) return fail(410, 'charge_closed', 'This payment request is no longer open.')
    const buyer = c.req.query('buyer')
    if (!buyer || !isAddress(buyer)) return fail(400, 'bad_wallet', 'Invalid buyer wallet.')
    const tokens = getTokens()
    const balances = await chain.balances(buyer)
    let usd: number | null = null
    let fiatPerUsd: number | null = null
    let priceMap: Record<string, number | null> = {}
    let priceError: string | null = null
    try {
      ;({ usd, fiatPerUsd } = await usdFor(ch))
      priceMap = await prices.tokenPricesUsd(tokens.map((t) => t.mainnetMint))
    } catch (e) {
      if (!(e instanceof PriceUnavailableError)) throw e
      priceError = 'CoinGecko is unreachable, so Till Pay will not guess a price. Try again in a moment.'
    }
    const options = await Promise.all(
      tokens.map(async (t) => {
        const balance = balances[t.devnetMint ?? 'SOL'] ?? 0n
        const priceUsd = priceMap[t.mainnetMint] ?? null
        if (priceError || usd === null) {
          return {
            symbol: t.symbol,
            name: t.name,
            isTest: t.isTest,
            balance: formatUnits(balance, t.decimals),
            accepted: false,
            reason: priceError,
          }
        }
        const shield = await shieldFor(t, priceUsd, usd)
        const required = priceUsd ? usdToBaseUnitsCeil(usd, priceUsd, t.decimals) : null
        const selfDirect = buyer === ch.seller && (ch.payout === 'keep' || ch.payout === t.symbol)
        if (selfDirect && shield.accepted) {
          Object.assign(shield, { accepted: false, reason: 'You own this shop. Pick a token the shop does not receive, so it goes through the exchange.' })
        }
        return {
          symbol: t.symbol,
          name: t.name,
          isTest: t.isTest,
          priceUsd,
          balance: formatUnits(balance, t.decimals),
          required: required === null ? null : formatUnits(required, t.decimals),
          covers: required !== null && balance >= required,
          accepted: shield.accepted,
          reason: shield.accepted ? null : shield.reason,
          liquidityUsd: shield.liquidityUsd ?? null,
          oldestPoolAgeHours: shield.oldestPoolAgeHours ?? null,
        }
      }),
    )
    return c.json({ usdAmount: usd, fiatPerUsd, options, priceSource: 'CoinGecko' })
  })

  // ---------- quotes and payment ----------

  app.post('/quotes', async (c) => {
    const b = await body<{ chargeId?: string; buyer?: string; token?: string }>(c)
    const ch = await loadCharge(String(b.chargeId ?? ''))
    if (!chargeIsOpen(ch)) return fail(410, 'charge_closed', 'This payment request is no longer open.')
    if (!b.buyer || !isAddress(b.buyer)) return fail(400, 'bad_wallet', 'Invalid buyer wallet.')
    const inToken = getToken(String(b.token ?? ''))
    if (!inToken) return fail(400, 'bad_token', 'Unknown token.')
    const direct = ch.payout === 'keep' || ch.payout === inToken.symbol
    // Paying your own shop (one-device testing) works through the exchange, where the
    // seller really receives the payout token. A direct transfer to yourself changes no
    // balance and could never be verified, so that case is refused with a way forward.
    if (b.buyer === ch.seller && direct) {
      return fail(400, 'self_pay', 'This wallet owns the shop. Pay with a different token than the shop receives, or use another wallet.')
    }
    const payoutToken = direct ? inToken : getToken(ch.payout)
    if (!payoutToken) return fail(500, 'payout_unavailable', 'The shop payout token is not set up.')

    let usd: number, fiatPerUsd: number, priceMap: Record<string, number | null>
    try {
      ;({ usd, fiatPerUsd } = await usdFor(ch))
      priceMap = await prices.tokenPricesUsd([...new Set([inToken.mainnetMint, payoutToken.mainnetMint])])
    } catch (e) {
      if (e instanceof PriceUnavailableError) {
        return fail(503, 'price_unavailable', 'CoinGecko is unreachable, so Till Pay will not guess a price.')
      }
      throw e
    }
    if (usd > LIMITS.MAX_CHARGE_USD) {
      return fail(400, 'too_large', `Devnet demo limit is $${LIMITS.MAX_CHARGE_USD} per sale.`)
    }
    const inPrice = priceMap[inToken.mainnetMint] ?? null
    const shield = await shieldFor(inToken, inPrice, usd)
    if (!shield.accepted) return fail(422, 'token_refused', shield.reason, { shield })
    const payoutPrice = priceMap[payoutToken.mainnetMint] ?? null
    if (!payoutPrice) return fail(503, 'price_unavailable', 'No price for the payout token right now.')

    const inAmount = usdToBaseUnitsCeil(usd, inPrice!, inToken.decimals)
    const payoutAmount = direct ? inAmount : usdToBaseUnitsFloor(usd, payoutPrice, payoutToken.decimals)
    if (inAmount <= 0n || payoutAmount <= 0n) return fail(400, 'too_small', 'Amount is too small to pay.')

    const treasury = await deps.treasury()
    const lifetime = await chain.latestLifetime()
    const quoteId = randomId(12)
    // A fresh, unique reference key ties this transaction to this quote on chain.
    const { generateKeyPairSigner } = await import('@solana/kit')
    const reference = (await generateKeyPairSigner()).address
    const tx = await buildPaymentTransaction({
      treasury,
      buyer: address(b.buyer),
      seller: address(ch.seller),
      inToken,
      inAmount,
      payout: direct ? null : { token: payoutToken, amount: payoutAmount },
      reference,
      memo: `Till Pay ${ch.id}`,
      lifetime,
    })
    const quote: Quote = {
      id: quoteId,
      kind: 'payment',
      chargeId: ch.id,
      buyer: b.buyer,
      inSymbol: inToken.symbol,
      inAmount: inAmount.toString(),
      payoutSymbol: payoutToken.symbol,
      payoutAmount: payoutAmount.toString(),
      direct,
      usdAmount: usd,
      fiatPerUsd,
      inPriceUsd: inPrice!,
      payoutPriceUsd: payoutPrice,
      reference,
      messageBytes: toB64(new Uint8Array(tx.messageBytes)),
      lastValidBlockHeight: lifetime.lastValidBlockHeight.toString(),
      expiresAt: deps.now() + LIMITS.QUOTE_TTL_SECONDS * 1000,
    }
    await kv.set(`quote:${quoteId}`, quote, { ex: 600 })
    return c.json({
      quoteId,
      transaction: getBase64EncodedWireTransaction(tx),
      expiresAt: quote.expiresAt,
      pay: { symbol: inToken.symbol, amount: formatUnits(inAmount, inToken.decimals), priceUsd: inPrice },
      sellerGets: { symbol: payoutToken.symbol, amount: formatUnits(payoutAmount, payoutToken.decimals) },
      usdAmount: usd,
      priceSource: 'CoinGecko',
    })
  })

  app.post('/quotes/:id/submit', async (c) => {
    const quote = await kv.get<Quote>(`quote:${c.req.param('id')}`)
    if (!quote) return fail(410, 'quote_expired', 'This price has expired. Get a new one.')
    if (deps.now() > quote.expiresAt + LIMITS.SIGN_GRACE_SECONDS * 1000) return fail(410, 'quote_expired', 'The price lock ran out before the wallet signed. Get a new price.')
    const b = await body<{ transaction?: string }>(c)
    const signed = await verifyAndCosign({ signedB64: b.transaction, messageBytesB64: quote.messageBytes, signer: quote.buyer })

    if (!(await kv.set(`quote:${quote.id}:used`, 1, { nx: true, ex: 86_400 }))) {
      return fail(409, 'quote_used', 'This price was already used.')
    }
    const ch = await loadCharge(quote.chargeId)
    if (ch.status !== 'open') return fail(409, 'already_paid', 'This bill has already been paid.')
    // Exactly one payment per charge: whoever takes this key first is the only one sent.
    if (!(await kv.set(`charge:${ch.id}:lock`, quote.id, { nx: true }))) {
      return fail(409, 'already_paid', 'This bill has already been paid or is being paid.')
    }

    let signature: string
    try {
      signature = await chain.sendAndConfirm(signed, {
        blockhash: '' as never,
        lastValidBlockHeight: BigInt(quote.lastValidBlockHeight),
      })
    } catch (e) {
      console.error('send_failed', String((e as Error).message).slice(0, 200))
      await kv.del(`charge:${ch.id}:lock`)
      return fail(502, sendFailureCode(e), sendFailureMessage('payment', e))
    }

    // Speak only once the chain shows the money where it should be.
    const confirmed = await chain.getConfirmedTx(signature)
    const inToken = getToken(quote.inSymbol)!
    const payoutToken = getToken(quote.payoutSymbol)!
    const sellerGot = confirmed ? deltaFor(confirmed, ch.seller, payoutToken) : 0n
    const buyerPaid = confirmed ? -deltaFor(confirmed, quote.buyer, inToken) : 0n
    if (
      !confirmed ||
      confirmed.err ||
      sellerGot < BigInt(quote.payoutAmount) ||
      buyerPaid < BigInt(quote.inAmount)
    ) {
      // Leave the lock in place: something landed that we cannot explain, so never accept a second payment silently.
      console.error('verification failed', { signature, sellerGot, buyerPaid })
      return fail(502, 'verify_failed', 'The transaction landed but did not match the bill. Check the explorer.', {
        explorerUrl: explorer(signature),
      })
    }

    const receipt: Receipt = {
      id: randomId(12),
      chargeId: ch.id,
      shopId: ch.shopId,
      seller: ch.seller,
      buyer: quote.buyer,
      fiatAmount: ch.fiatAmount,
      currency: ch.currency,
      usdAmount: quote.usdAmount,
      fiatPerUsd: quote.fiatPerUsd,
      paid: {
        symbol: inToken.symbol,
        amount: formatUnits(BigInt(quote.inAmount), inToken.decimals),
        baseUnits: quote.inAmount,
        priceUsd: quote.inPriceUsd,
      },
      received: {
        symbol: payoutToken.symbol,
        amount: formatUnits(BigInt(quote.payoutAmount), payoutToken.decimals),
        baseUnits: quote.payoutAmount,
        priceUsd: quote.payoutPriceUsd,
      },
      priceSource: 'CoinGecko',
      signature,
      explorerUrl: explorer(signature),
      paidAt: new Date(deps.now()).toISOString(),
      takenBy: ch.createdBy,
    }
    await kv.set(`receipt:${receipt.id}`, receipt)
    await kv.lpush(`shop:${ch.shopId}:receipts`, receipt.id)
    await kv.set(`charge:${ch.id}`, { ...ch, status: 'paid', receiptId: receipt.id }, { ex: 7 * 86_400 })
    await pushToShopOwner(deps, ch.shopId, receipt).catch((e) => console.error('push failed', e))
    return c.json({ receipt })
  })

  // ---------- receipts ----------

  app.get('/receipts', async (c) => {
    const { shop } = await sessionShop(c)
    const ids = await kv.lrange<string>(`shop:${shop.id}:receipts`, 0, 99)
    const receipts = (await Promise.all(ids.map((id) => kv.get<Receipt>(`receipt:${id}`)))).filter(Boolean)
    return c.json({ receipts })
  })

  app.get('/receipts/:id', async (c) => {
    const { shop } = await sessionShop(c)
    const r = await kv.get<Receipt>(`receipt:${c.req.param('id')}`)
    if (!r || r.shopId !== shop.id) return fail(404, 'no_receipt', 'Receipt not found.')
    return c.json({ receipt: r })
  })

  /** Today's totals for the home screen widget. `tz` is minutes east of UTC. */
  app.get('/stats/today', async (c) => {
    const { shop } = await sessionShop(c)
    const tz = Number(c.req.query('tz') ?? 0) || 0
    const localDay = (t: number) => new Date(t + tz * 60_000).toISOString().slice(0, 10)
    const today = localDay(deps.now())
    const ids = await kv.lrange<string>(`shop:${shop.id}:receipts`, 0, 199)
    const receipts = (await Promise.all(ids.map((id) => kv.get<Receipt>(`receipt:${id}`)))).filter(
      (r): r is Receipt => !!r && localDay(Date.parse(r.paidAt)) === today && !r.refund,
    )
    const total = receipts.filter((r) => r.currency === shop.currency).reduce((a, r) => a + Number(r.fiatAmount), 0)
    return c.json({ shopName: shop.name, currency: shop.currency, total: total.toFixed(2), count: receipts.length, day: today })
  })

  // ---------- refunds (owner only) ----------

  app.post('/receipts/:id/refund', async (c) => {
    const shop = await ownerShop(c)
    const r = await kv.get<Receipt>(`receipt:${c.req.param('id')}`)
    if (!r || r.shopId !== shop.id) return fail(404, 'no_receipt', 'Receipt not found.')
    if (r.refund || (await kv.get(`receipt:${r.id}:refund`))) return fail(409, 'already_refunded', 'This sale was already refunded.')
    // A sale paid from the shop's own wallet has nobody else to pay back: sending
    // tokens to yourself moves nothing and cannot be verified, so refuse it.
    if (r.buyer === r.seller) {
      return fail(400, 'self_refund', 'The buyer was the shop’s own wallet, so there is nothing to send back.')
    }
    const token = getToken(r.received.symbol)!
    const lifetime = await chain.latestLifetime()
    const tx = await buildRefundTransaction({
      treasury: await deps.treasury(),
      seller: address(r.seller),
      payer: address(r.buyer),
      token,
      amount: BigInt(r.received.baseUnits),
      memo: `Till Pay refund ${r.chargeId}`,
      lifetime,
    })
    const pending: PendingRefund = {
      id: randomId(12),
      receiptId: r.id,
      messageBytes: toB64(new Uint8Array(tx.messageBytes)),
      lastValidBlockHeight: lifetime.lastValidBlockHeight.toString(),
      expiresAt: deps.now() + LIMITS.REFUND_TTL_SECONDS * 1000,
    }
    await kv.set(`refund:${pending.id}`, pending, { ex: 600 })
    return c.json({
      refundId: pending.id,
      transaction: getBase64EncodedWireTransaction(tx),
      expiresAt: pending.expiresAt,
      amount: { symbol: token.symbol, amount: r.received.amount },
      to: r.buyer,
    })
  })

  app.post('/refunds/:id/submit', async (c) => {
    const shop = await ownerShop(c)
    const pending = await kv.get<PendingRefund>(`refund:${c.req.param('id')}`)
    if (!pending || deps.now() > pending.expiresAt) return fail(410, 'refund_expired', 'This refund request expired. Start again.')
    const r = await kv.get<Receipt>(`receipt:${pending.receiptId}`)
    if (!r || r.shopId !== shop.id) return fail(404, 'no_receipt', 'Receipt not found.')
    const b = await body<{ transaction?: string }>(c)
    const signed = await verifyAndCosign({ signedB64: b.transaction, messageBytesB64: pending.messageBytes, signer: r.seller })
    // One refund per receipt, atomically.
    if (!(await kv.set(`receipt:${r.id}:refund`, pending.id, { nx: true }))) {
      return fail(409, 'already_refunded', 'This sale was already refunded.')
    }
    let signature: string
    try {
      signature = await chain.sendAndConfirm(signed, { blockhash: '' as never, lastValidBlockHeight: BigInt(pending.lastValidBlockHeight) })
    } catch (e) {
      await kv.del(`receipt:${r.id}:refund`)
      return fail(502, sendFailureCode(e), sendFailureMessage('refund', e))
    }
    const confirmed = await chain.getConfirmedTx(signature)
    const token = getToken(r.received.symbol)!
    const got = confirmed ? deltaFor(confirmed, r.buyer, token) : 0n
    if (!confirmed || confirmed.err || got < BigInt(r.received.baseUnits)) {
      return fail(502, 'verify_failed', 'The refund landed but did not match. Check the explorer.', { explorerUrl: explorer(signature) })
    }
    const updated: Receipt = { ...r, refund: { signature, explorerUrl: explorer(signature), at: new Date(deps.now()).toISOString() } }
    await kv.set(`receipt:${r.id}`, updated)
    return c.json({ receipt: updated })
  })


  // ---------- read-only SKR market data and Seeker check (mainnet, real) ----------

  /** Real mainnet SKR price and liquidity from CoinGecko. The payment itself is test SKR on devnet. */
  app.get('/skr/market', async (c) => {
    const skr = getToken('tSKR')!
    try {
      const [priceMap, pools] = await Promise.all([prices.tokenPricesUsd([skr.mainnetMint]), prices.pools(skr.mainnetMint)])
      const priceUsd = priceMap[skr.mainnetMint] ?? null
      if (priceUsd === null) return fail(503, 'price_unavailable', 'CoinGecko has no SKR price right now.')
      return c.json({
        symbol: 'SKR',
        network: 'mainnet',
        mint: skr.mainnetMint,
        priceUsd,
        liquidityUsd: pools.totalLiquidityUsd,
        poolCount: pools.poolCount,
        buys24h: pools.buys24h,
        sells24h: pools.sells24h,
        source: 'CoinGecko',
        note: 'Real mainnet market data. Your payment is test SKR on Solana devnet and moves no real funds.',
      })
    } catch (e) {
      if (!(e instanceof PriceUnavailableError)) throw e
      return fail(503, 'price_unavailable', 'CoinGecko is unreachable, so Till Pay will not guess a price.')
    }
  })

  /** Does this wallet hold a Seeker Genesis Token on mainnet? Cosmetic badge only: it unlocks nothing. */
  app.get('/seeker/status', async (c) => {
    const wallet = c.req.query('wallet') ?? ''
    if (!isAddress(wallet)) return fail(400, 'bad_wallet', 'Invalid wallet address.')
    const key = `seeker:${wallet}`
    const cached = await kv.get<{ holds: boolean; count: number }>(key)
    if (cached) return c.json({ wallet, holdsSgt: cached.holds, count: cached.count, network: 'mainnet', group: SGT_GROUP })
    try {
      const mints = await deps.seeker.sgtMints(wallet)
      await kv.set(key, { holds: mints.length > 0, count: mints.length }, { ex: 600 })
      return c.json({ wallet, holdsSgt: mints.length > 0, count: mints.length, network: 'mainnet', group: SGT_GROUP })
    } catch {
      return fail(503, 'seeker_check_unavailable', 'Could not check Seeker ownership on mainnet right now.')
    }
  })

  // ---------- faucet ----------

  app.post('/faucet', async (c) => {
    const { wallet } = await body<{ wallet?: string }>(c)
    if (!wallet || !isAddress(wallet)) return fail(400, 'bad_wallet', 'Invalid wallet address.')
    const ip = (c.req.header('x-forwarded-for')?.split(',')[0] ?? c.req.header('x-real-ip') ?? 'unknown').trim()
    if (!(await kv.set(`faucet:w:${wallet}`, 1, { nx: true, ex: 86_400 }))) {
      return fail(429, 'faucet_wallet', 'This wallet already got test money today.')
    }
    const ipCount = await kv.incr(`faucet:ip:${ip}`)
    if (ipCount === 1) await kv.expire(`faucet:ip:${ip}`, 86_400)
    if (ipCount > LIMITS.FAUCET_PER_IP_PER_DAY) {
      await kv.del(`faucet:w:${wallet}`)
      return fail(429, 'faucet_ip', 'Too many test-money requests from this network today.')
    }
    const treasury = await deps.treasury()
    const tokens = getTokens()
    const tx = await buildFaucetTransaction({ treasury, to: address(wallet), tokens, lifetime: await chain.latestLifetime() })
    const signed = await partiallySignTransaction([treasury.keyPair], tx)
    try {
      const lifetime = await chain.latestLifetime()
      const signature = await chain.sendAndConfirm(signed, lifetime)
      return c.json({
        signature,
        explorerUrl: explorer(signature),
        sent: tokens.map((t) => ({ symbol: t.symbol, amount: t.faucetAmount })),
      })
    } catch (e) {
      await kv.del(`faucet:w:${wallet}`)
      return fail(502, 'faucet_failed', `Could not send test money: ${(e as Error).message}`)
    }
  })

  app.get('/tokens', async (c) => {
    return c.json({
      tokens: getTokens().map((t) => ({ symbol: t.symbol, name: t.name, isTest: t.isTest, decimals: t.decimals, mainnetMint: t.mainnetMint })),
      payoutChoices: ['tUSDC', 'SOL', 'tSKR', 'keep'],
    })
  })

  // ---------- web fallbacks ----------

  app.get('/pay/:id', async (c) => {
    const ch = await kv.get<Charge>(`charge:${c.req.param('id')}`)
    const shop = ch ? await kv.get<Shop>(`shop:${ch.shopId}`) : null
    return c.html(payPageHtml({ id: c.req.param('id'), charge: ch, shopName: shop?.name ?? null }))
  })

  return app
}
