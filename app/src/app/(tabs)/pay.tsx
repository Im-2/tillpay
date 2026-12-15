import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'

import { describeNfcError, nfcState, openNfcSettings, readOneUri, type NfcState } from '@/features/tillpay/nfc'
import { parseChargeId } from '@/features/tillpay/pay-link'
import { T } from '@/features/tillpay/theme'
import { Button, Card, ErrorText, IconBadge, Muted, Screen, StatusChip, Title } from '@/features/tillpay/ui'

export default function PayTab() {
  const [nfc, setNfc] = useState<NfcState | null>(null)
  const [nfcError, setNfcError] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [link, setLink] = useState('')
  const [linkError, setLinkError] = useState<string | null>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const handled = useRef(false)

  const open = useCallback((raw: string) => {
    const id = parseChargeId(raw)
    if (!id) return false
    if (handled.current) return true
    handled.current = true
    setScanning(false)
    router.push({ pathname: '/pay/[id]', params: { id } })
    return true
  }, [])

  // Listen for a tap for as long as this tab is in front.
  useFocusEffect(
    useCallback(() => {
      handled.current = false
      const ctrl = new AbortController()
      ;(async () => {
        const state = await nfcState()
        setNfc(state)
        if (state.kind !== 'ready') return
        while (!ctrl.signal.aborted) {
          try {
            const uri = await readOneUri(ctrl.signal)
            if (open(uri)) return
            setNfcError('That was not a Till Pay payment.')
          } catch (e) {
            if (ctrl.signal.aborted) return
            setNfcError(describeNfcError(e))
            await new Promise((r) => setTimeout(r, 800))
          }
        }
      })()
      return () => ctrl.abort()
    }, [open]),
  )

  if (scanning) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            if (!open(data)) setLinkError('That QR code is not a Till Pay payment.')
          }}
        />
        <View style={st.scanOverlay}>
          <Text style={st.scanText}>Point at the QR code on the seller’s phone</Text>
          <Button label="Close" kind="secondary" onPress={() => setScanning(false)} />
        </View>
      </View>
    )
  }

  return (
    <Screen tabs>
      <Title>Pay</Title>
      <Card style={{ alignItems: 'center', paddingVertical: 28, gap: 12 }}>
        <IconBadge name="phone-portrait" size={64} color={nfc?.kind === 'ready' ? T.blue : T.sub} />
        {nfc?.kind === 'ready' && <Text style={st.big}>Hold your phone to the seller’s phone</Text>}
        {nfc?.kind === 'disabled' && (
          <>
            <Text style={st.big}>Turn on NFC to tap and pay</Text>
            <Button label="Open NFC settings" kind="secondary" onPress={() => void openNfcSettings()} />
          </>
        )}
        {nfc?.kind === 'unsupported' && <Text style={st.big}>This phone has no NFC. Scan the QR code instead.</Text>}
        {nfc === null && <Muted>Checking NFC…</Muted>}
        {nfc?.kind === 'ready' && <StatusChip tone="good" icon="radio" label="Listening for a tap" />}
        <ErrorText>{nfcError}</ErrorText>
      </Card>

      <Button
        label="Scan QR code"
        icon={<Ionicons name="qr-code-outline" size={22} color="#FFFFFF" />}
        onPress={async () => {
          handled.current = false
          if (!permission?.granted) {
            const r = await requestPermission()
            if (!r.granted) return setLinkError('Camera permission is needed to scan.')
          }
          setScanning(true)
        }}
      />

      <Card delay={80}>
        <Muted>Or paste a payment link</Muted>
        <TextInput
          value={link}
          onChangeText={(t) => {
            setLink(t)
            setLinkError(null)
          }}
          placeholder="https://…/pay/…"
          placeholderTextColor={T.sub}
          autoCapitalize="none"
          autoCorrect={false}
          style={st.input}
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="Paste" kind="secondary" style={{ flex: 1 }} onPress={async () => setLink((await Clipboard.getStringAsync()).trim())} />
          <Button
            label="Open"
            style={{ flex: 1 }}
            disabled={!link}
            onPress={() => {
              handled.current = false
              if (!open(link)) setLinkError('That is not a Till Pay payment link.')
            }}
          />
        </View>
        <ErrorText>{linkError}</ErrorText>
      </Card>
    </Screen>
  )
}

const st = StyleSheet.create({
  big: { color: T.ink, fontSize: 21, fontWeight: '800', textAlign: 'center' },
  input: { backgroundColor: T.bg, color: T.ink, borderRadius: T.radius.md, paddingHorizontal: 16, minHeight: 52, fontSize: 16 },
  scanOverlay: { position: 'absolute', left: 20, right: 20, bottom: 40, gap: 12 },
  scanText: { color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center', textShadowColor: '#000', textShadowRadius: 6 },
})
