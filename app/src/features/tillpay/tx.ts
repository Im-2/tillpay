import { getBase64Decoder, getBase64Encoder, getTransactionDecoder, getTransactionEncoder, type Transaction } from '@solana/kit'
import type { useMobileWallet } from '@wallet-ui/react-native-kit'
import { signTransactionsInSession, type SessionContext, type WalletSession } from './wallet-session'

/**
 * Has the wallet sign exactly the transaction the server built (sign only, the
 * server sends it). Returns the signed transaction as base64 wire bytes.
 */
export async function signServerTransaction(
  signTransactions: ReturnType<typeof useMobileWallet>['signTransactions'],
  base64: string,
): Promise<string> {
  const tx = getTransactionDecoder().decode(new Uint8Array(getBase64Encoder().encode(base64))) as Transaction
  const signed = await signTransactions(tx as never)
  return getBase64Decoder().decode(new Uint8Array(getTransactionEncoder().encode(signed as Transaction)))
}

export const toBase64 = (bytes: Uint8Array) => getBase64Decoder().decode(bytes)

export function isUserCancel(e: unknown) {
  const m = String((e as Error)?.message ?? e)
  return /cancel|declin|reject|dismiss/i.test(m)
}

/** Like signServerTransaction, but authorizes and signs in one wallet session and checks the account. */
export async function signServerTransactionInSession(
  wallet: WalletSession,
  ctx: SessionContext,
  expectedAddress: string,
  base64: string,
): Promise<string> {
  const tx = getTransactionDecoder().decode(new Uint8Array(getBase64Encoder().encode(base64))) as Transaction
  const [signed] = await signTransactionsInSession(wallet, ctx, expectedAddress, [tx])
  return getBase64Decoder().decode(new Uint8Array(getTransactionEncoder().encode(signed as Transaction)))
}
