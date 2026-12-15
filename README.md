<p align="center"><img src="brand/png/wordmark.png" alt="Till Pay" width="360"></p>

# Till Pay

**Your Android phone becomes a payment terminal.** The seller types a price. The buyer taps their phone against the seller's and pays with whatever token they hold. The seller's phone says "Five dollars received" only after Solana has confirmed the payment.

> The customer's screen said paid. The seller's account said nothing.
> Till Pay makes the seller's own phone the proof.

Built for the Long Tail hackathon (CoinGecko × Superteam), Seeker Mobile Apps track. Runs on **Solana devnet**. Demo video: [`video/till-pay-demo.mp4`](video/till-pay-demo.mp4).

## The problem

On 1 September 2026, Onmanorama reported a case from Muvattupuzha, Kerala. A well-dressed customer chose silver ornaments worth ₹16,000 at a jewellery store. He then held up his phone showing what looked like a successful Google Pay transfer to the shop. Staff handed over the jewellery. Days later, a routine account check showed that no money had arrived. After the incident, local traders warned shopkeepers to "never rely on screenshots or verbal assurances" and to check every payment on their own device instead. ([source](https://www.onmanorama.com/news/kerala/2026/09/01/google-pay-scam-jewelry-theft-muvattupuzha.html))

That was a bank payment app, not crypto. Till Pay is built to prevent this kind of fraud. The buyer's screen proves nothing, so the seller's phone announces a sale only after the server has checked the payment on chain: right recipient, right token, right amount.

## Status: what is tested and what isn't

| Part | Status |
|---|---|
| Server: payments, quotes, shield, auth, attendants, refunds, faucet | **Tested:** 47 automated tests, including tampered transaction, expired quote, double pay, double refund, attendant limits, weak-token refusal, the wallet sign-in session (Phantom-style and Fake-Wallet-style wallets) and the compute-budget guard |
| Full payment flow on Solana devnet (faucet → sign-in → exchange payment → refund → direct payment) | **Tested:** `scripts/e2e-devnet.ts` sends real devnet transactions, with local keypairs in place of the wallet app |
| Server deployed at https://tillpay-pi.vercel.app | **Live**, with Upstash Redis (free plan) for charges, quotes, receipts and locks |
| Live CoinGecko prices | **Tested:** the e2e run and the emulator both quote with live Demo API prices |
| App on an Android 16 emulator with Fake Wallet: sign-in, shop setup, charge + QR, paste link, test money, live-price quote, 30 s lock, pay, receipt, Sales total, charge expiry | **Tested** against the live server with real devnet transactions |
| Redesigned light UI (Home, Sales, Charge, Pay, Settings, waiting, price lock, Real SKR panel) | **Checked on the emulator** with screenshots. The mint "Received" and "Paid" success screens and the Seeker owner chip are type-checked but **untested** visually: the emulator's display froze after returning from Fake Wallet |
| App: typecheck and lint | Passing |
| Real SKR price and Seeker Genesis Token check | **Tested live** against the deployed server (`/skr/market`, `/seeker/status`), read-only on mainnet |
| NFC tap (HCE emulate + read), push, widget, speech, seller's "Received" screen, refund from the app to a second wallet | **Untested** on real phones (the emulator has no NFC; refunds are tested in the e2e run). See [TESTING.md](TESTING.md) |
| Phantom on an Android 16 emulator (Google Play image), release APK 1.0.0, throwaway devnet wallet (Testnet Mode, Solana Devnet) | **Tested with screenshots:** connect, owner sign-in, shop setup, a $2.00 payment with SOL (Phantom's "Confirm transaction" sheet, then a Paid receipt), and an owner refund of a $1.00 tSKR sale (Phantom signs, receipt shows Refunded). The refund's buyer was a throwaway keypair that paid through the live API, not a second wallet app. The $2.00 payment's final Confirm tap was done by the owner by hand, because earlier timed attempts expired on the slow emulator |
| Signed release APK 1.0.0 (`com.tillpay.app`, arm64-v8a and x86_64) | **Built and signature-verified** (`apksigner`, v2). Runs standalone on the emulator, including sign-in, pay and refund with Phantom. Not yet run on real hardware |
| Release sign-in failure ("Signature did not verify") | **Fixed and covered by tests.** Cause: the app connected in one wallet session and signed in a second one that re-authorized. Fake Wallet gives a new account for each fresh authorization, so the server saw a signature from a different key, and Phantom rejects reauthorize outright. Now the challenge is fetched first and authorize + sign happen back to back in one session (same for pay and refund) |

### What Phantom taught us (real wallet, real constraints)

- Phantom prepends compute-budget instructions to the transaction before signing. The server now accepts that exact shape (a capped compute-unit limit and price, then our instructions unchanged) and refuses every other change.
- Phantom needs time to open and be approved. The 30 s price lock guards the Approve press; the wallet gets a further 60 s to return the signature. A Solana transaction itself only lives about a minute, so a very slow approval expires and the app says so in words.

## Test it in 3 minutes

> Steps 1–7 were run on an Android 16 emulator with Fake Wallet. **Untested** on a real phone, and step 8 is untested on one device.

1. Install the APK from the latest [GitHub release](https://github.com/Im-2/tillpay/releases) on an Android phone. Allow installs from unknown sources.
2. Install a devnet wallet. On a Seeker, use the built-in Seed Vault Wallet. Anywhere else, install **Fake Wallet**, the Mobile Wallet Adapter test wallet from [solana-mobile/mobile-wallet-adapter](https://github.com/solana-mobile/mobile-wallet-adapter) (`android/fakewallet`), and set it to devnet.
3. **Seller:** open Till Pay → **Shop** → *Sign in with wallet* → approve the sign-in message. Name the shop, then pick a currency and what you want to receive.
4. **Charge:** type `2.50` → **Charge**. The screen shows a QR code and, on NFC phones, "Ready to tap".
5. **Buyer, one device:** tap **Copy payment link** under the QR. Go to **Pay** → **Paste** → **Open**. With two phones, tap them back to back or scan the QR.
6. Connect your wallet → **Get test money** (devnet SOL plus test tokens).
7. Pick any token. On one device you pay from the shop's own wallet, so pick a token the shop does not receive (for example tBONK when the shop receives tUSDC); it goes through the exchange. You have a 30-second price lock. Tap **Pay** and approve in the wallet. A sale paid from the shop's own wallet can't be refunded (there is nobody else to pay back); to try refunds, pay from a second wallet.
8. The seller's screen turns green and says "Two dollars fifty received".

## How Coingecko API is used

All CoinGecko calls run on the server with a free **Demo** key (header `x-cg-demo-api-key`). The key is never in the app.

| Endpoint | Used for | Cache |
|---|---|---|
| `/onchain/simple/networks/solana/token_price/{addresses}` | USD price of every token the buyer could pay with, plus the payout token | 20 s |
| `/onchain/networks/solana/tokens/{address}/pools` | Junk-token shield: total `reserve_in_usd`, oldest `pool_created_at`, 24 h buys/sells | 5 min |
| `/exchange_rates` | Converting the seller's fiat price (EUR, GBP, INR, NGN) to USD | 60 s |
| `/onchain/networks/solana/tokens/{address}/info` | Token name and logo | 1 day |

Each devnet test token is priced from a real mainnet token: tUSDC→USDC, tSKR→SKR, tBONK→BONK, tJUP→JUP. Every mint address was checked against CoinGecko's own coin data.

**Junk-token shield** (constants in `server/src/shield.ts`). A token is refused if any of these is true:

- total pool liquidity is under $50,000
- its oldest pool is under 24 hours old
- it has no price
- the payment would be over 1% of its liquidity

The buyer sees the real reason and the real figure, for example "Only $3,121 of liquidity". If CoinGecko can't be reached, the payment is refused rather than guessed. Every receipt records the CoinGecko rate used. Calls are made only when someone is paying.

## How Solana Mobile is used

- Built from the official `npx solana-mobile@latest create` **Expo Kit Wallet** template: Expo, React Native, `@solana/kit`, and Mobile Wallet Adapter through `@wallet-ui/react-native-kit`.
- **Mobile Wallet Adapter**:
  - Owners sign in by signing a one-time message.
  - Buyers *sign* payment transactions without sending them. The server checks them, co-signs and submits.
  - Owners sign refunds.
  - The app never holds a key.
- **Phone-to-phone tap.** The seller's phone uses Android Host Card Emulation to act as an NFC Forum Type 4 tag (NDEF AID `D2760000850101`) carrying `https://tillpay-pi.vercel.app/pay/<id>`. The buyer's Till Pay reads it with the same library (`react-native-nfc-kit`). QR and paste-link are always available as fallbacks.
- Built for the Seeker: the home-screen widget shows today's sales, and the Charge screen keeps the phone awake and speaks the result.

## Security model

- **The seller's wallet and payout choice come from the authenticated shop record.** The buyer, the QR and attendant phones can't change them.
- **The server signs only what it built.** Before co-signing, it checks that the signed message bytes exactly match its own, that the buyer's ed25519 signature is valid, and that the quote is less than 30 seconds old and unused.
- **One payment per charge, one refund per receipt.** Enforced atomically with Redis `SET NX` locks. A failed send releases the lock.
- **Confirmation comes from the chain.** After confirmation, the server reads the transaction back and checks the balance changes before marking the charge paid.
- **Attendants:**
  - A single-use pairing code, valid for 10 minutes, gives a device token the owner can revoke.
  - Attendants can take payments but can't change the shop, change the payout or refund.
- **No secrets in the app or the repo.** The CoinGecko key, treasury key and Redis credentials live only in Vercel environment variables. See [`server/.env.example`](server/.env.example).
- **Faucet** is limited to once per wallet per day and 5 per IP per day.

## What is real and what is simulated

| | Real | Simulated |
|---|---|---|
| Token prices, FX rates, pool liquidity | Live from CoinGecko | – |
| SKR price and liquidity shown when a buyer picks SKR | **Real mainnet** data from CoinGecko, labelled "Real SKR price · mainnet" | – |
| Seeker owner badge | **Real mainnet** read-only check for the Seeker Genesis Token, through our server | – |
| The payment itself | A real Solana transaction, signed in a real wallet | On **devnet** with **test tokens** (tUSDC, tSKR, tBONK, tJUP). No real funds move |
| tSKR | – | A devnet token we created. It is priced from the real SKR price but has no value |
| The exchange when the buyer's token differs from the payout token | – | The treasury stands in for a swap route |
| Receipts, refunds, push, shield, price lock | Real server logic, tested | – |

Verified Solana Mobile facts (checked on mainnet, not taken from memory):

- **SKR mint** `SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3` (SPL token, 6 decimals). Source: [docs.solanamobile.com SKR page](https://docs.solanamobile.com/solana-mobile-stack/skr).
- **Seeker Genesis Token** group and metadata address `GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te` (Token-2022, "Seeker Genesis Token"). Checked with the official [`@solana-mobile/skr-genesis-token`](https://docs.solanamobile.com/solana-mobile-stack/seeker-genesis-token) package. The docs warn that a device-model check can be spoofed, so Till Pay uses the token, and treats the badge as informational only. It never changes what a buyer can pay.

## dApp Store readiness

| Item | Status |
|---|---|
| Signed release APK (own release key, `arm64-v8a`) | Built by `scripts/build-release.sh`. The key is kept out of the repo |
| Package name `com.tillpay.app` | Set |
| 512×512 icon (opaque) and 1200×600 banner | In [`docs/listing`](docs/listing) |
| 4–8 screenshots (portrait, same size) | In [`docs/listing`](docs/listing) |
| Public website, privacy policy and terms (each its own HTTPS page) | [about](https://tillpay-pi.vercel.app/about), [privacy](https://tillpay-pi.vercel.app/privacy), [terms](https://tillpay-pi.vercel.app/terms) |
| Publisher account, identity check (KYC), publisher wallet, App NFT, submission | **Not done.** These need the owner's own sign-in and wallet at [publish.solanamobile.com](https://publish.solanamobile.com) |
| Listing copy | [`docs/listing/LISTING.md`](docs/listing/LISTING.md) |

## What is simulated on devnet

- **The treasury stands in for a swap aggregator.** When the buyer pays in a token the seller doesn't want, one atomic transaction moves the buyer's token to the treasury and the payout token from the treasury to the seller. Both happen or neither does. On mainnet this leg would be a real swap route.
- Test tokens (tUSDC, tSKR, tBONK, tJUP) are devnet mints created by `scripts/setup-devnet.ts`. They are labeled as test tokens in the app and priced from their mainnet counterparts.
- The treasury pays transaction fees.

## Setup (developers)

```bash
# server
cd server && npm install && npm test
cp .env.example .env.local   # fill in values; never commit
# devnet mints and treasury (writes .secrets/treasury.json, gitignored)
cd ../scripts && npm install && npx tsx setup-devnet.ts
npx tsx e2e-devnet.ts        # real devnet payment + refund
# app (development build; Expo Go cannot do NFC)
cd ../app && npm install && npx expo run:android
```

## Screenshots

Taken on an Android 16 emulator with Fake Wallet, against the live server on devnet. They come from a development build, so the Expo dev-menu button shows at the top right; it is not in the release APK.

| Home | Charge | Waiting for the buyer |
|---|---|---|
| <img src="docs/screenshots/home.png" width="220"> | <img src="docs/screenshots/charge.png" width="220"> | <img src="docs/screenshots/waiting.png" width="220"> |

| 30-second lock with the real SKR price | Sales | Settings |
|---|---|---|
| <img src="docs/screenshots/price-lock-skr.png" width="220"> | <img src="docs/screenshots/sales.png" width="220"> | <img src="docs/screenshots/settings.png" width="220"> |

With Phantom (release build 1.0.0, emulator, throwaway devnet wallet):

| Pay options with real logos | Phantom confirms the payment | Receipt (Paid) |
|---|---|---|
| <img src="docs/screenshots/phantom-pay-options.png" width="220"> | <img src="docs/screenshots/phantom-confirm.png" width="220"> | <img src="docs/screenshots/phantom-receipt.png" width="220"> |

| Owner refund in Phantom | Refunded |
|---|---|
| <img src="docs/screenshots/phantom-refund-confirm.png" width="220"> | <img src="docs/screenshots/phantom-refunded.png" width="220"> |

## Limitations

- Devnet only. The exchange leg is simulated by the treasury.
- Android only (Host Card Emulation and the widget are Android features).
- NFC tapping needs both phones to have NFC switched on. The buyer must have Till Pay installed and open on **Pay**, or Android must route the link to it.
- Charges are capped at $200 and expire after 15 minutes.
- CoinGecko Demo plan limits: about 10,000 calls a month.
