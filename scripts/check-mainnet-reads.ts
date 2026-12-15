/**
 * Read-only mainnet checks used by the SKR panel and the Seeker badge. Moves no funds.
 *   cd server && npx tsx ../scripts/check-mainnet-reads.ts [wallet]
 * With no argument it checks the SGT holder named in Solana Mobile's docs example, then a random empty wallet.
 */
import { readFileSync } from 'node:fs'
import { createCoinGecko } from '../server/src/coingecko.js'
import { createSeekerChecker, SGT_GROUP } from '../server/src/seeker.js'
import { createMemoryKv } from '../server/src/store.js'

const env = readFileSync(new URL('../server/.env.local', import.meta.url), 'utf8')
const key = (env.match(/^COINGECKO_API_KEY=(.*)$/m)?.[1] ?? '').trim().replace(/^(["'])(.*)\1$/, '$2')
const cg = createCoinGecko({ apiKey: key, kv: createMemoryKv() })
const SKR = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'

console.log('SGT group:', SGT_GROUP)
const [price, pools] = await Promise.all([cg.tokenPricesUsd([SKR]), cg.pools(SKR)])
console.log('SKR price (CoinGecko, mainnet):', price[SKR], 'liquidity USD:', Math.round(pools.totalLiquidityUsd), 'pools:', pools.poolCount)
const rpc = process.env.SOLANA_MAINNET_RPC_URL ?? 'https://api.mainnet-beta.solana.com'
const seeker = createSeekerChecker(rpc)
const wallet = process.argv[2]
if (wallet) console.log(wallet, '->', (await seeker.sgtMints(wallet)).length, 'SGT')
