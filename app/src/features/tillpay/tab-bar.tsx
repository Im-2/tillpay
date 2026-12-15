import Ionicons from '@expo/vector-icons/Ionicons'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { T } from './theme'
import { Press } from './ui'

const ICONS: Record<string, { on: keyof typeof Ionicons.glyphMap; off: keyof typeof Ionicons.glyphMap; label: string }> = {
  index: { on: 'home', off: 'home-outline', label: 'Home' },
  sales: { on: 'receipt', off: 'receipt-outline', label: 'Sales and receipts' },
  sell: { on: 'keypad', off: 'keypad', label: 'Charge' },
  pay: { on: 'phone-portrait', off: 'phone-portrait-outline', label: 'Pay' },
  shop: { on: 'settings', off: 'settings-outline', label: 'Settings' },
}

/** Floating translucent pill. The chosen tab is a white circle; the centre Charge button is blue. */
interface TabBarProps {
  state: { index: number; routes: { key: string; name: string }[] }
  emitter: { emit: (e: { type: 'tabPress'; target: string; canPreventDefault: true }) => { defaultPrevented: boolean } }
  navigateToTab: (routeKey: string) => void
}

export function FloatingTabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets()
  return (
    <View pointerEvents="box-none" style={[st.wrap, { bottom: Math.max(insets.bottom, 12) + 8 }]}>
      <View style={st.pill}>
        {state.routes.map((route, i) => {
          const meta = ICONS[route.name]
          if (!meta) return null
          const focused = state.index === i
          const centre = route.name === 'sell'
          const go = () => {
            const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
            if (!focused && !e.defaultPrevented) navigateToTab(route.key)
          }
          return (
            <Press key={route.key} onPress={go} label={meta.label} role="tab" innerStyle={[st.item, focused && !centre && st.itemOn, centre && st.centre]}>
              <Ionicons name={focused ? meta.on : meta.off} size={centre ? 26 : 24} color={centre ? '#FFFFFF' : focused ? T.ink : '#E9E9EE'} />
            </Press>
          )
        })}
      </View>
    </View>
  )
}

const st = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 8,
    borderRadius: 999,
    backgroundColor: T.glass,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  item: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  itemOn: { backgroundColor: '#FFFFFF' },
  centre: { backgroundColor: T.blue, width: 56, height: 56, borderRadius: 28 },
})
