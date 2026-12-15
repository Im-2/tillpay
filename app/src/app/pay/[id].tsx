import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useLocalSearchParams } from 'expo-router'
import * as Haptics from 'expo-haptics'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'

import { api, ApiError, type ChargeStatus, type QuoteResponse, type TokenOption } from '@/features/tillpay/api'
import { isUserCancel, signServerTransaction } from '@/features/tillpay/tx'
import {
  Button,
  C,
  Card,
  CoinGeckoAttribution,
  ErrorText,
  Muted,
  Screen,
  TestBadge,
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
      const signed = await signServerTransaction(wallet.signTransactions, quote.transaction)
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
      <Screen scroll={false} style={{ justifyContent: 'center', alignItems: 'center' }}>
        <Ionicons name="checkmark-circle" size={110} color={C.green} />
        <Text style={st.huge}>Paid</Text>
        <Text style={st.amount}>{formatFiat(charge.fiatAmount, charge.currency)}</Text>
        <Muted style={{ textAlign: 'center' }}>
          {formatToken(quote.pay.amount)} {quote.pay.symbol} to {charge.shopName}. The seller’s phone confirms it too.
        </Muted>
        <Button label="Done" onPress={() => router.dismissTo('/pay')} style={{ alignSelf: 'stretch', marginTop: 24 }} />
      </Screen>
    )
  }

  return (
    <Screen>
      <View style={st.topRow}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="close" size={30} color={C.fg} />
        </Pressable>
        <Muted>Solana devnet</Muted>
      </View>

      {!charge && !loadError && <ActivityIndicator color={C.green} style={{ marginTop: 40 }} />}
      <ErrorText>{loadError}</ErrorText>

      {charge && (
        <View style={{ alignItems: 'center', gap: 2 }}>
          <Muted>{charge.shopName}</Muted>
          <Text style={st.amount} adjustsFontSizeToFit numberOfLines={1}>
            {formatFiat(charge.fiatAmount, charge.currency)}
          </Text>
          <Muted>{charge.currency}{usd && charge.currency !== 'USD' ? ` · about ${formatUsd(usd)}` : ''}</Muted>
        </View>
      )}

      {charge && charge.status !== 'open' && (
        <Card>
          <Text style={st.cardTitle}>{charge.status === 'paid' ? 'Already paid' : `This payment is ${charge.status}`}</Text>
          <Muted>Ask the seller to start a new charge.</Muted>
        </Card>
      )}

      {charge?.status === 'open' && !buyer && (
        <Card>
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
            <Pressable onPress={() => void load()} hitSlop={10}>
              <Ionicons name="refresh" size={22} color={C.muted} />
            </Pressable>
          </View>
          {!options && <ActivityIndicator color={C.green} />}
          {options?.map((o) => (
            <TokenRow key={o.symbol} o={o} busy={quoting === o.symbol} onPress={() => void choose(o)} />
          ))}
          <CoinGeckoAttribution />
          <Card>
            <Muted>New here? Get free devnet test tokens to try a payment.</Muted>
            <Button label="Get test money" kind="secondary" loading={faucet.busy} onPress={() => void getTestMoney()} />
            {faucet.msg && <Muted>{faucet.msg}</Muted>}
          </Card>
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </Screen>
  )
}

function TokenRow({ o, busy, onPress }: { o: TokenOption; busy: boolean; onPress: () => void }) {
  const usable = o.accepted && o.covers
  return (
    <Pressable
      onPress={onPress}
      disabled={!usable || busy}
      style={({ pressed }) => [st.token, !o.accepted && st.tokenRefused, pressed && { backgroundColor: C.cardHi }]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={st.tokenSym}>{o.symbol}</Text>
          {o.isTest && <TestBadge />}
        </View>
        <Muted>
          You have {formatToken(o.balance)}
          {o.required ? ` · needs ${formatToken(o.required)}` : ''}
        </Muted>
        {!o.accepted && o.reason && (
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
            <Ionicons name="shield-outline" size={16} color={C.red} style={{ marginTop: 2 }} />
            <Text style={st.refused}>{o.reason}</Text>
          </View>
        )}
        {o.accepted && !o.covers && <Text style={st.short}>Not enough to cover the bill</Text>}
      </View>
      {busy ? (
        <ActivityIndicator color={C.green} />
      ) : (
        <Ionicons
          name={o.accepted ? (o.covers ? 'chevron-forward' : 'remove-circle-outline') : 'close-circle'}
          size={26}
          color={o.accepted ? (o.covers ? C.green : C.muted) : C.red}
        />
      )}
    </Pressable>
  )
}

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
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((quote.expiresAt - Date.now()) / 1000)))
  useEffect(() => {
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((quote.expiresAt - Date.now()) / 1000))
      setLeft(s)
      if (s === 0 && !paying) onExpired()
    }, 250)
    return () => clearInterval(t)
  }, [quote.expiresAt, paying, onExpired])
  const pct = Math.min(1, left / 30)
  return (
    <Card style={{ gap: 14 }}>
      <View style={st.rowBetween}>
        <Text style={st.cardTitle}>Price locked</Text>
        <Text style={[st.countdown, left <= 10 && { color: C.amber }]}>{left}s</Text>
      </View>
      <View style={st.bar}>
        <View style={[st.barFill, { width: `${pct * 100}%`, backgroundColor: left <= 10 ? C.amber : C.green }]} />
      </View>
      <Text style={st.payLine}>
        {formatToken(quote.pay.amount)} {quote.pay.symbol}
      </Text>
      <Muted>
        1 {quote.pay.symbol} = {formatUsd(quote.pay.priceUsd)} · seller receives {formatToken(quote.sellerGets.amount)} {quote.sellerGets.symbol}
      </Muted>
      <CoinGeckoAttribution style={{ alignSelf: 'flex-start' }} />
      <Button label={paying ? 'Approve in your wallet…' : 'Pay'} onPress={onPay} loading={paying} disabled={left === 0} />
      <Button label="Choose another token" kind="ghost" onPress={onBack} disabled={paying} />
    </Card>
  )
}

const st = StyleSheet.create({
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  amount: { color: C.fg, fontSize: 72, fontWeight: '900', letterSpacing: -2 },
  huge: { color: C.fg, fontSize: 44, fontWeight: '900' },
  section: { color: C.fg, fontSize: 20, fontWeight: '800' },
  cardTitle: { color: C.fg, fontSize: 20, fontWeight: '800' },
  token: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: C.line },
  tokenRefused: { borderColor: '#4A1F1F' },
  tokenSym: { color: C.fg, fontSize: 20, fontWeight: '800' },
  refused: { color: C.red, fontSize: 14, lineHeight: 19, flex: 1 },
  short: { color: C.amber, fontSize: 14 },
  countdown: { color: C.green, fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'] },
  bar: { height: 8, backgroundColor: C.bg, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  payLine: { color: C.fg, fontSize: 34, fontWeight: '900' },
})
