import Ionicons from '@expo/vector-icons/Ionicons'
import * as Clipboard from 'expo-clipboard'
import { useKeepAwake } from 'expo-keep-awake'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, StyleSheet, Text, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'

import { api, type ChargeStatus, type Fiat, type Receipt } from '@/features/tillpay/api'
import { canEmulate, nfcState, openNfcSettings, startEmitting } from '@/features/tillpay/nfc'
import { announceReceived } from '@/features/tillpay/speak'
import { Button, C, Muted, Screen, formatFiat, formatToken } from '@/features/tillpay/ui'

type TapState = 'starting' | 'ready' | 'off' | 'none' | 'failed'

export default function ChargeScreen() {
  useKeepAwake()
  const { id, url, amount, currency } = useLocalSearchParams<{ id: string; url: string; amount: string; currency: Fiat }>()
  const [status, setStatus] = useState<ChargeStatus['status']>('open')
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const [tap, setTap] = useState<TapState>('starting')
  const [copied, setCopied] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const emitter = useRef<{ stop(): Promise<void> } | null>(null)

  const stopEmitting = async () => {
    const e = emitter.current
    emitter.current = null
    await e?.stop().catch(() => undefined)
  }

  // Emulate the tag only while this screen is open and the charge is open.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const state = await nfcState()
      if (state.kind === 'unsupported' || !(await canEmulate())) return setTap('none')
      if (state.kind === 'disabled') return setTap('off')
      try {
        const session = await startEmitting(url)
        if (cancelled) return void session.stop()
        emitter.current = session
        setTap('ready')
      } catch {
        if (!cancelled) setTap('failed')
      }
    })()
    return () => {
      cancelled = true
      void stopEmitting()
    }
  }, [url])

  // Poll once a second. The server says "paid" only after it has verified the transfer on chain.
  useEffect(() => {
    if (status !== 'open') return
    let stop = false
    const tick = async () => {
      try {
        const c = await api<ChargeStatus>(`/charges/${id}`, { auth: false })
        if (stop) return
        if (c.status === 'paid' && c.receipt) {
          setReceipt(c.receipt)
          setStatus('paid')
          void stopEmitting()
          void announceReceived(c.fiatAmount, c.currency)
        } else if (c.status !== 'open') {
          setStatus(c.status)
          void stopEmitting()
        }
      } catch {
        // Keep polling through brief network loss.
      }
    }
    const t = setInterval(tick, 1000)
    void tick()
    return () => {
      stop = true
      clearInterval(t)
    }
  }, [id, status])

  async function cancel() {
    setCancelling(true)
    try {
      await api(`/charges/${id}/cancel`, { method: 'POST', body: {} })
    } catch {
      // If cancel fails because someone is paying, polling will show the result.
    }
    await stopEmitting()
    setCancelling(false)
    router.back()
  }

  if (status === 'paid' && receipt) return <Received receipt={receipt} />

  if (status !== 'open') {
    return (
      <Screen scroll={false} style={{ justifyContent: 'center' }}>
        <Text style={st.bigMuted}>{status === 'expired' ? 'Charge expired' : 'Charge cancelled'}</Text>
        <Button label="New sale" onPress={() => router.back()} />
      </Screen>
    )
  }

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 4, marginTop: 8 }}>
        <Text style={st.label}>TOTAL</Text>
        <Text style={st.amount} adjustsFontSizeToFit numberOfLines={1}>
          {formatFiat(amount, currency)}
        </Text>
        <Text style={st.currency}>{currency}</Text>
      </View>

      <TapPanel state={tap} />

      <View style={st.qrCard}>
        <View style={st.qrBg}>
          <QRCode value={url} size={200} backgroundColor="#FFFFFF" color="#000000" />
        </View>
        <Muted style={{ textAlign: 'center' }}>No NFC? The buyer scans this with Till Pay, or pastes the link.</Muted>
        <Button
          label={copied ? 'Link copied' : 'Copy payment link'}
          kind="ghost"
          onPress={() => void Clipboard.setStringAsync(url).then(() => setCopied(true))}
        />
      </View>

      <View style={st.waiting}>
        <Pulse />
        <Text style={st.waitingText}>Waiting for payment…</Text>
      </View>
      <Button label="Cancel" kind="secondary" onPress={cancel} loading={cancelling} />
    </Screen>
  )
}

