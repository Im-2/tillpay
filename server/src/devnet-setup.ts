// Written by scripts/setup-devnet.ts. Devnet mint addresses are public data.
export const DEVNET_SETUP = {
  treasury: "82UveeBmK8pncfqZY2F6YcT7AiGRF9zKcdT245ygZyTZ" as string | null,
  mints: {
    tUSDC: "B4ysvFioeRAD9h2DpJkn1wwgpHLMN9cDVJkNa3s5mLQg" as string | null,
    tSKR: "DMfczGcVNPxwmLAB7JxcRKKvdXHdvGuQqnibJj1w4FyU" as string | null,
    tBONK: "6jcD1cQ96FXN13TtAMYcFW41RWQFgi6o57oFCAZZ5KUp" as string | null,
    tJUP: "E2tcK6ADyK8Kgo5deYV1Hb3cDJArgZVR3Nkfs6av85TM" as string | null,
    tJUNK: null as string | null,
  },
  faucetAmounts: {"tSKR":3000,"tBONK":14000000,"tJUP":140,"tJUNK":1000},
  junk: null as null | { symbol: string; name: string; mainnetMint: string; decimals: number; chosenBecause: string },
}
