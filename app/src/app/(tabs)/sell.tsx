import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { api, ApiError, PAYOUT_LABEL } from '@/features/tillpay/api'
import { useSession } from '@/features/tillpay/session'
import { T } from '@/features/tillpay/theme'
import { Button, CURRENCY_SYMBOL, Card, ErrorText, IconBadge, Muted, Press, Screen, Title } from '@/features/tillpay/ui'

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
      <Screen scroll={false} tabs style={{ justifyContent: 'center' }}>
        <Card>
          <IconBadge name="storefront" />
          <Title>Till Pay</Title>
          <Muted>Turn this phone into a payment terminal. Set up your shop with your wallet, or join a shop as staff.</Muted>
          <Button label="Set up a shop" onPress={() => router.push('/shop')} />
          <Muted style={{ textAlign: 'center' }}>Buying something? Open the Pay tab.</Muted>
        </Card>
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
    <Screen scroll={false} tabs>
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
        <Press onPress={() => router.push('/shop')} label={`Prices in ${shop.currency}. Change in Settings`} innerStyle={st.currencyPill}>
          <Text style={st.currency}>{shop.currency}</Text>
        </Press>
        <Muted style={{ textAlign: 'center' }}>You receive: {PAYOUT_LABEL[shop.payout]}</Muted>
      </View>
      <View style={st.pad}>
        {KEYS.map((k) => (
          <Press
            key={k}
            label={k === 'del' ? 'Delete' : k}
            onPress={() => setAmount((a) => applyKey(a, k))}
            onLongPress={() => k === 'del' && setAmount('')}
            style={st.keyWrap}
            innerStyle={st.key}
          >
            {k === 'del' ? <Ionicons name="backspace-outline" size={28} color={T.ink} /> : <Text style={st.keyText}>{k}</Text>}
          </Press>
        ))}
      </View>
      <ErrorText>{error}</ErrorText>
      <Button label={value > 0 ? `Charge ${sym}${value.toFixed(2)}` : 'Enter an amount'} onPress={charge} disabled={!(value > 0)} loading={busy} />
    </Screen>
  )
}

const st = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  shop: { color: T.ink, fontSize: 17, fontWeight: '800', flex: 1 },
  role: { color: T.subText, fontSize: 14 },
  display: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 8 },
  amount: { color: T.ink, fontSize: 80, fontWeight: '800', letterSpacing: -2 },
  currencyPill: { minHeight: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: T.blueTint, alignItems: 'center', justifyContent: 'center' },
  currency: { color: T.blue, fontSize: 15, fontWeight: '700' },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', backgroundColor: T.card, borderRadius: T.radius.card, padding: 10, rowGap: 4, ...T.shadow },
  keyWrap: { width: '33.33%' },
  key: { height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  keyText: { color: T.ink, fontSize: 28, fontWeight: '600' },
})
