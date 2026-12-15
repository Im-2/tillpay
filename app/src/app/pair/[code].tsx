import { useLocalSearchParams } from 'expo-router'

import { JoinShop } from '../(tabs)/shop'

/** Opened from a tillpay://pair/<code> link. */
export default function PairRoute() {
  const { code } = useLocalSearchParams<{ code: string }>()
  return <JoinShop initialCode={code} />
}
