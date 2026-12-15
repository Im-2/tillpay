import Ionicons from '@expo/vector-icons/Ionicons'
import * as Clipboard from 'expo-clipboard'
import { useKeepAwake } from 'expo-keep-awake'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, StyleSheet, Text, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import QRCode from 'react-native-qrcode-svg'

import { api, type ChargeStatus, type Fiat, type Receipt } from '@/features/tillpay/api'
import { canEmulate, nfcState, openNfcSettings, startEmitting } from '@/features/tillpay/nfc'
import { announceReceived } from '@/features/tillpay/speak'
import { T } from '@/features/tillpay/theme'
import { Button, Card, FadeIn, IconBadge, Muted, Screen, StatusChip, formatFiat, formatToken } from '@/features/tillpay/ui'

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
        <Card>
          <IconBadge name={status === 'expired' ? 'time' : 'close'} color={T.sub} />
          <Text style={st.bigTitle}>{status === 'expired' ? 'Charge expired' : 'Charge cancelled'}</Text>
          <Muted>Nothing was paid. Start a new sale when you are ready.</Muted>
          <Button label="New sale" onPress={() => router.back()} />
        </Card>
      </Screen>
    )
  }

  return (
    <Screen>
      <FadeIn style={{ alignItems: 'center', gap: 2, marginTop: 8 }}>
        <Muted>Total</Muted>
        <Text style={st.amount} adjustsFontSizeToFit numberOfLines={1}>
          {formatFiat(amount, currency)}
        </Text>
        <Muted>{currency}</Muted>
      </FadeIn>

      <Card style={{ alignItems: 'center', gap: 16, paddingVertical: 28 }}>
        <TapAnimation active={tap === 'ready'} />
        <TapMessage state={tap} />
      </Card>

      <Card delay={80} style={{ alignItems: 'center' }}>
        <View style={st.qrBg}>
          <QRCode value={url} size={190} backgroundColor="#FFFFFF" color="#0B0B0F" />
        </View>
        <Muted style={{ textAlign: 'center' }}>No NFC? The buyer scans this with Till Pay, or pastes the link.</Muted>
        <Button
          label={copied ? 'Link copied' : 'Copy payment link'}
          kind="secondary"
          icon={<Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color={T.ink} />}
          onPress={() => void Clipboard.setStringAsync(url).then(() => setCopied(true))}
        />
      </Card>

      <View style={st.waiting}>
        <Pulse />
        <Text style={st.waitingText}>Waiting for payment…</Text>
      </View>
      <Button label="Cancel" kind="ghost" onPress={cancel} loading={cancelling} />
    </Screen>
  )
}

/** A payment-card icon slides toward a phone outline while soft rings pulse around the phone. */
function TapAnimation({ active }: { active: boolean }) {
  const [slide] = useState(() => new Animated.Value(0))
  const [ring] = useState(() => new Animated.Value(0))
  useEffect(() => {
    const a = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(slide, { toValue: 1, duration: 1300, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.delay(400),
          Animated.timing(slide, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]),
        Animated.timing(ring, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]),
    )
    a.start()
    return () => a.stop()
  }, [slide, ring])
  const ringStyle = (offset: number) => ({
    position: 'absolute' as const,
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    borderColor: active ? T.blue : T.sub,
    opacity: ring.interpolate({ inputRange: [0, offset, 1], outputRange: [0, 0.5, 0], extrapolate: 'clamp' }),
    transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.9] }) }],
  })
  return (
    <View style={st.anim} accessibilityLabel="A card sliding toward a phone">
      <Animated.View style={ringStyle(0.3)} />
      <Animated.View style={ringStyle(0.55)} />
      <Animated.View
        style={{
          position: 'absolute',
          left: 20,
          opacity: slide.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
          transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 74] }) }],
        }}
      >
        <IconBadge name="card" size={48} color={T.purple} />
      </Animated.View>
      <View style={{ position: 'absolute', right: 28 }}>
        <Ionicons name="phone-portrait-outline" size={84} color={active ? T.blue : T.sub} />
      </View>
    </View>
  )
}

