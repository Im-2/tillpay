import * as SecureStore from 'expo-secure-store'
import { atom } from 'nanostores'
import { useStore } from '@nanostores/react'

import type { Shop } from './api'

/**
 * Who this phone is to the server: nobody, the shop owner (signed in with their
 * wallet) or an attendant (paired with a revocable device token).
 */
export type Role = 'owner' | 'attendant'

export interface SessionState {
  token: string | null
  role: Role | null
  shop: Shop | null
  deviceName?: string
}

const KEY = 'tillpay.session'

export const $session = atom<SessionState>({ token: null, role: null, shop: null })

export function loadSession() {
  try {
    const raw = SecureStore.getItem(KEY)
    if (raw) $session.set(JSON.parse(raw) as SessionState)
  } catch {
    // A corrupt entry just means signing in again.
  }
}

export function saveSession(next: SessionState) {
  $session.set(next)
  SecureStore.setItem(KEY, JSON.stringify(next))
}

export function clearSession() {
  $session.set({ token: null, role: null, shop: null })
  void SecureStore.deleteItemAsync(KEY)
}

export function getSessionToken() {
  return $session.get().token
}

export function useSession() {
  return useStore($session)
}
