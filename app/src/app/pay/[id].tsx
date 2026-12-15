import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useLocalSearchParams } from 'expo-router'
import * as Haptics from 'expo-haptics'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'

import { api, ApiError, type ChargeStatus, type QuoteResponse, type TokenOption } from '@/features/tillpay/api'
import { isUserCancel, signServerTransactionInSession } from '@/features/tillpay/tx'
import { sessionRunner } from '@/features/tillpay/wallet-session'
import { useSeekerOwner, useSkrMarket } from '@/features/tillpay/skr'
import { T } from '@/features/tillpay/theme'
import {
  Button,
  Card,
  CoinGeckoAttribution,
  ErrorText,
  FadeIn,
  IconBadge,
  Muted,
  Press,
  Screen,
  StatusChip,
  TestBadge,
  TokenAvatar,
  formatFiat,
  formatToken,
  formatUsd,
} from '@/features/tillpay/ui'

export default function PayCharge() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const wallet = useMobileWallet()
  const buyer = wallet.account?.address
  const [charge, setCharge] = useState<ChargeStatus | null>(null)
  const [options, setOptions] = useState<TokenOption[] | null>(null)
  const [usd, setUsd] = useState<number | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [faucet, setFaucet] = useState<{ busy: boolean; msg: string | null }>({ busy: false, msg: null })
  const [quote, setQuote] = useState<QuoteResponse | null>(null)
  const [quoting, setQuoting] = useState<string | null>(null)
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const seeker = useSeekerOwner(buyer)

  const load = useCallback(async () => {
    try {
      const c = await api<ChargeStatus>(`/charges/${id}`, { auth: false })
      setLoadError(null)
      setCharge(c)
      if (c.status === 'open' && buyer) {
        const o = await api<{ options: TokenOption[]; usdAmount: number | null }>(`/charges/${id}/options?buyer=${buyer}`, { auth: false })
        setOptions(o.options)
        setUsd(o.usdAmount)
      }
    } catch (e) {
      setLoadError(e instanceof ApiError ? e.message : 'Could not load this payment.')
    }
  }, [id, buyer])

  useEffect(() => {
    // load() awaits the network before any setState, so this does not cascade.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  async function getTestMoney() {
    if (!buyer) return
    setFaucet({ busy: true, msg: null })
    try {
      await api('/faucet', { body: { wallet: buyer }, auth: false })
      setFaucet({ busy: false, msg: 'Test money sent. Balances updated.' })
      await load()
    } catch (e) {
      setFaucet({ busy: false, msg: e instanceof ApiError ? e.message : 'Could not send test money.' })
    }
  }

  async function choose(o: TokenOption) {
    if (!buyer) return
    setError(null)
    setQuoting(o.symbol)
    try {
      const q = await api<QuoteResponse>('/quotes', { body: { chargeId: id, buyer, token: o.symbol }, auth: false })
      setQuote(q)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not get a price.')
    } finally {
      setQuoting(null)
    }
  }

  async function pay() {
    if (!quote) return
    setPaying(true)
    setError(null)
    try {
      if (!buyer) throw new Error('Connect your wallet first.')
      const signed = await signServerTransactionInSession(sessionRunner(wallet.connectAnd as never), wallet, buyer, quote.transaction)
      await api(`/quotes/${quote.quoteId}/submit`, { body: { transaction: signed }, auth: false })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setDone(true)
    } catch (e) {
      if (isUserCancel(e)) setError('You cancelled in your wallet. Nothing was paid.')
      else setError(e instanceof ApiError ? e.message : `Payment failed: ${(e as Error).message}`)
      if (e instanceof ApiError && (e.code === 'quote_expired' || e.code === 'quote_used')) setQuote(null)
    } finally {
      setPaying(false)
    }
  }

  if (done && charge && quote) {
    return (
      <Screen scroll={false} bg={T.mint} style={{ justifyContent: 'center' }}>
        <FadeIn>
          <View style={st.paidCard}>
            <IconBadge name="checkmark" size={72} color={T.green} />
            <Text style={st.paidWord}>Paid</Text>
            <Text style={st.amount}>{formatFiat(charge.fiatAmount, charge.currency)}</Text>
            <Muted style={{ textAlign: 'center' }}>
              {formatToken(quote.pay.amount)} {quote.pay.symbol} to {charge.shopName}. The seller’s phone confirms it too.
            </Muted>
          </View>
        </FadeIn>
        <Button label="Done" onPress={() => router.dismissTo('/pay')} style={{ marginTop: 24 }} />
      </Screen>
    )
  }

  return (
    <Screen>
      <View style={st.topRow}>
        <Press onPress={() => router.back()} label="Close" innerStyle={st.round}>
          <Ionicons name="close" size={24} color={T.ink} />
        </Press>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          {seeker === 'yes' && <StatusChip tone="info" icon="phone-portrait" label="Seeker owner" />}
          <StatusChip tone="plain" label="Solana devnet" />
        </View>
      </View>

      {!charge && !loadError && <ActivityIndicator color={T.blue} style={{ marginTop: 40 }} />}
      <ErrorText>{loadError}</ErrorText>

      {charge && (
        <FadeIn style={{ alignItems: 'center', gap: 2 }}>
          <Muted>{charge.shopName}</Muted>
          <Text style={st.amount} adjustsFontSizeToFit numberOfLines={1}>
            {formatFiat(charge.fiatAmount, charge.currency)}
          </Text>
          <Muted>
            {charge.currency}
            {usd && charge.currency !== 'USD' ? ` · about ${formatUsd(usd)}` : ''}
          </Muted>
        </FadeIn>
      )}

      {charge && charge.status !== 'open' && (
        <Card>
          <IconBadge name={charge.status === 'paid' ? 'checkmark' : 'time'} color={charge.status === 'paid' ? T.green : T.sub} />
          <Text style={st.cardTitle}>{charge.status === 'paid' ? 'Already paid' : `This payment is ${charge.status}`}</Text>
          <Muted>Ask the seller to start a new charge.</Muted>
        </Card>
      )}

      {charge?.status === 'open' && !buyer && (
        <Card>
          <IconBadge name="wallet" />
          <Text style={st.cardTitle}>Connect your wallet to pay</Text>
          <Button label="Connect wallet" onPress={() => void wallet.connect().catch((e) => setError(isUserCancel(e) ? null : String(e?.message ?? e)))} />
        </Card>
      )}

      {charge?.status === 'open' && buyer && quote && (
        <PriceLock quote={quote} paying={paying} onPay={pay} onExpired={() => setQuote(null)} onBack={() => setQuote(null)} />
      )}

      {charge?.status === 'open' && buyer && !quote && (
        <>
          <View style={st.rowBetween}>
            <Text style={st.section}>Pay with</Text>
            <Press onPress={() => void load()} label="Refresh prices" innerStyle={st.round}>
              <Ionicons name="refresh" size={20} color={T.ink} />
            </Press>
          </View>
          {!options && <ActivityIndicator color={T.blue} />}
          {options?.map((o) => <TokenRow key={o.symbol} o={o} busy={quoting === o.symbol} onPress={() => void choose(o)} />)}
          <CoinGeckoAttribution />
          <Card>
            <IconBadge name="gift" color={T.purple} />
            <Muted>New here? Get free devnet test tokens to try a payment.</Muted>
            <Button label="Get test money" kind="secondary" loading={faucet.busy} onPress={() => void getTestMoney()} />
            {faucet.msg && <Muted>{faucet.msg}</Muted>}
          </Card>
        </>
      )}
      {error && (
        <View style={st.refusedCard}>
          <Text style={st.refusedTitle}>Refused</Text>
          <Text style={st.refusedText}>{error}</Text>
        </View>
      )}
    </Screen>
  )
}

