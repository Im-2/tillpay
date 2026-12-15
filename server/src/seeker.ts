import { getSeekerGenesisTokens, SGT_GROUP_ADDRESS } from '@solana-mobile/skr-genesis-token'
import { address, createSolanaRpc } from '@solana/kit'

/**
 * Read-only Seeker Genesis Token check on Solana MAINNET (the SGT only exists there).
 * It never signs or sends anything. Group address per Solana Mobile's docs
 * (docs.solanamobile.com/solana-mobile-stack/seeker-genesis-token) and checked on chain.
 */
export interface SeekerChecker {
  /** Mints of every SGT the wallet currently holds, or [] if none. Throws if mainnet is unreachable. */
  sgtMints(wallet: string): Promise<string[]>
}

export const SGT_GROUP = SGT_GROUP_ADDRESS as string

export function createSeekerChecker(mainnetRpcUrl: string): SeekerChecker {
  const rpc = createSolanaRpc(mainnetRpcUrl)
  return {
    async sgtMints(wallet) {
      const tokens = await getSeekerGenesisTokens(rpc, address(wallet), { abortSignal: AbortSignal.timeout(10_000) })
      return tokens.map((t) => t.mint as string)
    },
  }
}
