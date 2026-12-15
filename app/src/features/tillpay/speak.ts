import * as Haptics from 'expo-haptics'
import * as Speech from 'expo-speech'

import type { Fiat } from './api'

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

export function numberToWords(n: number): string {
  if (n < 20) return ONES[n]
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '')
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${numberToWords(n % 100)}` : ''}`
  for (const [size, word] of [
    [1_000_000_000, 'billion'],
    [1_000_000, 'million'],
    [1000, 'thousand'],
  ] as const) {
    if (n >= size) {
      const rest = n % size
      return `${numberToWords(Math.floor(n / size))} ${word}${rest ? (rest < 100 ? ' and ' : ' ') + numberToWords(rest) : ''}`
    }
  }
  return String(n)
}

const UNITS: Record<Fiat, [string, string, string, string]> = {
  // major singular, major plural, minor singular, minor plural
  USD: ['dollar', 'dollars', 'cent', 'cents'],
  EUR: ['euro', 'euros', 'cent', 'cents'],
  GBP: ['pound', 'pounds', 'penny', 'pence'],
  INR: ['rupee', 'rupees', 'paisa', 'paise'],
  NGN: ['naira', 'naira', 'kobo', 'kobo'],
}

/** "5.00 USD" -> "Five dollars received". */
export function receivedPhrase(amount: string, currency: Fiat): string {
  const [wholeStr, fracStr = '0'] = amount.split('.')
  const whole = Number(wholeStr)
  const minor = Math.round(Number(`0.${fracStr}`) * 100)
  const [maj, majPl, min, minPl] = UNITS[currency]
  const parts: string[] = []
  if (whole > 0 || minor === 0) parts.push(`${numberToWords(whole)} ${whole === 1 ? maj : majPl}`)
  if (minor > 0) parts.push(`${numberToWords(minor)} ${minor === 1 ? min : minPl}`)
  const text = `${parts.join(' and ')} received`
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The success moment: voice and a strong haptic pattern. */
export async function announceReceived(amount: string, currency: Fiat) {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
  setTimeout(() => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy), 180)
  Speech.stop()
  Speech.speak(receivedPhrase(amount, currency), { rate: 0.95, pitch: 1.0 })
}
