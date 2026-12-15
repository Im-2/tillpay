import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { router, useFocusEffect } from 'expo-router'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useCallback, useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'

import { api, ApiError, PAYOUT_LABEL, type Fiat, type Payout, type Shop } from '@/features/tillpay/api'
import { parsePairingCode } from '@/features/tillpay/pay-link'
import { registerForSalePush } from '@/features/tillpay/push'
import { clearSession, saveSession, useSession } from '@/features/tillpay/session'
import { isUserCancel, toBase64 } from '@/features/tillpay/tx'
import { Button, C, Card, Chip, ErrorText, Muted, Screen, Title } from '@/features/tillpay/ui'

const CURRENCIES: Fiat[] = ['USD', 'EUR', 'GBP', 'INR', 'NGN']
const PAYOUTS: Payout[] = ['tUSDC', 'SOL', 'tSKR', 'keep']

export default function ShopTab() {
  const session = useSession()
  if (!session.token) return <SignedOut />
  if (session.role === 'attendant') return <AttendantView />
  return <OwnerView />
}

function SignedOut() {
  const wallet = useMobileWallet()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)

  async function signIn() {
    setBusy(true)
    setError(null)
    try {
      const account = wallet.account ?? (await wallet.connect())
      const addr = (account as { address: string }).address
      const ch = await api<{ message: string }>('/auth/challenge', { body: { wallet: addr }, auth: false })
      const signed = await wallet.signMessages(new TextEncoder().encode(ch.message))
      const res = await api<{ token: string; shop: Shop | null }>('/auth/verify', {
        body: { wallet: addr, message: ch.message, signature: toBase64(new Uint8Array(signed as Uint8Array)) },
        auth: false,
      })
      saveSession({ token: res.token, role: 'owner', shop: res.shop })
    } catch (e) {
      if (!isUserCancel(e)) setError(e instanceof ApiError ? e.message : `Sign-in failed: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  if (joining) return <JoinShop onCancel={() => setJoining(false)} />

  return (
    <Screen>
      <Title>Your shop</Title>
      <Card>
        <Text style={st.cardTitle}>I own a shop</Text>
        <Muted>Sign in with your wallet. Sales are paid to this wallet, and only it can refund.</Muted>
        <Button label="Sign in with wallet" onPress={() => void signIn()} loading={busy} />
      </Card>
      <Card>
        <Text style={st.cardTitle}>I work at a shop</Text>
        <Muted>Scan the pairing code on the owner’s phone. You can take payments; the money goes to the owner.</Muted>
        <Button label="Join as staff" kind="secondary" onPress={() => setJoining(true)} />
      </Card>
      <ErrorText>{error}</ErrorText>
    </Screen>
  )
}

function OwnerView() {
  const session = useSession()
  const wallet = useMobileWallet()
  const shop = session.shop
  const [name, setName] = useState(shop?.name ?? '')
  const [currency, setCurrency] = useState<Fiat>(shop?.currency ?? 'USD')
  const [payout, setPayout] = useState<Payout>(shop?.payout ?? 'tUSDC')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pairing, setPairing] = useState<{ link: string; expiresAt: number } | null>(null)
  const [devices, setDevices] = useState<{ id: string; name: string }[]>([])
  const [push, setPush] = useState<string | null>(null)

  const refreshDevices = useCallback(async () => {
    if (!shop) return
    try {
      setDevices((await api<{ devices: { id: string; name: string }[] }>('/devices')).devices)
    } catch {
      // Not critical; list stays as it was.
    }
  }, [shop])

  useFocusEffect(
    useCallback(() => {
      void refreshDevices()
    }, [refreshDevices]),
  )

  useEffect(() => {
    if (!pairing) return
    const t = setTimeout(() => {
      setPairing(null)
      void refreshDevices()
    }, Math.max(0, pairing.expiresAt - Date.now()))
    return () => clearTimeout(t)
  }, [pairing, refreshDevices])

  async function save() {
    setSaving(true)
    setError(null)
    setMsg(null)
    try {
      const res = await api<{ shop: Shop }>('/shops/me', { method: 'PUT', body: { name, currency, payout } })
      saveSession({ ...session, shop: res.shop })
      setMsg(shop ? 'Saved.' : 'Shop ready. Go to Charge to take a payment.')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Screen>
      <Title>{shop ? shop.name : 'Set up your shop'}</Title>
      <Muted>Owner wallet {shortAddr(shop?.ownerWallet ?? wallet.account?.address ?? '')}</Muted>

      <Card>
        <Text style={st.label}>Shop name</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Corner Shop" placeholderTextColor={C.muted} style={st.input} maxLength={40} />
        <Text style={st.label}>Prices in</Text>
        <View style={st.chips}>
          {CURRENCIES.map((c) => (
            <Chip key={c} label={c} selected={currency === c} onPress={() => setCurrency(c)} />
          ))}
        </View>
        <Text style={st.label}>You receive</Text>
        <View style={st.chips}>
          {PAYOUTS.map((p) => (
            <Chip key={p} label={PAYOUT_LABEL[p]} selected={payout === p} onPress={() => setPayout(p)} />
          ))}
        </View>
        <Muted>
          {payout === 'keep'
            ? 'Buyers pay you directly in whatever accepted token they choose.'
            : `Whatever the buyer pays with, you get ${PAYOUT_LABEL[payout]}. On devnet the Till Pay treasury stands in for a swap.`}
        </Muted>
        <Button label={shop ? 'Save' : 'Create shop'} onPress={() => void save()} loading={saving} disabled={!name.trim()} />
        {msg && <Text style={{ color: C.green, fontSize: 15 }}>{msg}</Text>}
        <ErrorText>{error}</ErrorText>
      </Card>

      {shop && (
        <Card>
          <Text style={st.cardTitle}>Staff phones</Text>
          <Muted>Staff take payments on their own phone. The money always goes to your wallet, and staff cannot refund.</Muted>
          {devices.map((d) => (
            <View key={d.id} style={st.deviceRow}>
              <Ionicons name="phone-portrait-outline" size={20} color={C.fg} />
              <Text style={st.deviceName}>{d.name}</Text>
              <Pressable
                hitSlop={8}
                onPress={async () => {
                  await api(`/devices/${d.id}`, { method: 'DELETE' }).catch(() => undefined)
                  void refreshDevices()
                }}
              >
                <Text style={{ color: C.red, fontWeight: '700' }}>Remove</Text>
              </Pressable>
            </View>
          ))}
          {pairing ? (
            <View style={{ alignItems: 'center', gap: 10 }}>
              <View style={{ backgroundColor: '#fff', padding: 14, borderRadius: 18 }}>
                <QRCode value={pairing.link} size={200} />
              </View>
              <Muted style={{ textAlign: 'center' }}>On the staff phone: Shop → Join as staff → scan. Works once, for 10 minutes.</Muted>
              <Button label="Done" kind="secondary" onPress={() => { setPairing(null); void refreshDevices() }} style={{ alignSelf: 'stretch' }} />
            </View>
          ) : (
            <Button
              label="Add a staff phone"
              kind="secondary"
              onPress={async () => {
                try {
                  setPairing(await api<{ link: string; expiresAt: number }>('/shops/pairing', { method: 'POST', body: {} }))
                } catch (e) {
                  setError(e instanceof ApiError ? e.message : 'Could not create a pairing code.')
                }
              }}
            />
          )}
        </Card>
      )}

      {shop && (
        <Card>
          <Text style={st.cardTitle}>Sale alerts</Text>
          <Muted>Get a notification on this phone for every sale, including ones your staff take.</Muted>
          <Button
            label="Turn on sale alerts"
            kind="secondary"
            onPress={async () => {
              setPush(null)
              try {
                await registerForSalePush()
                setPush('Sale alerts are on for this phone.')
              } catch (e) {
                setPush((e as Error).message)
              }
            }}
          />
          {push && <Muted>{push}</Muted>}
        </Card>
      )}

      <Button
        label="Sign out"
        kind="ghost"
        onPress={() => {
          clearSession()
          void wallet.disconnect().catch(() => undefined)
        }}
      />
    </Screen>
  )
}

function AttendantView() {
  const session = useSession()
  return (
    <Screen>
      <Title>{session.shop?.name}</Title>
      <Card>
        <Text style={st.cardTitle}>Staff phone</Text>
        <Muted>
          This phone takes payments for {session.shop?.name} as “{session.deviceName}”. Every sale is paid to the owner’s wallet. Only the owner can refund.
        </Muted>
      </Card>
      <Button label="Take a payment" onPress={() => router.push('/')} />
      <Button label="Leave this shop" kind="ghost" onPress={() => clearSession()} />
    </Screen>
  )
}

export function JoinShop({ onCancel, initialCode }: { onCancel?: () => void; initialCode?: string }) {
  const [code, setCode] = useState(initialCode ?? '')
  const [name, setName] = useState('')
  const [scanning, setScanning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [permission, requestPermission] = useCameraPermissions()

  async function join() {
    const parsed = parsePairingCode(code)
    if (!parsed) return setError('That is not a Till Pay pairing code.')
    setBusy(true)
    setError(null)
    try {
      const res = await api<{ token: string; shop: Shop; device: { name: string } }>('/devices/pair', {
        body: { code: parsed, name: name.trim() || 'Staff' },
        auth: false,
      })
      saveSession({ token: res.token, role: 'attendant', shop: res.shop, deviceName: res.device.name })
      router.replace('/')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not join.')
    } finally {
      setBusy(false)
    }
  }

  if (scanning) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <CameraView
          style={{ flex: 1 }}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            if (parsePairingCode(data)) {
              setCode(data)
              setScanning(false)
            }
          }}
        />
        <View style={{ position: 'absolute', left: 20, right: 20, bottom: 40 }}>
          <Button label="Close" kind="secondary" onPress={() => setScanning(false)} />
        </View>
      </View>
    )
  }

  return (
    <Screen>
      <Title>Join a shop</Title>
      <Card>
        <Text style={st.label}>Your name (shown to the owner)</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Till 2" placeholderTextColor={C.muted} style={st.input} maxLength={30} />
        <Text style={st.label}>Pairing code</Text>
        <TextInput value={code} onChangeText={setCode} placeholder="Scan or paste" placeholderTextColor={C.muted} autoCapitalize="none" style={st.input} />
        <Button
          label="Scan pairing QR"
          kind="secondary"
          onPress={async () => {
            if (!permission?.granted && !(await requestPermission()).granted) return setError('Camera permission is needed to scan.')
            setScanning(true)
          }}
        />
        <Button label="Join" onPress={() => void join()} loading={busy} disabled={!code} />
        <ErrorText>{error}</ErrorText>
      </Card>
      {onCancel && <Button label="Back" kind="ghost" onPress={onCancel} />}
    </Screen>
  )
}

const shortAddr = (a: string) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '')

const st = StyleSheet.create({
  cardTitle: { color: C.fg, fontSize: 20, fontWeight: '800' },
  label: { color: C.muted, fontSize: 14, fontWeight: '700', marginTop: 4 },
  input: { backgroundColor: C.bg, color: C.fg, borderRadius: 14, padding: 14, fontSize: 17, borderWidth: 1, borderColor: C.line },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  deviceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line },
  deviceName: { color: C.fg, fontSize: 17, fontWeight: '600', flex: 1 },
})
