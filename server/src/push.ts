import type { Kv } from './store.js'

export interface PushMessage {
  to: string
  title: string
  body: string
  data?: Record<string, unknown>
}

export type PushSender = (messages: PushMessage[]) => Promise<void>

/** Expo push service. No credentials needed on our side; FCM keys live with Expo. */
export const expoPushSender: PushSender = async (messages) => {
  if (!messages.length) return
  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(messages.map((m) => ({ ...m, sound: 'default', priority: 'high', channelId: 'sales' }))),
    signal: AbortSignal.timeout(4000),
  })
  if (!res.ok) throw new Error(`Expo push returned ${res.status}`)
}

const SYMBOL: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', INR: '₹', NGN: '₦' }

export async function pushToShopOwner(
  deps: { kv: Kv; push: PushSender },
  shopId: string,
  receipt: {
    id: string
    fiatAmount: string
    currency: string
    paid: { symbol: string }
    takenBy: { role: string; deviceName?: string }
  },
) {
  const tokens = await deps.kv.smembers(`push:${shopId}`)
  if (!tokens.length) return
  const who = receipt.takenBy.role === 'attendant' ? `Taken by ${receipt.takenBy.deviceName}` : 'Taken on your phone'
  await deps.push(
    tokens.map((to) => ({
      to,
      title: `Received ${SYMBOL[receipt.currency] ?? ''}${receipt.fiatAmount} ${receipt.currency}`,
      body: `${who} · paid in ${receipt.paid.symbol}`,
      data: { receiptId: receipt.id },
    })),
  )
}
