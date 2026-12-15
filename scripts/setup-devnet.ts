/**
 * Devnet setup for Till Pay. Idempotent: re-running reuses what exists.
 *
 * 1. Creates (or loads) the treasury keypair at .secrets/treasury.json (gitignored).
 * 2. Tops the treasury up with devnet SOL via airdrop.
 * 3. Creates the test mints (treasury is mint authority) with mainnet decimals.
 * 4. Mints a payout float of each test token to the treasury.
 * 5. Writes public results (addresses, amounts) to server/src/devnet-setup.ts.
 *
 * Usage: npx tsx setup-devnet.ts [--junk <mainnetMint> <symbol> <decimals> "<why>"]
 */
import { generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  lamports,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Instruction,
  type KeyPairSigner,
} from '@solana/kit'
import { getCreateAccountInstruction } from '@solana-program/system'
import {
  TOKEN_PROGRAM_ADDRESS,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getInitializeMint2Instruction,
  getMintSize,
  getMintToInstruction,
} from '@solana-program/token'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SECRET = resolve(root, '.secrets/treasury.json')
const OUT = resolve(root, 'server/src/devnet-setup.ts')
const RPC = process.env.SOLANA_RPC_URL ?? 'https://api.devnet.solana.com'
const rpc = createSolanaRpc(RPC)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Sym = 'tUSDC' | 'tSKR' | 'tBONK' | 'tJUP' | 'tJUNK'
const DECIMALS: Record<Exclude<Sym, 'tJUNK'>, number> = { tUSDC: 6, tSKR: 6, tBONK: 5, tJUP: 6 }
// About $25 each at CoinGecko prices on 2026-12-15 (SKR $0.0084, BONK $0.00000178, JUP $0.183).
const FAUCET = { tSKR: 3000, tBONK: 14_000_000, tJUP: 140, tJUNK: 1000 }
// Payout float held by the treasury, in whole tokens.
const FLOAT: Record<Sym, number> = { tUSDC: 1_000_000, tSKR: 100_000_000, tBONK: 1_000_000_000_000, tJUP: 1_000_000, tJUNK: 1_000_000 }

function loadOrCreateTreasuryBytes(): Uint8Array {
  if (existsSync(SECRET)) return Uint8Array.from(JSON.parse(readFileSync(SECRET, 'utf8')))
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const seed = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32)
  const pub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)
  const bytes = new Uint8Array([...seed, ...pub])
  mkdirSync(dirname(SECRET), { recursive: true })
  writeFileSync(SECRET, JSON.stringify([...bytes]))
  console.log('Created new treasury keypair at .secrets/treasury.json')
  return bytes
}

async function readCurrent() {
  const mod = await import(`file://${OUT.replace(/\\/g, '/')}?t=${Date.now()}`)
  return mod.DEVNET_SETUP as {
    treasury: string | null
    mints: Record<Sym, string | null>
    faucetAmounts: Record<string, number>
    junk: null | { symbol: string; name: string; mainnetMint: string; decimals: number; chosenBecause: string }
  }
}

async function send(feePayer: KeyPairSigner, ixs: Instruction[], label: string) {
  const { value: bh } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  )
  const tx = await signTransactionMessageWithSigners(msg)
  const sig = getSignatureFromTransaction(tx)
  await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: 'base64', preflightCommitment: 'confirmed' }).send()
  for (let i = 0; i < 60; i++) {
    const { value } = await rpc.getSignatureStatuses([sig]).send()
    if (value[0]?.err) throw new Error(`${label} failed: ${JSON.stringify(value[0].err)}`)
    if (value[0]?.confirmationStatus === 'confirmed' || value[0]?.confirmationStatus === 'finalized') {
      console.log(`${label}: https://explorer.solana.com/tx/${sig}?cluster=devnet`)
      return sig
    }
    await sleep(1000)
  }
  throw new Error(`${label}: not confirmed in time`)
}

