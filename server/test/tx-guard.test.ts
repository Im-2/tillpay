import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  generateKeyPairSigner,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Instruction,
} from '@solana/kit'
import { describe, expect, it } from 'vitest'

import { isBuiltMessageWithComputeBudget, sendFailureCode, sendFailureMessage } from '../src/tx-guard.js'

const CB = address('ComputeBudget111111111111111111111111111111')
const MEMO = address('Memo4c2pN8afCj432Lb7RMVKi9PbQnnW7ewFFaV3oAH')
const BLOCKHASH = { blockhash: '4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi' as never, lastValidBlockHeight: 100n }

const limit = (n: number): Instruction => {
  const d = new Uint8Array(5)
  d[0] = 2
  new DataView(d.buffer).setUint32(1, n, true)
  return { programAddress: CB, data: d }
}
const price = (n: bigint): Instruction => {
  const d = new Uint8Array(9)
  d[0] = 3
  new DataView(d.buffer).setBigUint64(1, n, true)
  return { programAddress: CB, data: d }
}

async function build(feePayerSeed: Awaited<ReturnType<typeof generateKeyPairSigner>>, ixs: Instruction[]) {
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(feePayerSeed.address, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(BLOCKHASH, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  )
  return new Uint8Array(compileTransaction(msg).messageBytes)
}

describe('isBuiltMessageWithComputeBudget (wallet-added priority fee, e.g. Phantom)', async () => {
  const payer = await generateKeyPairSigner()
  const memo = (t: string): Instruction => ({ programAddress: MEMO, data: new TextEncoder().encode(t) })
  const built = await build(payer, [memo('till pay ref')])

  it('accepts the built message plus a compute-unit limit and price', async () => {
    expect(isBuiltMessageWithComputeBudget(await build(payer, [limit(200_000), price(5_000n), memo('till pay ref')]), built)).toBe(true)
  })
  it('accepts just one compute-budget instruction', async () => {
    expect(isBuiltMessageWithComputeBudget(await build(payer, [price(1n), memo('till pay ref')]), built)).toBe(true)
  })
  it('refuses a priority fee above the cap (the treasury pays the fee)', async () => {
    expect(isBuiltMessageWithComputeBudget(await build(payer, [price(50_000_000n), memo('till pay ref')]), built)).toBe(false)
  })
  it('refuses an enormous compute-unit limit', async () => {
    expect(isBuiltMessageWithComputeBudget(await build(payer, [limit(5_000_000), memo('till pay ref')]), built)).toBe(false)
  })
  it('refuses a changed original instruction', async () => {
    expect(isBuiltMessageWithComputeBudget(await build(payer, [limit(200_000), memo('different')]), built)).toBe(false)
  })
  it('refuses an extra instruction from any other program', async () => {
    expect(isBuiltMessageWithComputeBudget(await build(payer, [memo('sneaky'), memo('till pay ref')]), built)).toBe(false)
  })
  it('refuses two limits (duplicate compute-budget kind)', async () => {
    expect(isBuiltMessageWithComputeBudget(await build(payer, [limit(1), limit(2), memo('till pay ref')]), built)).toBe(false)
  })
  it('refuses a different fee payer', async () => {
    const other = await generateKeyPairSigner()
    expect(isBuiltMessageWithComputeBudget(await build(other, [limit(1), memo('till pay ref')]), built)).toBe(false)
  })
  it('refuses removing an original instruction', async () => {
    expect(isBuiltMessageWithComputeBudget(await build(payer, [limit(1)]), built)).toBe(false)
  })
})

describe('send failure wording', () => {
  const expired = new Error('Solana error #-32002; Decode this error by running `npx @solana/errors decode -- -32002 ...`')
  it('explains an expired blockhash in words', () => {
    expect(sendFailureCode(expired)).toBe('tx_expired')
    expect(sendFailureMessage('refund', expired)).toMatch(/took too long to approve/)
    expect(sendFailureMessage('refund', expired)).not.toMatch(/-32002/)
  })
  it('keeps other errors short and labelled', () => {
    expect(sendFailureCode(new Error('insufficient funds'))).toBe('send_failed')
    expect(sendFailureMessage('payment', new Error('insufficient funds'))).toBe('The payment did not go through: insufficient funds')
  })
})
