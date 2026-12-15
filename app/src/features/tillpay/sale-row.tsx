import { router } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'

import type { Receipt } from './api'
import { T } from './theme'
import { Muted, Press, StatusChip, TokenAvatar, formatFiat, formatToken } from './ui'

export function SaleRow({ r }: { r: Receipt }) {
  const time = new Date(r.paidAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return (
    <Press onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: r.id } })} label={`Sale ${formatFiat(r.fiatAmount, r.currency)}`} innerStyle={st.sale}>
      <TokenAvatar symbol={r.paid.symbol} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.saleAmount}>{formatFiat(r.fiatAmount, r.currency)}</Text>
        <Muted style={{ fontSize: 13 }}>
          {formatToken(r.paid.amount)} {r.paid.symbol} · {time}
          {r.takenBy.role === 'attendant' ? ` · ${r.takenBy.deviceName}` : ''}
        </Muted>
      </View>
      {r.refund ? <StatusChip tone="bad" label="Refunded" /> : <StatusChip tone="good" label="Paid" />}
    </Press>
  )
}

const st = StyleSheet.create({
  sale: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: T.card, borderRadius: T.radius.card, padding: 16, ...T.shadow },
  saleAmount: { color: T.ink, fontSize: 18, fontWeight: '700' },
})
