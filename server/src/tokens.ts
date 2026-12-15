import { DEVNET_SETUP } from './devnet-setup.js'

/**
 * Devnet test tokens, each mapped to a real mainnet mint so CoinGecko can price it
 * and judge its liquidity. Mainnet addresses were checked against CoinGecko's own
 * coin pages (detail_platforms.solana) on 2026-12-15, not typed from memory.
 */
export type TokenSymbol = 'SOL' | 'tUSDC' | 'tSKR' | 'tBONK' | 'tJUP' | 'tJUNK'
export type PayoutChoice = 'tUSDC' | 'SOL' | 'tSKR' | 'keep'

export interface TokenInfo {
  symbol: TokenSymbol
  /** Name shown in the app. Test tokens say so. */
  name: string
  /** Real mainnet mint that CoinGecko prices. wSOL for native SOL. */
  mainnetMint: string
  /** Devnet mint, or null for native SOL. */
  devnetMint: string | null
  decimals: number
  isTest: boolean
  /** What the faucet hands out, in whole tokens. */
  faucetAmount: number
}

const MAINNET = {
  SOL: { mint: 'So11111111111111111111111111111111111111112', decimals: 9 },
  USDC: { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6 },
  SKR: { mint: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3', decimals: 6 },
  BONK: { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', decimals: 5 },
  JUP: { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', decimals: 6 },
} as const

export function getTokens(): TokenInfo[] {
  const m = DEVNET_SETUP.mints
  const tokens: TokenInfo[] = [
    {
      symbol: 'SOL',
      name: 'SOL (devnet)',
      mainnetMint: MAINNET.SOL.mint,
      devnetMint: null,
      decimals: 9,
      isTest: true,
      faucetAmount: 0.1,
    },
    {
      symbol: 'tUSDC',
      name: 'Test USDC',
      mainnetMint: MAINNET.USDC.mint,
      devnetMint: m.tUSDC,
      decimals: MAINNET.USDC.decimals,
      isTest: true,
      faucetAmount: 50,
    },
    {
      symbol: 'tSKR',
      name: 'Test SKR',
      mainnetMint: MAINNET.SKR.mint,
      devnetMint: m.tSKR,
      decimals: MAINNET.SKR.decimals,
      isTest: true,
      faucetAmount: DEVNET_SETUP.faucetAmounts.tSKR,
    },
    {
      symbol: 'tBONK',
      name: 'Test BONK',
      mainnetMint: MAINNET.BONK.mint,
      devnetMint: m.tBONK,
      decimals: MAINNET.BONK.decimals,
      isTest: true,
      faucetAmount: DEVNET_SETUP.faucetAmounts.tBONK,
    },
    {
      symbol: 'tJUP',
      name: 'Test JUP',
      mainnetMint: MAINNET.JUP.mint,
      devnetMint: m.tJUP,
      decimals: MAINNET.JUP.decimals,
      isTest: true,
      faucetAmount: DEVNET_SETUP.faucetAmounts.tJUP,
    },
  ]
  if (DEVNET_SETUP.junk) {
    tokens.push({
      symbol: 'tJUNK',
      name: `Test ${DEVNET_SETUP.junk.symbol} (thin market)`,
      mainnetMint: DEVNET_SETUP.junk.mainnetMint,
      devnetMint: m.tJUNK,
      decimals: DEVNET_SETUP.junk.decimals,
      isTest: true,
      faucetAmount: DEVNET_SETUP.faucetAmounts.tJUNK,
    })
  }
  return tokens.filter((t) => t.symbol === 'SOL' || t.devnetMint)
}

export function getToken(symbol: string): TokenInfo | undefined {
  return getTokens().find((t) => t.symbol === symbol)
}

export const PAYOUT_CHOICES: PayoutChoice[] = ['tUSDC', 'SOL', 'tSKR', 'keep']

export function isPayoutChoice(v: unknown): v is PayoutChoice {
  return typeof v === 'string' && (PAYOUT_CHOICES as string[]).includes(v)
}

export const FIAT_CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'NGN'] as const
export type FiatCurrency = (typeof FIAT_CURRENCIES)[number]
export function isFiat(v: unknown): v is FiatCurrency {
  return typeof v === 'string' && (FIAT_CURRENCIES as readonly string[]).includes(v)
}
