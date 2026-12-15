import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { Receipt } from '@/features/tillpay/api'
import { buildActivity, changePct } from '@/features/tillpay/activity'
import { T } from '@/features/tillpay/theme'
import { useSalesData } from '@/features/tillpay/use-sales'
import { SaleRow } from '@/features/tillpay/sale-row'
import { Button, Card, FadeIn, IconBadge, Muted, Press, StatusChip, TAB_BAR_SPACE, formatFiat } from '@/features/tillpay/ui'

const RANGES = [7, 15, 30] as const

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'
}

export default function Home() {
  const { session, receipts, today, error, refreshing, refresh } = useSalesData()
  const insets = useSafeAreaInsets()
  const shop = session.shop
  const isOwner = session.role === 'owner'

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: T.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: T.space.lg, paddingBottom: insets.bottom + TAB_BAR_SPACE, gap: 24 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      <View style={st.top}>
        <Text style={st.hello}>
          {greeting()}, <Text style={st.helloName}>{shop ? shop.name : 'there'}</Text>
        </Text>
        <Press onPress={() => router.push('/shop')} label="Settings and sale alerts" innerStyle={st.bell}>
          <Ionicons name="notifications-outline" size={22} color={T.ink} />
        </Press>
      </View>

      {!session.token || !shop ? (
        <Card>
          <IconBadge name="storefront" />
          <Text style={st.cardTitle}>Take payments with a tap</Text>
          <Muted>Set up your shop with your wallet, or join one as staff. Buying something? Use Scan.</Muted>
          <Button label="Set up a shop" onPress={() => router.push('/shop')} />
          <Button label="Scan to pay" kind="secondary" onPress={() => router.push('/pay')} />
        </Card>
      ) : (
        <>
          <FadeIn style={{ alignItems: 'center', gap: 4, paddingTop: 8 }}>
            <Text style={st.total} adjustsFontSizeToFit numberOfLines={1}>
              {today ? formatFiat(today.total, today.currency) : '—'}
            </Text>
            <Muted>
              Today’s sales{today ? ` · ${today.count} ${today.count === 1 ? 'sale' : 'sales'}` : ''}
            </Muted>
          </FadeIn>

          <View style={st.actions}>
            <Action icon="keypad-outline" label="Charge" onPress={() => router.push('/sell')} />
            {isOwner && <Action icon="return-up-back-outline" label="Refund" onPress={() => router.push('/sales')} />}
            <Action icon="scan-outline" label="Scan" onPress={() => router.push('/pay')} />
          </View>

          {error && <StatusChip tone="bad" label={error} icon="alert-circle" />}

          <ActivityCard receipts={receipts} currency={shop.currency} />
          <RecentSales receipts={receipts} />
        </>
      )}
    </ScrollView>
  )
}

function Action({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <View style={st.action}>
      <Press onPress={onPress} label={label} style={{ alignSelf: 'stretch' }} innerStyle={st.actionPill}>
        <Ionicons name={icon} size={24} color={T.ink} />
      </Press>
      <Text style={st.actionLabel}>{label}</Text>
    </View>
  )
}

