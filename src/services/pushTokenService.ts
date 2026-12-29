import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { grpcClients } from '@/src/services/grpc';

let tokenSyncPromise: Promise<void> | null = null;

async function sendToken(token: unknown): Promise<void> {
  if (typeof token !== 'string' || token.length === 0) return;
  await grpcClients.user.updateDevicePushToken({ fcmPushToken: token });
}

export const pushTokenService = {
  async syncCurrentDeviceToken(): Promise<void> {
    if (Platform.OS === 'web') return;
    if (tokenSyncPromise) return tokenSyncPromise;
    tokenSyncPromise = (async () => {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Default',
          importance: AndroidImportance.DEFAULT,
        });
      }
      const permissions = await Notifications.getPermissionsAsync();
      if (!permissions.granted) return;
      const token = await Notifications.getDevicePushTokenAsync();
      await sendToken(token.data);
    })().catch(() => {}).finally(() => {
      tokenSyncPromise = null;
    });
    return tokenSyncPromise;
  },

  async updateToken(token: unknown): Promise<void> {
    if (Platform.OS === 'web') return;
    await sendToken(token);
  },

  async clearCurrentDeviceToken(): Promise<void> {
    if (Platform.OS === 'web') return;
    await grpcClients.user.updateDevicePushToken({ fcmPushToken: '' });
  },
};
