import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createKeyPairSignerFromBytes,
  createNoopSigner,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getPublicKeyFromAddress,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  verifySignature,
  type Address,
  type Blockhash,
  type Instruction,
  type KeyPairSigner,
  type SignatureBytes,
  type Transaction,
  type TransactionSigner,
} from '@solana/kit'
import { getAddMemoInstruction } from '@solana-program/memo'
import { getTransferSolInstruction } from '@solana-program/system'
import {
  TOKEN_PROGRAM_ADDRESS,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getMintToInstruction,
  getTransferCheckedInstruction,
} from '@solana-program/token'

import type { TokenInfo } from './tokens.js'

export type Lifetime = { blockhash: Blockhash; lastValidBlockHeight: bigint }

/** A balance change seen on chain for one owner and one mint (null mint = SOL lamports). */
export interface BalanceDelta {
  owner: string
  mint: string | null
  delta: bigint
}

export interface ConfirmedTx {
  signature: string
  /** Null when the transaction succeeded. */
  err: unknown
  deltas: BalanceDelta[]
  memos: string[]
}

/** Everything the server needs from a Solana cluster. Swappable in tests. */
export interface Chain {
  latestLifetime(): Promise<Lifetime>
  /** Sends a fully signed transaction and waits for `confirmed`. Throws on failure or timeout. */
  sendAndConfirm(tx: Transaction, lifetime: Lifetime): Promise<string>
  getConfirmedTx(signature: string): Promise<ConfirmedTx | null>
  /** Raw balances (base units) for the given owner, keyed by mint; SOL under 'SOL'. */
  balances(owner: string): Promise<Record<string, bigint>>
}

export async function loadTreasury(secret: string | undefined): Promise<KeyPairSigner> {
  if (!secret) throw new Error('TREASURY_SECRET_KEY is not set.')
  const bytes = Uint8Array.from(JSON.parse(secret) as number[])
  if (bytes.length !== 64) throw new Error('TREASURY_SECRET_KEY must be a JSON array of 64 numbers.')
  return createKeyPairSignerFromBytes(bytes)
}

async function ata(owner: Address, mint: Address) {
  const [pda] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS })
  return pda
}

/** Appends a read-only reference account to an instruction (Solana Pay style). */
function withReference(ix: Instruction, reference: Address): Instruction {
  return { ...ix, accounts: [...(ix.accounts ?? []), { address: reference, role: AccountRole.READONLY }] }
}

/** Instructions that move `amount` of `token` from `from` to `to`, creating the destination account if needed. */
export async function transferInstructions(opts: {
  token: TokenInfo
  from: TransactionSigner
  to: Address
  amount: bigint
  rentPayer: TransactionSigner
  reference?: Address
}): Promise<Instruction[]> {
  const { token, from, to, amount, rentPayer, reference } = opts
  if (token.devnetMint === null) {
    const ix = getTransferSolInstruction({ source: from, destination: to, amount })
    return [reference ? withReference(ix, reference) : ix]
  }
  const mint = address(token.devnetMint)
  const destination = await ata(to, mint)
  const createDest = getCreateAssociatedTokenIdempotentInstruction({ payer: rentPayer, ata: destination, owner: to, mint })
  const ix = getTransferCheckedInstruction({
    source: await ata(from.address, mint),
    mint,
    destination,
    authority: from,
    amount,
    decimals: token.decimals,
  })
  return [createDest, reference ? withReference(ix, reference) : ix]
}

export function compileWithFeePayer(feePayer: TransactionSigner, lifetime: Lifetime, instructions: Instruction[]) {
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(lifetime, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  )
  return compileTransaction(message)
}

/**
 * The payment transaction. Exchange form: buyer pays `inToken` to the treasury and
 * the treasury pays `payout` to the seller, in one transaction. Direct form
 * (payout null): buyer pays the seller.
 */
export async function buildPaymentTransaction(opts: {
  treasury: KeyPairSigner
  buyer: Address
  seller: Address
  inToken: TokenInfo
  inAmount: bigint
  payout: { token: TokenInfo; amount: bigint } | null
  reference: Address
  memo: string
  lifetime: Lifetime
}): Promise<Transaction> {
  const { treasury, buyer, seller, inToken, inAmount, payout, reference, memo, lifetime } = opts
  const buyerSigner = createNoopSigner(buyer)
  const ixs: Instruction[] = []
  if (payout === null) {
    ixs.push(...(await transferInstructions({ token: inToken, from: buyerSigner, to: seller, amount: inAmount, rentPayer: treasury, reference })))
  } else {
    ixs.push(
      ...(await transferInstructions({ token: inToken, from: buyerSigner, to: treasury.address, amount: inAmount, rentPayer: treasury, reference })),
    )
    ixs.push(...(await transferInstructions({ token: payout.token, from: treasury, to: seller, amount: payout.amount, rentPayer: treasury })))
  }
  ixs.push(getAddMemoInstruction({ memo }))
  return compileWithFeePayer(treasury, lifetime, ixs)
}

/** Refund: the seller sends `amount` of `token` back to the original payer. Treasury pays the fee. */
export async function buildRefundTransaction(opts: {
  treasury: KeyPairSigner
  seller: Address
  payer: Address
  token: TokenInfo
  amount: bigint
  memo: string
  lifetime: Lifetime
}): Promise<Transaction> {
  const ixs = await transferInstructions({
    token: opts.token,
    from: createNoopSigner(opts.seller),
    to: opts.payer,
    amount: opts.amount,
    rentPayer: opts.treasury,
  })
  ixs.push(getAddMemoInstruction({ memo: opts.memo }))
  return compileWithFeePayer(opts.treasury, opts.lifetime, ixs)
}