function ActivityCard({ receipts, currency }: { receipts: Receipt[] | null; currency: string }) {
  const [days, setDays] = useState<(typeof RANGES)[number]>(7)
  const [now] = useState(() => Date.now())
  const act = useMemo(
    () => (receipts ? buildActivity(receipts, currency, days, now, -new Date().getTimezoneOffset()) : null),
    [receipts, currency, days, now],
  )
  const pct = act ? changePct(act) : null
  const max = act ? Math.max(...act.bars.map((b) => b.value), 0) : 0
  return (
    <Card>
      <View style={st.rowBetween}>
        <Text style={st.sectionTitle}>Activity</Text>
        <View style={st.switch}>
          {RANGES.map((r) => (
            <Press key={r} onPress={() => setDays(r)} label={`Last ${r} days`} innerStyle={[st.switchItem, days === r && st.switchOn]}>
              <Text style={[st.switchText, days === r && { color: T.ink, fontWeight: '700' }]}>{r}d</Text>
            </Press>
          ))}
        </View>
      </View>
      {!act ? (
        <Muted>Loading…</Muted>
      ) : (
        <>
          <Text style={st.activityTotal}>{formatFiat(act.total, currency)}</Text>
          {pct !== null ? (
            <View style={st.rowGap}>
              <StatusChip tone={pct >= 0 ? 'good' : 'bad'} icon={pct >= 0 ? 'arrow-up' : 'arrow-down'} label={`${Math.abs(Math.round(pct))}%`} />
              <Muted>vs previous {days} days</Muted>
            </View>
          ) : (
            <Muted>No sales in the previous {days} days to compare with.</Muted>
          )}
          {act.total === 0 ? (
            <Muted style={{ paddingVertical: 24, textAlign: 'center' }}>No sales in the last {days} days yet.</Muted>
          ) : (
            <View style={st.chart} accessibilityLabel={`Sales per day for the last ${days} days`}>
              {act.bars.map((b, i) => (
                <View key={i} style={st.barCol}>
                  <View style={[st.bar, { height: max > 0 ? Math.max(4, (b.value / max) * 110) : 4, backgroundColor: b.value > 0 ? T.blue : T.line }]} />
                </View>
              ))}
            </View>
          )}
          {act.bars.length > 0 && (
            <View style={st.rowBetween}>
              <Text style={st.axis}>{act.bars[0].label}</Text>
              <Text style={st.axis}>{act.bars[act.bars.length - 1].label}</Text>
            </View>
          )}
          {act.maybeIncomplete && <Muted style={{ fontSize: 12 }}>Based on your latest 100 sales; older ones are not counted.</Muted>}
        </>
      )}
    </Card>
  )
}

function RecentSales({ receipts }: { receipts: Receipt[] | null }) {
  return (
    <View style={{ gap: 12 }}>
      <View style={st.rowBetween}>
        <Text style={st.sectionTitle}>Recent sales</Text>
        <Press onPress={() => router.push('/sales')} label="Show all sales" innerStyle={{ minHeight: 32, justifyContent: 'center' }}>
          <Muted>Show all</Muted>
        </Press>
      </View>
      {receipts === null && <Muted>Loading…</Muted>}
      {receipts?.length === 0 && (
        <Card>
          <Muted>No sales yet. Take your first payment with the Charge button.</Muted>
        </Card>
      )}
      {receipts?.slice(0, 5).map((r) => <SaleRow key={r.id} r={r} />)}
    </View>
  )
}

const st = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  hello: { color: T.ink, fontSize: 17, flex: 1 },
  helloName: { fontWeight: '800' },
  bell: { width: 48, height: 48, borderRadius: 24, backgroundColor: T.card, alignItems: 'center', justifyContent: 'center', ...T.shadow },
  total: { color: T.ink, fontSize: 52, fontWeight: '800', letterSpacing: -1.5 },
  actions: { flexDirection: 'row', gap: 12, justifyContent: 'center' },
  action: { flex: 1, alignItems: 'center', gap: 8, maxWidth: 120 },
  actionPill: { height: 56, borderRadius: 28, backgroundColor: T.card, alignItems: 'center', justifyContent: 'center', ...T.shadow },
  actionLabel: { color: T.ink, fontSize: 14, fontWeight: '500' },
  cardTitle: { color: T.ink, fontSize: 20, fontWeight: '800' },
  sectionTitle: { color: T.ink, fontSize: 17, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  switch: { flexDirection: 'row', gap: 2 },
  switchItem: { minWidth: 44, height: 36, paddingHorizontal: 10, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  switchOn: { backgroundColor: T.bg },
  switchText: { color: T.subText, fontSize: 13 },
  activityTotal: { color: T.ink, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 120, gap: 3, marginTop: 8 },
  barCol: { flex: 1, justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 6 },
  axis: { color: T.subText, fontSize: 12 },
})
