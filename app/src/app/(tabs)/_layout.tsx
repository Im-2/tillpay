import { Tabs } from 'expo-router/js-tabs'

import { FloatingTabBar } from '@/features/tillpay/tab-bar'
import { T } from '@/features/tillpay/theme'

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: T.bg }, tabBarHideOnKeyboard: true }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="sales" options={{ title: 'Sales' }} />
      <Tabs.Screen name="sell" options={{ title: 'Charge' }} />
      <Tabs.Screen name="pay" options={{ title: 'Pay' }} />
      <Tabs.Screen name="shop" options={{ title: 'Settings' }} />
    </Tabs>
  )
}
