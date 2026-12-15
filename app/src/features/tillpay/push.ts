import Constants from 'expo-constants'
import * as Notifications from 'expo-notifications'
import { AndroidImportance } from 'expo-notifications'
import { Platform } from 'react-native'

import { api } from './api'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

/** Asks for permission and registers this phone's Expo push token with the shop. Owner only. */
export async function registerForSalePush() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('sales', {
      name: 'Sales',
      importance: AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 200, 100, 200],
    })
  }
  const current = await Notifications.getPermissionsAsync()
  const granted = current.granted || (await Notifications.requestPermissionsAsync()).granted
  if (!granted) throw new Error('Notifications are blocked for Till Pay in Android settings.')
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined
  if (!projectId) throw new Error('This build has no Expo project id, so it cannot receive sale alerts.')
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId })
  await api('/push/register', { body: { token } })
  return token
}
