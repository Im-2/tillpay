import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { api, ApiError, PAYOUT_LABEL } from '@/features/tillpay/api'
import { useSession } from '@/features/tillpay/session'
import { Button, C, CURRENCY_SYMBOL, ErrorText, Muted, Screen, Title } from '@/features/tillpay/ui'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'] as const

export function applyKey(current: string, key: (typeof KEYS)[number]): string {
  if (key === 'del') return current.slice(0, -1)
  if (key === '.') return current.includes('.') ? current : (current || '0') + '.'
  const [, frac] = current.split('.')
  if (frac !== undefined && frac.length >= 2) return current
  if (current === '0') return key
  if (current.replace('.', '').length >= 9) return current
  return current + key
}

export default function ChargeTab() {
  const session = useSession()
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const shop = session.shop

  if (!session.token || !shop) {
    return (
      <Screen scroll={false} style={{ justifyContent: 'center' }}>
        <Title>Till Pay</Title>
        <Muted>Turn this phone into a payment terminal. Set up your shop with your wallet, or join a shop as staff.</Muted>
        <Button label="Set up a shop" onPress={() => router.push('/shop')} />
        <Muted style={{ marginTop: 12 }}>Buying something? Open the Pay tab.</Muted>
      </Screen>
    )
  }

  const value = Number(amount || '0')
  const sym = CURRENCY_SYMBOL[shop.currency] ?? ''

  async function charge() {
    setBusy(true)
    setError(null)
    try {
      const res = await api<{ charge: { id: string; fiatAmount: string; currency: string }; payUrl: string }>('/charges', {
        body: { amount: value.toFixed(2) },
      })
      setAmount('')
      router.push({
        pathname: '/charge/[id]',
        params: { id: res.charge.id, url: res.payUrl, amount: res.charge.fiatAmount, currency: res.charge.currency },
      })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not start the charge.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen scroll={false}>
      <View style={st.header}>
        <Text style={st.shop} numberOfLines={1}>
          {shop.name}
        </Text>
        <Text style={st.role}>{session.role === 'attendant' ? `Staff · ${session.deviceName ?? ''}` : 'Owner'}</Text>
      </View>
      <View style={st.display}>
        <Text style={st.amount} adjustsFontSizeToFit numberOfLines={1}>
          {sym}
          {amount || '0'}
        </Text>
        <Text style={st.currency}>{shop.currency}</Text>
        <Muted style={{ textAlign: 'center' }}>You receive: {PAYOUT_LABEL[shop.payout]}</Muted>
      </View>
      <View style={st.pad}>
        {KEYS.map((k) => (
          <Pressable
            key={k}
            accessibilityLabel={k === 'del' ? 'Delete' : k}
            onPress={() => setAmount((a) => applyKey(a, k))}
            onLongPress={() => k === 'del' && setAmount('')}
            style={({ pressed }) => [st.key, pressed && { backgroundColor: C.cardHi }]}
          >
            {k === 'del' ? <Ionicons name="backspace-outline" size={30} color={C.fg} /> : <Text style={st.keyText}>{k}</Text>}
          </Pressable>
        ))}
      </View>
      <ErrorText>{error}</ErrorText>
      <Button label={value > 0 ? `Charge ${sym}${value.toFixed(2)}` : 'Enter an amount'} onPress={charge} disabled={!(value > 0)} loading={busy} />
    </Screen>
  )
}

const st = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  shop: { color: C.fg, fontSize: 18, fontWeight: '700', flex: 1 },
  role: { color: C.muted, fontSize: 14 },
  display: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 6 },
  amount: { color: C.fg, fontSize: 96, fontWeight: '900', letterSpacing: -2 },
  currency: { color: C.muted, fontSize: 20, fontWeight: '700' },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  key: { width: '31.5%', height: 68, borderRadius: 18, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  keyText: { color: C.fg, fontSize: 32, fontWeight: '700' },
})
