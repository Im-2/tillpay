import { createMMKV } from 'react-native-mmkv'
import { Platform } from 'react-native'
import { requestWidgetUpdate } from 'react-native-android-widget'
import { createElement } from 'react'

import { SalesWidget } from '@/widget/sales-widget'

export interface TodayStats {
  shopName: string
  currency: string
  total: string
  count: number
  day: string
}

const storage = createMMKV({ id: 'tillpay-widget' })
const KEY = 'today'

export function readCachedStats(): (TodayStats & { updatedAt: number }) | null {
  const raw = storage.getString(KEY)
  return raw ? JSON.parse(raw) : null
}

export function cacheStats(stats: TodayStats) {
  storage.set(KEY, JSON.stringify({ ...stats, updatedAt: Date.now() }))
}

/** Called whenever the app has fresh numbers, so the home screen widget matches. */
export async function updateWidgetFromStats(stats: TodayStats) {
  cacheStats(stats)
  if (Platform.OS !== 'android') return
  await requestWidgetUpdate({
    widgetName: 'TodaySales',
    renderWidget: () => createElement(SalesWidget, { stats: readCachedStats() }),
  }).catch(() => undefined)
}