function TokenRow({ o, busy, onPress }: { o: TokenOption; busy: boolean; onPress: () => void }) {
  const usable = o.accepted && o.covers
  return (
    <Press
      onPress={onPress}
      disabled={!usable || busy}
      label={`${o.symbol}${usable ? '' : ', not available'}`}
      innerStyle={[st.token, !usable && { opacity: 0.6 }]}
    >
      <TokenAvatar symbol={o.symbol} />
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={st.tokenSym}>{o.symbol}</Text>
          {o.isTest && <TestBadge />}
        </View>
        {o.required ? (
          <Text style={st.tokenNeeds}>
            {formatToken(o.required)} {o.symbol}
          </Text>
        ) : null}
        <Muted style={{ fontSize: 13 }}>
          You have {formatToken(o.balance)}
          {o.priceUsd ? ` · 1 ${o.symbol} = ${formatUsd(o.priceUsd)}` : ''}
        </Muted>
        {!o.accepted && o.reason && <StatusChip tone="bad" icon="shield" label={o.reason} />}
        {o.accepted && !o.covers && <StatusChip tone="warn" label="Not enough to cover the bill" />}
      </View>
      {busy ? <ActivityIndicator color={T.blue} /> : usable ? <Ionicons name="chevron-forward" size={22} color={T.blue} /> : null}
    </Press>
  )
}

const RING = 168

