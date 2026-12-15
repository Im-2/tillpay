import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useLocalSearchParams } from 'expo-router'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native'

import { api, ApiError, type Receipt } from '@/features/tillpay/api'
import { useSession } from '@/features/tillpay/session'
import { isUserCancel, signServerTransactionInSession } from '@/features/tillpay/tx'
import type { WalletSession } from '@/features/tillpay/wallet-session'
import { T } from '@/features/tillpay/theme'
import { Button, Card, CoinGeckoAttribution, ErrorText, FadeIn, Muted, Press, Screen, StatusChip, TokenAvatar, formatFiat, formatToken, formatUsd } from '@/features/tillpay/ui'

export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const session = useSession()
  const wallet = useMobileWallet()
  const [r, setR] = useState<Receipt | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refunding, setRefunding] = useState(false)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    api<{ receipt: Receipt }>(`/receipts/${id}`)
      .then((res) => setR(res.receipt))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load the receipt.'))
  }, [id])

  async function refund() {
    if (!r) return
    setRefunding(true)
    setError(null)
    try {
      const built = await api<{ refundId: string; transaction: string }>(`/receipts/${r.id}/refund`, { method: 'POST', body: {} })
      // Authorize and sign in one wallet session, and only accept the shop owner's account.
      let signed = ''
      await wallet.connectAnd((w) =>
        signServerTransactionInSession(w as unknown as WalletSession, wallet, r.seller, built.transaction).then((x) => {
          signed = x
        }) as never,
      )
      if (!signed) throw new Error('The wallet did not sign.')
      const res = await api<{ receipt: Receipt }>(`/refunds/${built.refundId}/submit`, { body: { transaction: signed } })
      setR(res.receipt)
      setConfirming(false)
    } catch (e) {
      if (isUserCancel(e)) setError('Refund cancelled in your wallet.')
      else setError(e instanceof ApiError ? e.message : (e as Error).message)
    } finally {
      setRefunding(false)
    }
  }

  return (
    <Screen>
      <Press onPress={() => router.back()} label="Back" style={{ alignSelf: 'flex-start' }} innerStyle={st.round}>
        <Ionicons name="arrow-back" size={24} color={T.ink} />
      </Press>
      {!r && !error && <ActivityIndicator color={T.blue} />}
      <ErrorText>{!r ? error : null}</ErrorText>
      {r && (
        <>
          <FadeIn style={{ alignItems: 'center', gap: 6 }}>
            <TokenAvatar symbol={r.paid.symbol} size={56} />
            <Muted>Receipt</Muted>
            <Text style={st.amount}>{formatFiat(r.fiatAmount, r.currency)}</Text>
            <Muted>{new Date(r.paidAt).toLocaleString()}</Muted>
            {r.refund ? <StatusChip tone="bad" label="Refunded" icon="return-up-back" /> : <StatusChip tone="good" label="Paid" icon="checkmark" />}
          </FadeIn>
          <Card>
            <Row k="Paid with" v={`${formatToken(r.paid.amount)} ${r.paid.symbol}`} />
            <Row k="Rate used" v={`1 ${r.paid.symbol} = ${formatUsd(r.paid.priceUsd)}`} />
            {r.currency !== 'USD' && <Row k="Exchange rate" v={`$1 = ${r.fiatPerUsd.toFixed(4)} ${r.currency}`} />}
            <Row k="Fiat value" v={`${formatFiat(r.fiatAmount, r.currency)} ${r.currency} (${formatUsd(r.usdAmount)})`} />
            <Row k="Shop received" v={`${formatToken(r.received.amount)} ${r.received.symbol}`} />
            <Row k="Taken by" v={r.takenBy.role === 'attendant' ? r.takenBy.deviceName : 'Owner'} />
            <Row k="Buyer" v={`${r.buyer.slice(0, 4)}…${r.buyer.slice(-4)}`} />
            <CoinGeckoAttribution style={{ alignSelf: 'flex-start' }} />
          </Card>
          <Button label="View on Solana Explorer" kind="secondary" icon={<Ionicons name="open-outline" size={20} color={T.ink} />} onPress={() => void Linking.openURL(r.explorerUrl)} />
          {r.refund && <Button label="View refund on Explorer" kind="ghost" onPress={() => void Linking.openURL(r.refund!.explorerUrl)} />}
          {session.role === 'owner' && !r.refund && r.buyer === r.seller && (
            <Muted>Paid from the shop’s own wallet, so there is nothing to refund.</Muted>
          )}
          {session.role === 'owner' && !r.refund && r.buyer !== r.seller && !confirming && (
            <Button label="Refund" kind="danger" onPress={() => setConfirming(true)} />
          )}
          {confirming && !r.refund && (
            <View style={st.confirmCard}>
              <Text style={st.confirm}>
                Send {formatToken(r.received.amount)} {r.received.symbol} back to the buyer?
              </Text>
              <Muted>Your wallet signs the refund. Each sale can be refunded once.</Muted>
              <Button label="Refund now" kind="danger" loading={refunding} onPress={() => void refund()} />
              <Button label="Keep the sale" kind="ghost" onPress={() => setConfirming(false)} disabled={refunding} />
            </View>
          )}
          <ErrorText>{error}</ErrorText>
        </>
      )}
    </Screen>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={st.row}>
      <Text style={st.k}>{k}</Text>
      <Text style={st.v}>{v}</Text>
    </View>
  )
}

const st = StyleSheet.create({
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: T.card, alignItems: 'center', justifyContent: 'center', ...T.shadow },
  amount: { color: T.ink, fontSize: 56, fontWeight: '800', letterSpacing: -1.5 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 6 },
  k: { color: T.subText, fontSize: 15 },
  v: { color: T.ink, fontSize: 15, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  confirmCard: { backgroundColor: T.redTint, borderRadius: T.radius.card, padding: 20, gap: 12 },
  confirm: { color: T.ink, fontSize: 19, fontWeight: '800' },
})
