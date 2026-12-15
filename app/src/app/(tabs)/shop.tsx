import { CameraView, useCameraPermissions } from 'expo-camera'
import { router, useFocusEffect } from 'expo-router'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useCallback, useEffect, useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'

import { api, ApiError, PAYOUT_LABEL, type Fiat, type Payout, type Shop } from '@/features/tillpay/api'
import { parsePairingCode } from '@/features/tillpay/pay-link'
import { registerForSalePush } from '@/features/tillpay/push'
import { clearSession, saveSession, useSession } from '@/features/tillpay/session'
import { isUserCancel, toBase64 } from '@/features/tillpay/tx'
import { signInInSession, type WalletSession } from '@/features/tillpay/wallet-session'
import { useSeekerOwner } from '@/features/tillpay/skr'
import { T } from '@/features/tillpay/theme'
import { Button, Card, Chip, ErrorText, IconBadge, Muted, Press, Screen, StatusChip, Title } from '@/features/tillpay/ui'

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
    let result: { address: string; message: string; payload: Uint8Array } | undefined
    try {
      // One wallet session for connect + challenge + signature (see wallet-session.ts).
      const signed = await wallet.connectAnd((w) =>
        signInInSession(w as unknown as WalletSession, wallet, async (addr) => {
          const ch = await api<{ message: string }>('/auth/challenge', { body: { wallet: addr }, auth: false })
          return ch.message
        }).then((r) => {
          result = r
        }) as never,
      )
      void signed
      if (!result) throw new Error('The wallet did not sign.')
      const res = await api<{ token: string; shop: Shop | null }>('/auth/verify', {
        body: { wallet: result.address, message: result.message, signature: toBase64(result.payload) },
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
    <Screen tabs>
      <Title>Settings</Title>
      <Card>
        <IconBadge name="wallet" />
        <Text style={st.cardTitle}>I own a shop</Text>
        <Muted>Sign in with your wallet. Sales are paid to this wallet, and only it can refund.</Muted>
        <Button label="Sign in with wallet" onPress={() => void signIn()} loading={busy} />
      </Card>
      <Card delay={80}>
        <IconBadge name="people" color={T.purple} />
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
  const [faucet, setFaucet] = useState<{ busy: boolean; msg: string | null }>({ busy: false, msg: null })
  const seeker = useSeekerOwner(shop?.ownerWallet ?? wallet.account?.address)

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
    <Screen tabs>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <IconBadge name="storefront" size={52} />
        <View style={{ flex: 1, gap: 4 }}>
          <Title>{shop ? shop.name : 'Set up your shop'}</Title>
          <Muted>Owner wallet {shortAddr(shop?.ownerWallet ?? wallet.account?.address ?? '')}</Muted>
          {seeker === 'yes' && <StatusChip tone="info" icon="phone-portrait" label="Seeker owner" />}
        </View>
      </View>

      <Card>
        <Text style={st.label}>Shop name</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Corner Shop" placeholderTextColor={T.sub} style={st.input} maxLength={40} />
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
        {msg && <StatusChip tone="good" icon="checkmark" label={msg} />}
        <ErrorText>{error}</ErrorText>
      </Card>

      {shop && (
        <Card>
          <Text style={st.cardTitle}>Staff phones</Text>
          <Muted>Staff take payments on their own phone. The money always goes to your wallet, and staff cannot refund.</Muted>
          {devices.map((d) => (
            <View key={d.id} style={st.deviceRow}>
              <IconBadge name="person" color={T.purple} size={40} />
              <Text style={st.deviceName}>{d.name}</Text>
              <Press
                label={`Remove ${d.name}`}
                onPress={async () => {
                  await api(`/devices/${d.id}`, { method: 'DELETE' }).catch(() => undefined)
                  void refreshDevices()
                }}
                innerStyle={st.removePill}
              >
                <Text style={{ color: T.red, fontWeight: '700' }}>Remove</Text>
              </Press>
            </View>
          ))}
          {pairing ? (
            <View style={{ alignItems: 'center', gap: 10 }}>
              <View style={{ backgroundColor: '#fff', padding: 10, borderRadius: 20 }}>
                <QRCode value={pairing.link} size={190} color="#0B0B0F" />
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
          <IconBadge name="gift" color={T.purple} />
          <Text style={st.cardTitle}>Test money</Text>
          <Muted>Free devnet SOL and test tokens for the connected wallet, so you can try a payment.</Muted>
          <Button
            label="Get test money"
            kind="secondary"
            loading={faucet.busy}
            onPress={async () => {
              const addr = wallet.account?.address ?? shop.ownerWallet
              setFaucet({ busy: true, msg: null })
              try {
                await api('/faucet', { body: { wallet: addr }, auth: false })
                setFaucet({ busy: false, msg: 'Test money sent.' })
              } catch (e) {
                setFaucet({ busy: false, msg: e instanceof ApiError ? e.message : 'Could not send test money.' })
              }
            }}
          />
          {faucet.msg && <Muted>{faucet.msg}</Muted>}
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
    <Screen tabs>
      <Title>{session.shop?.name}</Title>
      <Card>
        <Text style={st.cardTitle}>Staff phone</Text>
        <Muted>
          This phone takes payments for {session.shop?.name} as “{session.deviceName}”. Every sale is paid to the owner’s wallet. Only the owner can refund.
        </Muted>
      </Card>
      <Button label="Take a payment" onPress={() => router.push('/sell')} />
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
      router.replace('/sell')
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
        <TextInput value={name} onChangeText={setName} placeholder="Till 2" placeholderTextColor={T.sub} style={st.input} maxLength={30} />
        <Text style={st.label}>Pairing code</Text>
        <TextInput value={code} onChangeText={setCode} placeholder="Scan or paste" placeholderTextColor={T.sub} autoCapitalize="none" style={st.input} />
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
  cardTitle: { color: T.ink, fontSize: 19, fontWeight: '800' },
  label: { color: T.subText, fontSize: 13, fontWeight: '600', marginTop: 4 },
  input: { backgroundColor: T.bg, color: T.ink, borderRadius: T.radius.md, paddingHorizontal: 16, minHeight: 52, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  deviceRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  deviceName: { color: T.ink, fontSize: 16, fontWeight: '600', flex: 1 },
  removePill: { minHeight: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: T.redTint, alignItems: 'center', justifyContent: 'center' },
})
