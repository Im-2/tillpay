'use no memo'
import { FlexWidget, TextWidget } from 'react-native-android-widget'

const SYMBOL: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', INR: '₹', NGN: '₦' }

interface Stats {
  shopName: string
  currency: string
  total: string
  count: number
  day: string
  updatedAt: number
}

/** Home screen widget: today's sales total and count. */
export function SalesWidget({ stats }: { stats: Stats | null }) {
  const today = new Date().toISOString().slice(0, 10)
  const fresh = stats && stats.day === today
  const total = fresh ? Number(stats.total) : 0
  const count = fresh ? stats.count : 0
  const sym = stats ? (SYMBOL[stats.currency] ?? '') : '$'
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#0A0F0B',
        borderRadius: 24,
        padding: 16,
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <TextWidget text={stats ? `${stats.shopName} · today` : 'Till Pay · today'} style={{ fontSize: 14, color: '#93A096' }} maxLines={1} truncate="END" />
      <TextWidget
        text={`${sym}${total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
        style={{ fontSize: 34, fontWeight: '900', color: '#2EE66B' }}
        maxLines={1}
      />
      <TextWidget
        text={stats ? `${count} ${count === 1 ? 'sale' : 'sales'}` : 'Open Till Pay to sign in'}
        style={{ fontSize: 15, color: '#F4F7F2' }}
      />
    </FlexWidget>
  )
}
