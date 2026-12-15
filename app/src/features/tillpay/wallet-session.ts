import { getAddressCodec, getBase64Encoder } from '@solana/kit'

/**
 * Everything that needs the wallet's address AND its signature runs inside ONE
 * wallet session, with exactly one `authorize` call.
 *
 * Why: `useMobileWallet().connect()` and `.signMessages()` are two separate
 * sessions, and `signMessages` reads the auth token from React state. Called
 * back to back in one async function it still sees the old (empty) token, so it
 * authorizes a second time. A wallet that issues a different account per
 * authorization (Fake Wallet does) then signs with a different key than the
 * address we asked the server to challenge, and the server correctly answers
 * "Signature did not verify". On a phone with a stored token it instead failed
 * with "auth_token not valid for signing". One session removes both.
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

const base58 = getAddressCodec()
export const addressOf = (base64: string): string => base58.decode(new Uint8Array(getBase64Encoder().encode(base64)))

async function freshAuthorization(wallet: WalletSession, ctx: SessionContext) {
  // No auth_token on purpose: use only what this session itself returns.
  const auth = await wallet.authorize({ chain: ctx.chain, identity: ctx.identity })
  const account = auth.accounts[0]
  if (!account) throw new Error('The wallet did not return an account.')
  return { addressBase64: account.address, address: addressOf(account.address) }
}

/** Owner sign-in: authorize, ask the server to challenge that address, sign the challenge, all in one session. */
export async function signInInSession(
  wallet: WalletSession,
  ctx: SessionContext,
  getChallenge: (address: string) => Promise<string>,
): Promise<{ address: string; message: string; payload: Uint8Array }> {
  const { address, addressBase64 } = await freshAuthorization(wallet, ctx)
  const message = await getChallenge(address)
  const [payload] = await wallet.signMessages({ addresses: [addressBase64], payloads: [new TextEncoder().encode(message)] })
  if (!payload) throw new Error('The wallet returned no signature.')
  return { address, message, payload: new Uint8Array(payload) }
}

/** Sign transactions the server built, refusing unless the wallet is the expected account. */
export async function signTransactionsInSession<T>(
  wallet: WalletSession,
  ctx: SessionContext,
  expectedAddress: string,
  transactions: T[],
): Promise<T[]> {
  const { address } = await freshAuthorization(wallet, ctx)
  if (address !== expectedAddress) throw new Error('Connect the shop owner wallet to refund.')
  return (await wallet.signTransactions({ transactions })) as T[]
}