/** Faucet: SOL plus every test token, minted by the treasury (the mint authority). */
export async function buildFaucetTransaction(opts: {
  treasury: KeyPairSigner
  to: Address
  tokens: TokenInfo[]
  lifetime: Lifetime
}): Promise<Transaction> {
  const { treasury, to, tokens, lifetime } = opts
  const ixs: Instruction[] = []
  for (const t of tokens) {
    const amount = toBaseUnits(t.faucetAmount, t.decimals)
    if (amount <= 0n) continue
    if (t.devnetMint === null) {
      ixs.push(getTransferSolInstruction({ source: treasury, destination: to, amount }))
      continue
    }
    const mint = address(t.devnetMint)
    const dest = await ata(to, mint)
    ixs.push(getCreateAssociatedTokenIdempotentInstruction({ payer: treasury, ata: dest, owner: to, mint }))
    ixs.push(getMintToInstruction({ mint, token: dest, mintAuthority: treasury, amount }))
  }
  ixs.push(getAddMemoInstruction({ memo: 'Till Pay test money (devnet)' }))
  return compileWithFeePayer(treasury, lifetime, ixs)
}

export function toBaseUnits(amount: number, decimals: number): bigint {
  // Through a fixed-point string so 0.1 SOL is exactly 100000000 lamports.
  const [whole, frac = ''] = amount.toFixed(decimals).split('.')
  return BigInt(whole + frac.padEnd(decimals, '0'))
}

export function fromBaseUnits(amount: bigint, decimals: number): number {
  return Number(amount) / 10 ** decimals
}

export function bytesEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

export async function hasValidSignature(tx: Transaction, signer: string): Promise<boolean> {
  const sig = tx.signatures[signer as Address]
  if (!sig) return false
  try {
    const key = await getPublicKeyFromAddress(address(signer))
    return await verifySignature(key, sig as SignatureBytes, tx.messageBytes)
  } catch {
    return false
  }
}

export { getBase64EncodedWireTransaction, getSignatureFromTransaction }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function createRpcChain(rpcUrl: string): Chain {
  const rpc = createSolanaRpc(rpcUrl)
  return {
    async latestLifetime() {
      const { value } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
      return value
    },

    async sendAndConfirm(tx, lifetime) {
      const signature = getSignatureFromTransaction(tx)
      await rpc
        .sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: 'base64', preflightCommitment: 'confirmed' })
        .send()
      const deadline = Date.now() + 75_000
      while (Date.now() < deadline) {
        const { value } = await rpc.getSignatureStatuses([signature]).send()
        const status = value[0]
        if (status) {
          if (status.err) throw new Error(`Transaction failed: ${JSON.stringify(status.err, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))}`)
          if (status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized') return signature
        } else {
          const height = await rpc.getBlockHeight({ commitment: 'confirmed' }).send()
          if (height > lifetime.lastValidBlockHeight) throw new Error('Transaction expired before it landed.')
        }
        await sleep(800)
      }
      throw new Error('Timed out waiting for confirmation.')
    },

    async getConfirmedTx(signature) {
      // jsonParsed result types are large; read only the fields we check.
      const res = (await rpc
        .getTransaction(signature as never, {
          commitment: 'confirmed',
          encoding: 'jsonParsed',
          maxSupportedTransactionVersion: 0,
        })
        .send()) as unknown as null | {
        meta: {
          err: unknown
          preBalances: bigint[]
          postBalances: bigint[]
          preTokenBalances: { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string } }[]
          postTokenBalances: { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string } }[]
          logMessages?: string[]
        } | null
        transaction: {
          message: {
            accountKeys: { pubkey: string }[]
            instructions: { program?: string; parsed?: unknown }[]
          }
        }
      }
      if (!res || !res.meta) return null
      const keys = res.transaction.message.accountKeys.map((k) => k.pubkey)
      const deltas: BalanceDelta[] = []
      res.meta.preBalances.forEach((pre, i) => {
        const d = BigInt(res.meta!.postBalances[i]) - BigInt(pre)
        if (d !== 0n) deltas.push({ owner: keys[i], mint: null, delta: d })
      })
      const tokenMap = new Map<string, bigint>()
      for (const b of res.meta.preTokenBalances ?? []) {
        if (!b.owner) continue
        const k = `${b.owner}|${b.mint}`
        tokenMap.set(k, (tokenMap.get(k) ?? 0n) - BigInt(b.uiTokenAmount.amount))
      }
      for (const b of res.meta.postTokenBalances ?? []) {
        if (!b.owner) continue
        const k = `${b.owner}|${b.mint}`
        tokenMap.set(k, (tokenMap.get(k) ?? 0n) + BigInt(b.uiTokenAmount.amount))
      }
      for (const [k, d] of tokenMap) {
        if (d === 0n) continue
        const [owner, mint] = k.split('|')
        deltas.push({ owner, mint, delta: d })
      }
      const memos = res.transaction.message.instructions
        .filter((i) => i.program === 'spl-memo' && typeof i.parsed === 'string')
        .map((i) => i.parsed as string)
      return { signature, err: res.meta.err, deltas, memos }
    },

    async balances(owner) {
      const out: Record<string, bigint> = {}
      const { value: lamports } = await rpc.getBalance(address(owner), { commitment: 'confirmed' }).send()
      out['SOL'] = lamports
      const { value } = await rpc
        .getTokenAccountsByOwner(address(owner), { programId: TOKEN_PROGRAM_ADDRESS }, { encoding: 'jsonParsed', commitment: 'confirmed' })
        .send()
      for (const acc of value) {
        const info = (acc.account.data as unknown as { parsed: { info: { mint: string; tokenAmount: { amount: string } } } }).parsed.info
        out[info.mint] = (out[info.mint] ?? 0n) + BigInt(info.tokenAmount.amount)
      }
      return out
    },
  }
}
