import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View, type TextStyle, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { PropsWithChildren, ReactNode } from 'react'

/** Till Pay terminal palette: dark, high contrast, readable at arm's length. */
export const C = {
  bg: '#0A0F0B',
  card: '#141B16',
  cardHi: '#1C2620',
  line: '#26322A',
  fg: '#F4F7F2',
  muted: '#93A096',
  green: '#2EE66B',
  greenInk: '#05210F',
  amber: '#FFC94D',
  red: '#FF6B6B',
  blue: '#7CC4FF',
}

export const CURRENCY_SYMBOL: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', INR: '₹', NGN: '₦' }

export function Screen({ children, scroll = true, style }: PropsWithChildren<{ scroll?: boolean; style?: ViewStyle }>) {
  const insets = useSafeAreaInsets()
  const pad = { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }
  if (!scroll) return <View style={[s.screen, pad, style]}>{children}</View>
  return (
    <ScrollView style={s.screenScroll} contentContainerStyle={[s.screenContent, pad, style]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  )
}

export function Title({ children, style }: PropsWithChildren<{ style?: TextStyle }>) {
  return <Text style={[s.title, style]}>{children}</Text>
}

export function Muted({ children, style }: PropsWithChildren<{ style?: TextStyle }>) {
  return <Text style={[s.muted, style]}>{children}</Text>
}

export function Card({ children, style }: PropsWithChildren<{ style?: ViewStyle }>) {
  return <View style={[s.card, style]}>{children}</View>
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  loading,
  icon,
  style,
}: {
  label: string
  onPress: () => void
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost'
  disabled?: boolean
  loading?: boolean
  icon?: ReactNode
  style?: ViewStyle
}) {
  const bg = { primary: C.green, secondary: C.cardHi, danger: '#3A1717', ghost: 'transparent' }[kind]
  const fg = { primary: C.greenInk, secondary: C.fg, danger: C.red, ghost: C.muted }[kind]
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [s.button, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon}
      <Text style={[s.buttonText, { color: fg }]}>{label}</Text>
    </Pressable>
  )
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, selected && { backgroundColor: C.green, borderColor: C.green }]}>
      <Text style={[s.chipText, selected && { color: C.greenInk }]}>{label}</Text>
    </Pressable>
  )
}

export function TestBadge() {
  return (
    <View style={s.testBadge}>
      <Text style={s.testBadgeText}>TEST TOKEN</Text>
    </View>
  )
}

export function ErrorText({ children }: PropsWithChildren) {
  if (!children) return null
  return <Text style={s.error}>{children}</Text>
}

/** Required wherever CoinGecko data is shown (CoinGecko attribution guide). */
export function CoinGeckoAttribution({ style }: { style?: ViewStyle }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => void Linking.openURL('https://www.coingecko.com/?utm_source=tillpay&utm_medium=referral')}
      style={[s.attr, style]}
    >
      <Text style={s.attrText}>
        Price data by <Text style={{ color: '#8DC63F', fontWeight: '700' }}>CoinGecko</Text>
      </Text>
    </Pressable>
  )
}

export function formatFiat(amount: string | number, currency: string) {
  const n = typeof amount === 'number' ? amount : Number(amount)
  const sym = CURRENCY_SYMBOL[currency] ?? ''
  return `${sym}${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function formatToken(amount: string) {
  const n = Number(amount)
  if (n === 0) return '0'
  if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 0 })
  if (n >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: 4 })
  return n.toPrecision(4)
}

export function formatUsd(n: number) {
  if (n >= 1000) return `$${Math.round(n).toLocaleString('en-US')}`
  if (n >= 0.01) return `$${n.toFixed(2)}`
  return `$${n.toPrecision(3)}`
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg, paddingHorizontal: 20, gap: 16 },
  screenScroll: { flex: 1, backgroundColor: C.bg },
  screenContent: { flexGrow: 1, paddingHorizontal: 20, gap: 16 },
  title: { color: C.fg, fontSize: 28, fontWeight: '800' },
  muted: { color: C.muted, fontSize: 15, lineHeight: 21 },
  card: { backgroundColor: C.card, borderRadius: 20, padding: 18, gap: 10, borderWidth: 1, borderColor: C.line },
  button: {
    minHeight: 60,
    borderRadius: 18,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  buttonText: { fontSize: 19, fontWeight: '800' },
  chip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  chipText: { color: C.fg, fontWeight: '700', fontSize: 15 },
  testBadge: { backgroundColor: '#3A2E0A', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start' },
  testBadgeText: { color: C.amber, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  error: { color: C.red, fontSize: 15, lineHeight: 21 },
  attr: { alignSelf: 'center', paddingVertical: 6 },
  attrText: { color: C.muted, fontSize: 13 },
})
