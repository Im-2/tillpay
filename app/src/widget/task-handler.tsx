import Constants from 'expo-constants'
import * as SecureStore from 'expo-secure-store'
import type { WidgetTaskHandlerProps } from 'react-native-android-widget'

import { cacheStats, readCachedStats, type TodayStats } from '@/features/tillpay/widget-data'
import { SalesWidget } from './sales-widget'

const API_URL: string = (Constants.expoConfig?.extra?.apiUrl as string | undefined) ?? 'https://tillpay-pi.vercel.app'

/** Runs headless when the widget is added or its 30-minute update fires. */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (props.widgetAction === 'WIDGET_DELETED') return
  props.renderWidget(<SalesWidget stats={readCachedStats()} />)
  try {
    const raw = SecureStore.getItem('tillpay.session')
    const token = raw ? (JSON.parse(raw) as { token?: string }).token : null
    if (!token) return
    const tz = -new Date().getTimezoneOffset()
    const res = await fetch(`${API_URL}/stats/today?tz=${tz}`, { headers: { authorization: `Bearer ${token}` } })
    if (!res.ok) return
    cacheStats((await res.json()) as TodayStats)
    props.renderWidget(<SalesWidget stats={readCachedStats()} />)
  } catch {
    // Offline: the cached numbers stay on screen.
  }
}
