// Written by scripts/setup-devnet.ts. Devnet mint addresses are public data.
export const DEVNET_SETUP = {
  treasury: null as string | null,
  mints: {
    tUSDC: null as string | null,
    tSKR: null as string | null,
    tBONK: null as string | null,
    tJUP: null as string | null,
    tJUNK: null as string | null,
  },
  faucetAmounts: { tSKR: 0, tBONK: 0, tJUP: 0, tJUNK: 0 },
  junk: null as null | { symbol: string; name: string; mainnetMint: string; decimals: number; chosenBecause: string },
}
