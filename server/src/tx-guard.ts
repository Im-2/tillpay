import { getCompiledTransactionMessageDecoder } from '@solana/kit'

const COMPUTE_BUDGET = 'ComputeBudget111111111111111111111111111111'
/** The treasury pays the fee, so wallet-added priority fees are capped. */
const MAX_UNITS = 1_400_000
const MAX_MICRO_LAMPORTS_PER_UNIT = 1_000_000n

type Ix = { program: string; accounts: string[]; data: Uint8Array }

function resolve(messageBytes: Uint8Array) {
  const m = getCompiledTransactionMessageDecoder().decode(messageBytes) as any
  const keys: string[] = m.staticAccounts.map((a: unknown) => String(a))
  const ixs: Ix[] = m.instructions.map((i: any) => ({
    program: keys[i.programAddressIndex],
    accounts: (i.accountIndices ?? []).map((n: number) => keys[n]),
    data: i.data ?? new Uint8Array(),
  }))
  return { keys, ixs, feePayer: keys[0], lifetime: String(m.lifetimeToken), numSigners: m.header.numSignerAccounts as number }
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i])

function allowedComputeBudget(ix: Ix): boolean {
  if (ix.program !== COMPUTE_BUDGET || ix.accounts.length !== 0) return false
  const dv = new DataView(ix.data.buffer, ix.data.byteOffset, ix.data.byteLength)
  if (ix.data[0] === 2 && ix.data.length === 5) return dv.getUint32(1, true) <= MAX_UNITS // set compute unit limit
  if (ix.data[0] === 3 && ix.data.length === 9) return dv.getBigUint64(1, true) <= MAX_MICRO_LAMPORTS_PER_UNIT // set compute unit price
  return false
}

/**
 * Wallets such as Phantom prepend compute-budget instructions before signing.
 * Accept the signed message only if it is the built message plus at most those
 * (capped) instructions: same fee payer, same blockhash, same signers, and every
 * original instruction unchanged and in order. Anything else is refused.
 */
export function isBuiltMessageWithComputeBudget(signedBytes: Uint8Array, builtBytes: Uint8Array): boolean {
  try {
    const signed = resolve(signedBytes)
    const built = resolve(builtBytes)
    if (signed.feePayer !== built.feePayer || signed.lifetime !== built.lifetime || signed.numSigners !== built.numSigners) return false
    const extra = signed.ixs.length - built.ixs.length
    if (extra < 0 || extra > 2) return false
    const added = signed.ixs.slice(0, extra)
    const rest = signed.ixs.slice(extra)
    if (!added.every(allowedComputeBudget)) return false
    if (new Set(added.map((i) => i.data[0])).size !== added.length) return false
    return rest.every((ix, n) => {
      const b = built.ixs[n]
      return ix.program === b.program && ix.accounts.length === b.accounts.length && ix.accounts.every((a, k) => a === b.accounts[k]) && sameBytes(ix.data, b.data)
    })
  } catch {
    return false
  }
}
