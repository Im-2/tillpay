import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'

import { api, ApiError, type Receipt } from './api'
import { useSession } from './session'
import { updateWidgetFromStats, type TodayStats } from './widget-data'

/** Receipts and today's total for the signed-in shop. Reloads whenever the screen comes into focus. */
export function useSalesData() {
  const session = useSession()
  const [receipts, setReceipts] = useState<Receipt[] | null>(null)
  const [today, setToday] = useState<TodayStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    if (!session.token) return
    setError(null)
    try {
      const tz = -new Date().getTimezoneOffset()
      const [r, t] = await Promise.all([api<{ receipts: Receipt[] }>('/receipts'), api<TodayStats>(`/stats/today?tz=${tz}`)])
      setReceipts(r.receipts)
      setToday(t)
      void updateWidgetFromStats(t)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load sales.')
    }
  }, [session.token])

  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load]),
  )

  const refresh = useCallback(async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }, [load])

  return { session, receipts, today, error, refreshing, refresh }
}