function TapMessage({ state }: { state: TapState }) {
  if (state === 'ready') {
    return (
      <>
        <Text style={st.tapTitle}>Tap a phone here</Text>
        <Muted style={{ textAlign: 'center' }}>Hold the buyer’s phone to the back of this one.</Muted>
      </>
    )
  }
  if (state === 'off') {
    return (
      <>
        <StatusChip tone="warn" icon="warning" label="NFC is off" />
        <Muted style={{ textAlign: 'center' }}>Tap-to-pay is not available. The QR code below still works.</Muted>
        <Button label="Turn on NFC" kind="secondary" onPress={() => void openNfcSettings()} />
      </>
    )
  }
  if (state === 'none' || state === 'failed') {
    return (
      <>
        <StatusChip tone="plain" icon="qr-code" label="Use the QR code" />
        <Muted style={{ textAlign: 'center' }}>
          {state === 'none' ? 'This phone cannot act as a tap terminal. Use the QR code.' : 'Tap-to-pay could not start. Use the QR code.'}
        </Muted>
      </>
    )
  }
  return <Muted>Getting ready…</Muted>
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
          backgroundColor: T.blue,
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 2.4] }) }],
        }}
      />
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: T.blue }} />
    </View>
  )
}

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** The success moment: soft mint screen, a tick that draws itself, and the amount counting up. */
function Received({ receipt }: { receipt: Receipt }) {
  const target = Number(receipt.fiatAmount)
  const [pop] = useState(() => new Animated.Value(0.7))
  const [draw] = useState(() => new Animated.Value(90))
  const [count] = useState(() => new Animated.Value(0))
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const id = count.addListener(({ value }) => setShown(value))
    Animated.parallel([
      Animated.spring(pop, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true }),
      Animated.timing(draw, { toValue: 0, duration: 600, delay: 150, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(count, { toValue: target, duration: 900, delay: 100, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
    ]).start()
    return () => count.removeListener(id)
  }, [pop, draw, count, target])
  return (
    <Screen scroll={false} bg={T.mint} style={{ justifyContent: 'center', alignItems: 'center' }}>
      <Animated.View style={{ transform: [{ scale: pop }], alignItems: 'center', gap: 8 }}>
        <View style={st.tick}>
          <Svg width={132} height={132} viewBox="0 0 132 132">
            <AnimatedPath d="M40 68 L59 87 L94 46" stroke={T.green} strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" fill="none" strokeDasharray={90} strokeDashoffset={draw} />
          </Svg>
        </View>
        <Text style={st.receivedWord}>Received</Text>
        <Text style={st.receivedAmount} adjustsFontSizeToFit numberOfLines={1}>
          {formatFiat(shown, receipt.currency)}
        </Text>
        <Text style={st.receivedDetail}>
          Paid in {formatToken(receipt.paid.amount)} {receipt.paid.symbol}
          {receipt.received.symbol !== receipt.paid.symbol ? ` · you got ${formatToken(receipt.received.amount)} ${receipt.received.symbol}` : ''}
        </Text>
        <Text style={st.receivedSub}>Confirmed on Solana devnet</Text>
      </Animated.View>
      <View style={{ position: 'absolute', left: 20, right: 20, bottom: 40, gap: 8 }}>
        <Button label="New sale" onPress={() => router.back()} icon={<Ionicons name="add" size={22} color="#FFFFFF" />} />
        <Button label="View receipt" kind="secondary" onPress={() => router.replace({ pathname: '/receipt/[id]', params: { id: receipt.id } })} />
      </View>
    </Screen>
  )
}

const st = StyleSheet.create({
  amount: { color: T.ink, fontSize: 68, fontWeight: '800', letterSpacing: -2 },
  bigTitle: { color: T.ink, fontSize: 26, fontWeight: '800' },
  tapTitle: { color: T.ink, fontSize: 22, fontWeight: '800' },
  anim: { width: 240, height: 110, alignItems: 'center', justifyContent: 'center' },
  qrBg: { backgroundColor: '#fff', padding: 10, borderRadius: 20 },
  waiting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 4 },
  waitingText: { color: T.ink, fontSize: 16, fontWeight: '600' },
  tick: { width: 132, height: 132, borderRadius: 66, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: 12, ...T.shadow },
  receivedWord: { color: T.green, fontSize: 22, fontWeight: '700' },
  receivedAmount: { color: T.ink, fontSize: 72, fontWeight: '800', letterSpacing: -2 },
  receivedDetail: { color: T.ink, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  receivedSub: { color: T.green, fontSize: 14, fontWeight: '600' },
})