function TapPanel({ state }: { state: TapState }) {
  if (state === 'ready') {
    return (
      <View style={[st.tap, { borderColor: C.green }]}>
        <Ionicons name="phone-portrait-outline" size={28} color={C.green} />
        <Text style={[st.tapText, { color: C.green }]}>Ready to tap. Hold the buyer’s phone to the back of this one.</Text>
      </View>
    )
  }
  if (state === 'off') {
    return (
      <View style={st.tap}>
        <Ionicons name="warning-outline" size={26} color={C.amber} />
        <View style={{ flex: 1, gap: 8 }}>
          <Text style={st.tapText}>NFC is off, so tap-to-pay is not available. The QR code still works.</Text>
          <Button label="Turn on NFC" kind="secondary" onPress={() => void openNfcSettings()} />
        </View>
      </View>
    )
  }
  if (state === 'none' || state === 'failed') {
    return (
      <View style={st.tap}>
        <Ionicons name="qr-code-outline" size={26} color={C.muted} />
        <Text style={st.tapText}>
          {state === 'none' ? 'This phone cannot act as a tap terminal. Use the QR code.' : 'Tap-to-pay could not start. Use the QR code.'}
        </Text>
      </View>
    )
  }
  return null
}

function Pulse() {
  const [v] = useState(() => new Animated.Value(0))
  useEffect(() => {
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: true }))
    a.start()
    return () => a.stop()
  }, [v])
  return (
    <View style={{ width: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: 18,
          height: 18,
          borderRadius: 9,
          backgroundColor: C.green,
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 2.4] }) }],
        }}
      />
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.green }} />
    </View>
  )
}

/** The success moment: full-screen green, the amount, and who paid with what. */
function Received({ receipt }: { receipt: Receipt }) {
  const [scale] = useState(() => new Animated.Value(0.6))
  useEffect(() => {
    Animated.spring(scale, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }).start()
  }, [scale])
  return (
    <Screen scroll={false} style={{ backgroundColor: C.green, justifyContent: 'center', alignItems: 'center' }}>
      <Animated.View style={{ transform: [{ scale }], alignItems: 'center', gap: 6 }}>
        <View style={st.tick}>
          <Ionicons name="checkmark" size={84} color={C.green} />
        </View>
        <Text style={st.receivedWord}>Received</Text>
        <Text style={st.receivedAmount} adjustsFontSizeToFit numberOfLines={1}>
          {formatFiat(receipt.fiatAmount, receipt.currency)}
        </Text>
        <Text style={st.receivedDetail}>
          Paid in {formatToken(receipt.paid.amount)} {receipt.paid.symbol}
          {receipt.received.symbol !== receipt.paid.symbol ? ` · you got ${formatToken(receipt.received.amount)} ${receipt.received.symbol}` : ''}
        </Text>
        <Text style={st.receivedDetail}>Confirmed on Solana devnet</Text>
      </Animated.View>
      <View style={{ position: 'absolute', left: 20, right: 20, bottom: 40, gap: 10 }}>
        <Button
          label="New sale"
          onPress={() => router.back()}
          style={{ backgroundColor: C.greenInk }}
          icon={<Ionicons name="add" size={22} color={C.green} />}
        />
        <Button label="View receipt" kind="ghost" onPress={() => router.replace({ pathname: '/receipt/[id]', params: { id: receipt.id } })} />
      </View>
    </Screen>
  )
}

const st = StyleSheet.create({
  label: { color: C.muted, fontSize: 14, fontWeight: '800', letterSpacing: 2 },
  amount: { color: C.fg, fontSize: 84, fontWeight: '900', letterSpacing: -2 },
  currency: { color: C.muted, fontSize: 18, fontWeight: '700' },
  bigMuted: { color: C.fg, fontSize: 34, fontWeight: '800', textAlign: 'center' },
  tap: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 16, borderRadius: 18, borderWidth: 2, borderColor: C.line, backgroundColor: C.card },
  tapText: { color: C.fg, fontSize: 16, fontWeight: '600', flex: 1, lineHeight: 22 },
  qrCard: { alignItems: 'center', gap: 10 },
  qrBg: { backgroundColor: '#fff', padding: 14, borderRadius: 20 },
  waiting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  waitingText: { color: C.fg, fontSize: 18, fontWeight: '700' },
  tick: { width: 132, height: 132, borderRadius: 66, backgroundColor: C.greenInk, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  receivedWord: { color: C.greenInk, fontSize: 40, fontWeight: '900' },
  receivedAmount: { color: C.greenInk, fontSize: 88, fontWeight: '900', letterSpacing: -2 },
  receivedDetail: { color: C.greenInk, fontSize: 17, fontWeight: '700', textAlign: 'center' },
})
