import { createHash, randomBytes } from 'node:crypto'
import { address, getPublicKeyFromAddress, verifySignature, type SignatureBytes } from '@solana/kit'

import type { Kv } from './store.js'

export type Session =
  | { role: 'owner'; wallet: string }
  | { role: 'attendant'; shopId: string; deviceId: string }

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30
export const NONCE_TTL_SECONDS = 300
export const PAIRING_TTL_SECONDS = 600

export const randomId = (bytes = 16) => randomBytes(bytes).toString('base64url')
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export function signInMessage(wallet: string | null, nonce: string, issuedAt: string) {
  const head = 'Till Pay wants you to sign in as the owner of this shop.\n\n'
  // A walletless challenge lets the app fetch it BEFORE opening the wallet, so
  // authorize and sign can happen back to back in one wallet session.
  return `${head}${wallet ? `Wallet: ${wallet}\n` : ''}Nonce: ${nonce}\nIssued At: ${issuedAt}`
}

export async function createChallenge(kv: Kv, wallet: string | null, now: number) {
  const nonce = randomId(16)
  const issuedAt = new Date(now).toISOString()
  await kv.set(`auth:nonce:${nonce}`, { wallet }, { ex: NONCE_TTL_SECONDS })
  return { nonce, message: signInMessage(wallet, nonce, issuedAt) }
}

/**
 * Wallets return either the bare 64-byte signature or the message with the
 * signature appended. Accept both, but only if the signature verifies.
 */
export async function verifyWalletMessage(wallet: string, message: Uint8Array, payload: Uint8Array): Promise<boolean> {
  const key = await getPublicKeyFromAddress(address(wallet))
  const candidates: Uint8Array[] = []
  if (payload.length === 64) candidates.push(payload)
  if (payload.length === message.length + 64) {
    candidates.push(payload.slice(message.length))
    candidates.push(payload.slice(0, 64))
  }
  for (const sig of candidates) {
    if (await verifySignature(key, sig as SignatureBytes, message)) return true
  }
  return false
}

export async function completeSignIn(kv: Kv, opts: { wallet: string; message: string; signature: Uint8Array }) {
  const match = /\nNonce: ([A-Za-z0-9_-]+)\n/.exec(opts.message)
  if (!match) return { ok: false as const, error: 'Malformed sign-in message.' }
  // Single use: take the nonce whether or not the signature turns out valid.
  const stored = await kv.getdel<{ wallet: string | null }>(`auth:nonce:${match[1]}`)
  if (!stored) return { ok: false as const, error: 'Sign-in expired. Try again.' }
  if (stored.wallet !== null) {
    // Challenge was issued for a specific wallet: only that wallet may use it.
    if (stored.wallet !== opts.wallet) return { ok: false as const, error: 'Sign-in expired. Try again.' }
    if (!opts.message.includes(`\nWallet: ${opts.wallet}\n`)) return { ok: false as const, error: 'Wallet mismatch.' }
  } else if (opts.message.includes('\nWallet: ')) {
    return { ok: false as const, error: 'Malformed sign-in message.' }
  }
  const valid = await verifyWalletMessage(opts.wallet, new TextEncoder().encode(opts.message), opts.signature)
  if (!valid) return { ok: false as const, error: 'Signature did not verify.' }
  const token = randomId(32)
  await kv.set(`session:${hashToken(token)}`, { role: 'owner', wallet: opts.wallet } satisfies Session, {
    ex: SESSION_TTL_SECONDS,
  })
  return { ok: true as const, token }
}

export async function issueAttendantSession(kv: Kv, shopId: string, deviceId: string) {
  const token = randomId(32)
  const tokenHash = hashToken(token)
  await kv.set(`session:${tokenHash}`, { role: 'attendant', shopId, deviceId } satisfies Session, {
    ex: SESSION_TTL_SECONDS,
  })
  return { token, tokenHash }
}

export async function readSession(kv: Kv, authorization: string | undefined): Promise<Session | null> {
  if (!authorization?.startsWith('Bearer ')) return null
  const token = authorization.slice(7).trim()
  if (!token) return null
  const session = await kv.get<Session>(`session:${hashToken(token)}`)
  if (!session) return null
  if (session.role === 'attendant') {
    // A removed device loses access immediately, even if its token is still cached.
    const device = await kv.get<{ revoked?: boolean }>(`device:${session.deviceId}`)
    if (!device || device.revoked) return null
  }
  return session
}
