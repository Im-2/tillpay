import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useLocalSearchParams } from 'expo-router'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native'

import { api, ApiError, type Receipt } from '@/features/tillpay/api'
import { useSession } from '@/features/tillpay/session'
import { isUserCancel, signServerTransaction } from '@/features/tillpay/tx'
import { Button, C, Card, CoinGeckoAttribution, ErrorText, Muted, Screen, formatFiat, formatToken, formatUsd } from '@/features/tillpay/ui'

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
      const account = wallet.account ?? (await wallet.connect())
      if ((account as { address: string }).address !== r.seller) {
        throw new Error('Connect the shop owner wallet to refund.')
      }
      const built = await api<{ refundId: string; transaction: string }>(`/receipts/${r.id}/refund`, { method: 'POST', body: {} })
      const signed = await signServerTransaction(wallet.signTransactions, built.transaction)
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
      <Pressable onPress={() => router.back()} hitSlop={12}>
        <Ionicons name="arrow-back" size={28} color={C.fg} />
      </Pressable>
      {!r && !error && <ActivityIndicator color={C.green} />}
      <ErrorText>{!r ? error : null}</ErrorText>
      {r && (
        <>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Muted>Receipt</Muted>
            <Text style={st.amount}>{formatFiat(r.fiatAmount, r.currency)}</Text>
            <Muted>{new Date(r.paidAt).toLocaleString()}</Muted>
            {r.refund && <Text style={st.refunded}>Refunded</Text>}
          </View>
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
          <Button label="View on Solana Explorer" kind="secondary" onPress={() => void Linking.openURL(r.explorerUrl)} />
          {r.refund && <Button label="View refund on Explorer" kind="ghost" onPress={() => void Linking.openURL(r.refund!.explorerUrl)} />}
          {session.role === 'owner' && !r.refund && r.buyer === r.seller && (
            <Muted>Paid from the shop’s own wallet, so there is nothing to refund.</Muted>
          )}
          {session.role === 'owner' && !r.refund && r.buyer !== r.seller && !confirming && (
            <Button label="Refund" kind="danger" onPress={() => setConfirming(true)} />
          )}
          {confirming && !r.refund && (
            <Card style={{ borderColor: '#4A1F1F' }}>
              <Text style={st.confirm}>
                Send {formatToken(r.received.amount)} {r.received.symbol} back to the buyer?
              </Text>
              <Muted>Your wallet signs the refund. Each sale can be refunded once.</Muted>
              <Button label="Refund now" kind="danger" loading={refunding} onPress={() => void refund()} />
              <Button label="Keep the sale" kind="ghost" onPress={() => setConfirming(false)} disabled={refunding} />
            </Card>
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
  amount: { color: C.fg, fontSize: 60, fontWeight: '900' },
  refunded: { color: C.amber, fontSize: 18, fontWeight: '800' },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 },
  k: { color: C.muted, fontSize: 15 },
  v: { color: C.fg, fontSize: 15, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  confirm: { color: C.fg, fontSize: 19, fontWeight: '800' },
})
