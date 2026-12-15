import { router } from 'expo-router'
import { RefreshControl, ScrollView, Text, View, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { SaleRow } from '@/features/tillpay/sale-row'
import { T } from '@/features/tillpay/theme'
import { useSalesData } from '@/features/tillpay/use-sales'
import { Button, Card, ErrorText, FadeIn, IconBadge, Muted, Screen, TAB_BAR_SPACE, Title, formatFiat } from '@/features/tillpay/ui'

export default function SalesTab() {
  const { session, receipts, today, error, refreshing, refresh } = useSalesData()
  const insets = useSafeAreaInsets()

  if (!session.token) {
    return (
      <Screen scroll={false} tabs style={{ justifyContent: 'center' }}>
        <Card>
          <IconBadge name="receipt" />
          <Title>Sales</Title>
          <Muted>Sign in to your shop to see sales and receipts.</Muted>
          <Button label="Go to Settings" onPress={() => router.push('/shop')} />
        </Card>
      </Screen>
    )
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: T.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: T.space.lg, paddingBottom: insets.bottom + TAB_BAR_SPACE, gap: 14 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      <Title>Sales</Title>
      {today && (
        <FadeIn>
          <View style={st.today}>
            <Muted>Today</Muted>
            <Text style={st.total}>{formatFiat(today.total, today.currency)}</Text>
            <Muted>
              {today.count} {today.count === 1 ? 'sale' : 'sales'}
            </Muted>
          </View>
        </FadeIn>
      )}
      <ErrorText>{error}</ErrorText>
      {receipts === null && !error && <Muted>Loading…</Muted>}
      {receipts?.length === 0 && (
        <Card>
          <Muted>No sales yet. Take your first payment from the Charge tab.</Muted>
        </Card>
      )}
      {receipts?.map((r) => <SaleRow key={r.id} r={r} />)}
    </ScrollView>
  )
}

const st = StyleSheet.create({
  today: { backgroundColor: T.card, borderRadius: T.radius.card, padding: 24, alignItems: 'center', gap: 2, ...T.shadow },
  total: { color: T.ink, fontSize: 48, fontWeight: '800', letterSpacing: -1 },
})
