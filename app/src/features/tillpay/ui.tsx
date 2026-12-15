import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useState, type PropsWithChildren, type ReactNode } from 'react'
import {
  ActivityIndicator,
  Animated,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { T, TOKEN_COLORS } from './theme'

export { T }

export const CURRENCY_SYMBOL: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', INR: '₹', NGN: '₦' }

/** Space under content on screens that sit behind the floating tab bar. */
export const TAB_BAR_SPACE = 120

export function Screen({
  children,
  scroll = true,
  style,
  tabs,
  bg,
}: PropsWithChildren<{ scroll?: boolean; style?: StyleProp<ViewStyle>; tabs?: boolean; bg?: string }>) {
  const insets = useSafeAreaInsets()
  const pad = { paddingTop: insets.top + 12, paddingBottom: insets.bottom + (tabs ? TAB_BAR_SPACE : 24) }
  const back = { backgroundColor: bg ?? T.bg }
  if (!scroll) return <View style={[s.screen, back, pad, style]}>{children}</View>
  return (
    <ScrollView style={[s.screenScroll, back]} contentContainerStyle={[s.screenContent, pad, style]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  )
}

export function Title({ children, style }: PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  return <Text style={[s.title, style]}>{children}</Text>
}

export function Muted({ children, style }: PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  return <Text style={[s.muted, style]}>{children}</Text>
}

export function Label({ children, style }: PropsWithChildren<{ style?: StyleProp<TextStyle> }>) {
  return <Text style={[s.label, style]}>{children}</Text>
}

/** Fades and lifts into place with a gentle spring. */
export function FadeIn({ children, delay = 0, style }: PropsWithChildren<{ delay?: number; style?: StyleProp<ViewStyle> }>) {
  const [v] = useState(() => new Animated.Value(0))
  useEffect(() => {
    Animated.spring(v, { toValue: 1, delay, friction: 9, tension: 60, useNativeDriver: true }).start()
  }, [v, delay])
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>
      {children}
    </Animated.View>
  )
}

export function Card({ children, style, delay }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; delay?: number }>) {
  return (
    <FadeIn delay={delay}>
      <View style={[s.card, style]}>{children}</View>
    </FadeIn>
  )
}

/** Press feedback for anything tappable: a small spring squeeze. */
export function Press({
  children,
  onPress,
  onLongPress,
  disabled,
  style,
  innerStyle,
  label,
  role = 'button',
}: PropsWithChildren<{
  onPress?: () => void
  onLongPress?: () => void
  disabled?: boolean
  /** Layout style (flex, margin, alignSelf) for the touchable. */
  style?: StyleProp<ViewStyle>
  /** Visual style for the squeezing surface. */
  innerStyle?: StyleProp<ViewStyle>
  label?: string
  role?: 'button' | 'link' | 'tab'
}>) {
  const [v] = useState(() => new Animated.Value(1))
  const to = (x: number) => Animated.spring(v, { toValue: x, speed: 40, bounciness: 6, useNativeDriver: true }).start()
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => to(0.96)}
      onPressOut={() => to(1)}
      disabled={disabled}
      style={style}
    >
      <Animated.View style={[innerStyle, { transform: [{ scale: v }] }]}>{children}</Animated.View>
    </Pressable>
  )
}

type Kind = 'primary' | 'secondary' | 'danger' | 'ghost'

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
  kind?: Kind
  disabled?: boolean
  loading?: boolean
  icon?: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const look: Record<Kind, { bg: string; fg: string; shadow: boolean }> = {
    primary: { bg: T.blue, fg: '#FFFFFF', shadow: false },
    secondary: { bg: T.card, fg: T.ink, shadow: true },
    danger: { bg: T.redTint, fg: T.red, shadow: false },
    ghost: { bg: 'transparent', fg: T.subText, shadow: false },
  }
  const l = look[kind]
  return (
    <Press
      onPress={onPress}
      disabled={disabled || loading}
      label={label}
      style={[{ opacity: disabled ? 0.45 : 1, alignSelf: 'stretch' }, style]}
      innerStyle={[s.button, { backgroundColor: l.bg }, l.shadow && T.shadow]}
    >
      {loading ? <ActivityIndicator color={l.fg} /> : icon}
      <Text style={[s.buttonText, { color: l.fg }]}>{label}</Text>
    </Press>
  )
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Press
      onPress={onPress}
      label={label}
      innerStyle={[s.chip, selected && { backgroundColor: T.blue }]}
    >
      <Text style={[s.chipText, selected && { color: '#FFFFFF' }]}>{label}</Text>
    </Press>
  )
}