/** The 30-second price lock: the price shown is the price paid, or nothing is paid. */
function PriceLock({
  quote,
  paying,
  onPay,
  onExpired,
  onBack,
}: {
  quote: QuoteResponse
  paying: boolean
  onPay: () => void
  onExpired: () => void
  onBack: () => void
}) {
  const [left, setLeft] = useState(() => Math.min(30, Math.max(0, Math.ceil((quote.expiresAt - Date.now()) / 1000))))
  const isSkr = quote.pay.symbol === 'tSKR'
  const skr = useSkrMarket(isSkr)
  useEffect(() => {
    const t = setInterval(() => {
      const s = Math.min(30, Math.max(0, Math.ceil((quote.expiresAt - Date.now()) / 1000)))
      setLeft(s)
      if (s === 0 && !paying) onExpired()
    }, 250)
    return () => clearInterval(t)
  }, [quote.expiresAt, paying, onExpired])
  const pct = Math.min(1, left / 30)
  const r = (RING - 14) / 2
  const circ = 2 * Math.PI * r
  return (
    <Card style={{ gap: 16, alignItems: 'center' }}>
      <View style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={`Price locked for ${left} seconds`}>
        <Svg width={RING} height={RING} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={T.blueTint} strokeWidth={10} fill="none" />
          <Circle
            cx={RING / 2}
            cy={RING / 2}
            r={r}
            stroke={T.blue}
            strokeWidth={10}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${circ} ${circ}`}
            strokeDashoffset={circ * (1 - pct)}
          />
        </Svg>
        <Text style={st.countdown}>{left}</Text>
        <Muted style={{ fontSize: 13 }}>seconds</Muted>
      </View>
      <Text style={st.lockTitle}>Price locked</Text>
      <Text style={st.payLine}>
        {formatToken(quote.pay.amount)} {quote.pay.symbol}
      </Text>
      <Muted style={{ textAlign: 'center' }}>
        1 {quote.pay.symbol} = {formatUsd(quote.pay.priceUsd)} · worth {formatUsd(quote.usdAmount)}
        {'\n'}seller receives {formatToken(quote.sellerGets.amount)} {quote.sellerGets.symbol}
      </Muted>
      {isSkr && <SkrPanel state={skr} />}
      <CoinGeckoAttribution />
      <Button label={paying ? 'Approve in your wallet…' : 'Approve'} onPress={onPay} loading={paying} disabled={left === 0} style={{ alignSelf: 'stretch' }} />
      <Button label="Choose another token" kind="ghost" onPress={onBack} disabled={paying} style={{ alignSelf: 'stretch' }} />
    </Card>
  )
}

/** Real mainnet SKR numbers, clearly separate from the devnet test payment. */
function SkrPanel({ state }: { state: ReturnType<typeof useSkrMarket> }) {
  return (
    <View style={st.skr}>
      <StatusChip tone="info" icon="globe" label="Real SKR price · mainnet" />
      {state.status === 'loading' && <Muted>Loading real SKR market data…</Muted>}
      {state.status === 'unavailable' && <Muted>Real SKR market data is unavailable right now. Your test payment is not affected.</Muted>}
      {state.status === 'ready' && (
        <>
          <Text style={st.skrLine}>
            1 SKR = <Text style={{ fontWeight: '800' }}>{formatUsd(state.data.priceUsd)}</Text>
          </Text>
          <Text style={st.skrLine}>
            Liquidity <Text style={{ fontWeight: '800' }}>{formatUsd(state.data.liquidityUsd)}</Text> across {state.data.poolCount} pools
          </Text>
          <Muted style={{ fontSize: 12 }}>
            From CoinGecko, mainnet mint {state.data.mint.slice(0, 4)}…{state.data.mint.slice(-4)}. You are paying test SKR on Solana devnet; no real funds move.
          </Muted>
        </>
      )}
    </View>
  )
}

const st = StyleSheet.create({
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: T.card, alignItems: 'center', justifyContent: 'center', ...T.shadow },
  amount: { color: T.ink, fontSize: 64, fontWeight: '800', letterSpacing: -2 },
  section: { color: T.ink, fontSize: 18, fontWeight: '700' },
  cardTitle: { color: T.ink, fontSize: 20, fontWeight: '800' },
  token: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: T.card, borderRadius: T.radius.card, padding: 16, ...T.shadow },
  tokenSym: { color: T.ink, fontSize: 17, fontWeight: '700' },
  tokenNeeds: { color: T.ink, fontSize: 20, fontWeight: '800' },
  countdown: { color: T.ink, fontSize: 44, fontWeight: '800', fontVariant: ['tabular-nums'] },
  lockTitle: { color: T.subText, fontSize: 15, fontWeight: '600' },
  payLine: { color: T.ink, fontSize: 32, fontWeight: '800', textAlign: 'center' },
  skr: { alignSelf: 'stretch', backgroundColor: T.lilac + '66', borderRadius: T.radius.md, padding: 14, gap: 6 },
  skrLine: { color: T.ink, fontSize: 15 },
  paidCard: { backgroundColor: '#FFFFFF', borderRadius: T.radius.card, padding: 28, alignItems: 'center', gap: 10, ...T.shadow },
  paidWord: { color: T.green, fontSize: 22, fontWeight: '800' },
  refusedCard: { backgroundColor: T.redTint, borderRadius: T.radius.card, padding: 20, gap: 4 },
  refusedTitle: { color: T.red, fontSize: 18, fontWeight: '800' },
  refusedText: { color: T.red, fontSize: 15, lineHeight: 21 },
})
