import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api, ApiError, type Receipt } from '@/features/tillpay/api'
import { useSession } from '@/features/tillpay/session'
import { updateWidgetFromStats, type TodayStats } from '@/features/tillpay/widget-data'
import { Button, C, Card, ErrorText, Muted, Screen, Title, formatFiat, formatToken } from '@/features/tillpay/ui'

export default function SalesTab() {
  const session = useSession()
  const insets = useSafeAreaInsets()
  const [receipts, setReceipts] = useState<Receipt[] | null>(null)
  const [today, setToday] = useState<TodayStats | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!session.token) return
    setError(null)
    try {
      const tz = -new Date().getTimezoneOffset()
      const [r, t] = await Promise.all([
        api<{ receipts: Receipt[] }>('/receipts'),
        api<TodayStats>(`/stats/today?tz=${tz}`),
      ])
      setReceipts(r.receipts)
      setToday(t)
      void updateWidgetFromStats(t)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load sales.')
    }
  }, [session.token])

  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load]),
  )

  if (!session.token) {
    return (
      <Screen scroll={false} style={{ justifyContent: 'center' }}>
        <Title>Sales</Title>
        <Muted>Sign in to your shop to see sales.</Muted>
        <Button label="Go to Shop" onPress={() => router.push('/shop')} />
      </Screen>
    )
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 24, gap: 14 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={C.green}
          onRefresh={async () => {
            setRefreshing(true)
            await load()
            setRefreshing(false)
          }}
        />
      }
    >
      <Title>Sales</Title>
      {today && (
        <Card style={{ alignItems: 'center' }}>
          <Muted>Today</Muted>
          <Text style={st.total}>{formatFiat(today.total, today.currency)}</Text>
          <Muted>
            {today.count} {today.count === 1 ? 'sale' : 'sales'}
          </Muted>
        </Card>
      )}
      <ErrorText>{error}</ErrorText>
      {receipts?.length === 0 && <Muted>No sales yet. Take your first payment from the Charge tab.</Muted>}
      {receipts?.map((r) => (
        <Pressable
          key={r.id}
          onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: r.id } })}
          style={({ pressed }) => [st.row, pressed && { backgroundColor: C.cardHi }]}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={st.amount}>{formatFiat(r.fiatAmount, r.currency)}</Text>
            <Muted>
              {formatToken(r.paid.amount)} {r.paid.symbol} · {new Date(r.paidAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              {r.takenBy.role === 'attendant' ? ` · ${r.takenBy.deviceName}` : ''}
            </Muted>
          </View>
          {r.refund ? <Text style={st.refunded}>Refunded</Text> : <Ionicons name="chevron-forward" size={22} color={C.muted} />}
        </Pressable>
      ))}
    </ScrollView>
  )
}

const st = StyleSheet.create({
  total: { color: C.green, fontSize: 52, fontWeight: '900' },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: C.line },
  amount: { color: C.fg, fontSize: 22, fontWeight: '800' },
  refunded: { color: C.amber, fontWeight: '800' },
})