type Tone = 'good' | 'bad' | 'info' | 'warn' | 'plain'
const TONES: Record<Tone, { bg: string; fg: string }> = {
  good: { bg: T.mint, fg: T.green },
  bad: { bg: T.redTint, fg: T.red },
  info: { bg: T.lilac, fg: T.lilacInk },
  warn: { bg: T.amberTint, fg: T.amber },
  plain: { bg: T.bg, fg: T.subText },
}

/** Small status pill: Paid, Refunded, Refused, Test token. */
export function StatusChip({ label, tone = 'plain', icon }: { label: string; tone?: Tone; icon?: keyof typeof Ionicons.glyphMap }) {
  const t = TONES[tone]
  return (
    <View style={[s.status, { backgroundColor: t.bg }]}>
      {icon && <Ionicons name={icon} size={13} color={t.fg} />}
      <Text style={[s.statusText, { color: t.fg }]}>{label}</Text>
    </View>
  )
}

export function TestBadge() {
  return <StatusChip label="Test token" tone="warn" />
}

/** Round coloured badge with a white icon. */
export function IconBadge({ name, color = T.blue, size = 44 }: { name: keyof typeof Ionicons.glyphMap; color?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={size * 0.5} color="#FFFFFF" />
    </View>
  )
}

const TOKEN_LOGOS: Record<string, number> = {
  SOL: require('../../../assets/tokens/sol.png'),
  tUSDC: require('../../../assets/tokens/usdc.png'),
  tSKR: require('../../../assets/tokens/skr.jpg'),
  tBONK: require('../../../assets/tokens/bonk.jpg'),
  tJUP: require('../../../assets/tokens/jup.png'),
}

/** Token avatar: the real logo for known tokens; coloured initials for anything else (such as junk tokens). */
export function TokenAvatar({ symbol, size = 44 }: { symbol: string; size?: number }) {
  const logo = TOKEN_LOGOS[symbol]
  if (logo) return <Image source={logo} style={{ width: size, height: size, borderRadius: size / 2 }} />
  const initial = symbol.replace(/^t/, '').slice(0, 3).toUpperCase() || '?'
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: TOKEN_COLORS[symbol] ?? T.sub,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: size * (initial.length > 1 ? 0.28 : 0.42) }}>{initial}</Text>
    </View>
  )
}

export function ErrorText({ children }: PropsWithChildren) {
  if (!children) return null
  return (
    <View style={s.errorBox}>
      <Ionicons name="alert-circle" size={18} color={T.red} style={{ marginTop: 1 }} />
      <Text style={s.error}>{children}</Text>
    </View>
  )
}

/** Required wherever CoinGecko data is shown (CoinGecko attribution guide). */
export function CoinGeckoAttribution({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => void Linking.openURL('https://www.coingecko.com/?utm_source=tillpay&utm_medium=referral')}
      style={[s.attr, style]}
    >
      <Text style={s.attrText}>
        Price data by <Text style={{ color: '#6FA82E', fontWeight: '700' }}>CoinGecko</Text>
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
  screen: { flex: 1, paddingHorizontal: T.space.lg, gap: T.space.md },
  screenScroll: { flex: 1 },
  screenContent: { flexGrow: 1, paddingHorizontal: T.space.lg, gap: T.space.md },
  title: { color: T.ink, fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  muted: { color: T.subText, fontSize: 15, lineHeight: 21 },
  label: { color: T.subText, fontSize: 13, fontWeight: '500' },
  card: { backgroundColor: T.card, borderRadius: T.radius.card, padding: 20, gap: 12, ...T.shadow },
  button: {
    minHeight: 56,
    borderRadius: T.radius.pill,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    width: '100%',
  },
  buttonText: { fontSize: 17, fontWeight: '700' },
  chip: {
    minHeight: T.touch,
    paddingHorizontal: 18,
    borderRadius: T.radius.pill,
    backgroundColor: T.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { color: T.ink, fontWeight: '600', fontSize: 15 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, alignSelf: 'flex-start', maxWidth: '100%' },
  statusText: { fontSize: 12, fontWeight: '700', flexShrink: 1 },
  errorBox: { flexDirection: 'row', gap: 8, backgroundColor: T.redTint, borderRadius: T.radius.md, padding: 12 },
  error: { color: T.red, fontSize: 14, lineHeight: 20, flex: 1 },
  attr: { alignSelf: 'center', paddingVertical: 12, minHeight: 40, justifyContent: 'center' },
  attrText: { color: T.subText, fontSize: 13 },
})
