import { getAddressCodec, getBase64Encoder } from '@solana/kit'

/**
 * Wallet flows that need an address AND a signature, in two wallet sessions
 * that hand the auth token from the first to the second.
 *
 * Why not one `connect()` then one `signMessages()` from the hook: the hook's
 * `signMessages` reads the auth token from React state captured at render, so
 * called right after `connect()` it still sees an empty token and authorizes a
 * second time. Fake Wallet issues a different account per fresh authorization,
 * so it signed with a different key than the address the server had challenged
 * ("Signature did not verify"); with a stale stored token it failed with
 * "auth_token not valid for signing".
 *
 * Why not one session for everything: Phantom closes its session as soon as the
 * user approves the first authorization ("Cannot send in CLOSED").
 *
 * So: session 1 authorizes and returns {address, authToken}. Session 2
 * re-authorizes with THAT token (same account by definition), checks the account
 * did not change, then signs.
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

export interface WalletAuth {
  address: string
  addressBase64: string
  authToken: string
}

/** Session 1: connect and learn the account plus the token that session issued. */
export async function connectWallet(run: RunSession, ctx: SessionContext): Promise<WalletAuth> {
  return run(async (w) => {
    const auth = await w.authorize({ chain: ctx.chain, identity: ctx.identity })
    const account = auth.accounts[0]
    if (!account) throw new Error('The wallet did not return an account.')
    return { address: addressOf(account.address), addressBase64: account.address, authToken: auth.auth_token }
  })
}

/** Session 2: re-authorize with the token from session 1, refuse if the account changed, then run `fn`. */
export async function withAuthorization<T>(
  run: RunSession,
  ctx: SessionContext,
  auth: WalletAuth,
  fn: (wallet: WalletSession, addressBase64: string) => Promise<T>,
): Promise<T> {
  return run(async (w) => {
    const again = await w.authorize({ chain: ctx.chain, identity: ctx.identity, auth_token: auth.authToken })
    const account = again.accounts[0]
    if (!account) throw new Error('The wallet did not return an account.')
    if (addressOf(account.address) !== auth.address) throw new Error('The wallet switched accounts. Try again.')
    return fn(w, account.address)
  })
}

/** Owner sign-in: connect, get the server's challenge for that address, sign it with the same account. */
export async function signInWithWallet(
  run: RunSession,
  ctx: SessionContext,
  getChallenge: (address: string) => Promise<string>,
): Promise<{ address: string; message: string; payload: Uint8Array }> {
  const auth = await connectWallet(run, ctx)
  const message = await getChallenge(auth.address)
  const payload = await withAuthorization(run, ctx, auth, async (w, addressBase64) => {
    const [sig] = await w.signMessages({ addresses: [addressBase64], payloads: [new TextEncoder().encode(message)] })
    if (!sig) throw new Error('The wallet returned no signature.')
    return new Uint8Array(sig)
  })
  return { address: auth.address, message, payload }
}

/** Sign transactions the server built, refusing unless the wallet is the expected account. */
export async function signTransactionsWithWallet<T>(
  run: RunSession,
  ctx: SessionContext,
  expectedAddress: string,
  transactions: T[],
): Promise<T[]> {
  const auth = await connectWallet(run, ctx)
  if (auth.address !== expectedAddress) throw new Error('Connect the shop owner wallet to refund.')
  return withAuthorization(run, ctx, auth, async (w) => (await w.signTransactions({ transactions })) as T[])
}