async function topUp(treasury: KeyPairSigner, targetSol: number) {
  let { value: bal } = await rpc.getBalance(treasury.address, { commitment: 'confirmed' }).send()
  console.log(`Treasury ${treasury.address} has ${Number(bal) / 1e9} SOL`)
  for (const amount of [5, 2, 1]) {
    while (Number(bal) / 1e9 < targetSol) {
      try {
        const sig = await rpc.requestAirdrop(treasury.address, lamports(BigInt(amount * 1e9)), { commitment: 'confirmed' }).send()
        console.log(`Airdrop ${amount} SOL requested: ${sig}`)
        for (let i = 0; i < 30; i++) {
          await sleep(1000)
          const now = (await rpc.getBalance(treasury.address, { commitment: 'confirmed' }).send()).value
          if (now > bal) {
            bal = now
            break
          }
        }
      } catch (e) {
        console.log(`Airdrop of ${amount} SOL refused: ${(e as Error).message.split('\n')[0]}`)
        break
      }
    }
  }
  console.log(`Treasury balance now ${Number(bal) / 1e9} SOL`)
  return Number(bal) / 1e9
}

async function main() {
  const args = process.argv.slice(2)
  const treasury = await createKeyPairSignerFromBytes(loadOrCreateTreasuryBytes())
  const current = await readCurrent()
  const mints = { ...current.mints }
  let junk = current.junk

  const junkIdx = args.indexOf('--junk')
  if (junkIdx >= 0) {
    const [mainnetMint, symbol, decimals, why] = args.slice(junkIdx + 1)
    junk = { symbol, name: symbol, mainnetMint, decimals: Number(decimals), chosenBecause: why ?? '' }
    if (current.junk?.mainnetMint !== mainnetMint || current.junk?.decimals !== Number(decimals)) mints.tJUNK = null
  }

  const sol = await topUp(treasury, Number(process.env.TARGET_SOL ?? 8))
  if (sol < 0.2) {
    console.error(`\nTreasury needs devnet SOL. Send some to ${treasury.address} (https://faucet.solana.com) and re-run.`)
    process.exit(2)
  }

  const rent = await rpc.getMinimumBalanceForRentExemption(BigInt(getMintSize())).send()
  const wanted: Sym[] = ['tUSDC', 'tSKR', 'tBONK', 'tJUP', ...(junk ? (['tJUNK'] as Sym[]) : [])]
  for (const sym of wanted) {
    if (mints[sym]) {
      const info = await rpc.getAccountInfo(address(mints[sym]!), { encoding: 'base64' }).send()
      if (info.value) continue
      console.log(`${sym} mint ${mints[sym]} not found on chain; recreating`)
    }
    const decimals = sym === 'tJUNK' ? junk!.decimals : DECIMALS[sym]
    const mint = await generateKeyPairSigner()
    const ata = (await findAssociatedTokenPda({ owner: treasury.address, mint: mint.address, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0]
    await send(
      treasury,
      [
        getCreateAccountInstruction({ payer: treasury, newAccount: mint, lamports: rent, space: getMintSize(), programAddress: TOKEN_PROGRAM_ADDRESS }),
        getInitializeMint2Instruction({ mint: mint.address, decimals, mintAuthority: treasury.address, freezeAuthority: null }),
        getCreateAssociatedTokenIdempotentInstruction({ payer: treasury, ata, owner: treasury.address, mint: mint.address }),
        getMintToInstruction({ mint: mint.address, token: ata, mintAuthority: treasury, amount: BigInt(FLOAT[sym]) * 10n ** BigInt(decimals) }),
      ],
      `Create ${sym} (${decimals} decimals) and mint treasury float`,
    )
    mints[sym] = mint.address
  }

  const out = `// Written by scripts/setup-devnet.ts. Devnet mint addresses are public data.
export const DEVNET_SETUP = {
  treasury: ${JSON.stringify(treasury.address)} as string | null,
  mints: {
    tUSDC: ${JSON.stringify(mints.tUSDC)} as string | null,
    tSKR: ${JSON.stringify(mints.tSKR)} as string | null,
    tBONK: ${JSON.stringify(mints.tBONK)} as string | null,
    tJUP: ${JSON.stringify(mints.tJUP)} as string | null,
    tJUNK: ${JSON.stringify(mints.tJUNK ?? null)} as string | null,
  },
  faucetAmounts: ${JSON.stringify(FAUCET)},
  junk: ${JSON.stringify(junk)} as null | { symbol: string; name: string; mainnetMint: string; decimals: number; chosenBecause: string },
}
`
  writeFileSync(OUT, out)
  console.log(`\nWrote ${OUT}`)
  console.log(JSON.stringify({ treasury: treasury.address, mints }, null, 2))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
