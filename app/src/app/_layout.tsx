import '../global.css'

import { Stack } from 'expo-router/stack'
import { StatusBar } from 'expo-status-bar'

import { AppProviders } from '@/features/core/data-access/app-providers'
import { loadSession } from '@/features/tillpay/session'
import { T } from '@/features/tillpay/theme'

loadSession()

export default function Layout() {
  return (
    <AppProviders>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: T.bg }, animation: 'fade' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="charge/[id]" options={{ gestureEnabled: false }} />
        <Stack.Screen name="pay/[id]" />
        <Stack.Screen name="receipt/[id]" />
        <Stack.Screen name="pair/[code]" />
      </Stack>
    </AppProviders>
  )
}
