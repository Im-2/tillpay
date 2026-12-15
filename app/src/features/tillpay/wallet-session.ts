import { getAddressCodec, getBase64Encoder } from '@solana/kit'

/**
 * Everything that needs the wallet's address AND its signature runs inside ONE
 * wallet session with exactly one `authorize`, and nothing slow (no network
 * call) between authorize and sign.
 *
 * Why not `connect()` then `signMessages()` from the hook: `signMessages` reads
 * the auth token from React state captured at render, so called right after
 * `connect()` it still sees an empty token and authorizes a second time. Fake
 * Wallet issues a different account per fresh authorization, so it signed with a
 * different key than the address the server had challenged ("Signature did not
 * verify"); with a stale stored token it failed with "auth_token not valid for
 * signing".
 *
 * Why not authorize in one session and re-authorize with its token in a second:
 * Phantom rejects `reauthorize` ("-1/authorization request failed").
 *
 * So the server's challenge is not tied to an address and is fetched BEFORE the
 * wallet opens; the refund transaction is built before it opens too.
 */

type Identity = { name?: string; uri?: string; icon?: string }
export interface WalletSession {
  authorize(a: { chain: string; identity: Identity; auth_token?: string }): Promise<{
    accounts: { address: string }[]
    auth_token: string
  }>
  signMessages(a: { addresses: string[]; payloads: Uint8Array[] }): Promise<Uint8Array[]>
  signTransactions(a: { transactions: unknown[] }): Promise<unknown[]>
}
export interface SessionContext {
  chain: string
  identity: Identity
}
/** Runs `fn` inside one wallet session. */
export type RunSession = <T>(fn: (wallet: WalletSession) => Promise<T>) => Promise<T>

/** Adapts wallet-ui's `connectAnd` (which does not hand the callback's result back) to a RunSession. */
export function sessionRunner(connectAnd: (cb: (wallet: never) => never) => Promise<unknown>): RunSession {
  return async <T>(fn: (wallet: WalletSession) => Promise<T>) => {
    let out: { value: T } | undefined
    await connectAnd(((w: unknown) =>
      fn(w as WalletSession).then((value) => {
        out = { value }
      })) as never)
    if (!out) throw new Error('The wallet did not respond.')
    return out.value
  }
}

const base58 = getAddressCodec()
export const addressOf = (base64: string): string => base58.decode(new Uint8Array(getBase64Encoder().encode(base64)))

/** Authorize once; the account it returns is the one that signs. */
async function authorizeOnce(w: WalletSession, ctx: SessionContext) {
  const auth = await w.authorize({ chain: ctx.chain, identity: ctx.identity })
  const account = auth.accounts[0]
  if (!account) throw new Error('The wallet did not return an account.')
  return { address: addressOf(account.address), addressBase64: account.address }
}

/** Owner sign-in: authorize and sign the (already fetched, walletless) challenge in one session. */
export async function signInWithWallet(
  run: RunSession,
  ctx: SessionContext,
  message: string,
): Promise<{ address: string; payload: Uint8Array }> {
  return run(async (w) => {
    const { address, addressBase64 } = await authorizeOnce(w, ctx)
    const [sig] = await w.signMessages({ addresses: [addressBase64], payloads: [new TextEncoder().encode(message)] })
    if (!sig) throw new Error('The wallet returned no signature.')
    return { address, payload: new Uint8Array(sig) }
  })
}

/** Sign transactions the server built, refusing unless the wallet is the expected account. */
export async function signTransactionsWithWallet<T>(
  run: RunSession,
  ctx: SessionContext,
  expectedAddress: string,
  transactions: T[],
): Promise<T[]> {
  return run(async (w) => {
    const { address } = await authorizeOnce(w, ctx)
    if (address !== expectedAddress) throw new Error('Connect the shop owner wallet to refund.')
    return (await w.signTransactions({ transactions })) as T[]
  })
}
