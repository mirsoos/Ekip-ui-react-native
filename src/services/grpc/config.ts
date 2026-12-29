import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

export const DEFAULT_GRPC_TIMEOUT_MS = 15_000;

export const DeviceType = {
  ANDROID: 1,
  IOS: 2,
  WEB: 3,
  DESKTOP: 4,
} as const;

export type DeviceTypeValue = (typeof DeviceType)[keyof typeof DeviceType];

export interface DeviceMetadata {
  deviceType: DeviceTypeValue;
  deviceName: string;
  appVersion: string;
}

function resolveDefaultBaseUrl(): string {
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:5195';
  }
  if (Platform.OS === 'ios' && __DEV__) {
    const hostUri = Constants.expoConfig?.hostUri;
    const host = hostUri?.startsWith('[')
      ? hostUri.slice(1, hostUri.indexOf(']'))
      : hostUri?.split(':')[0];
    if (host && host !== 'localhost' && host !== '127.0.0.1' && !host.endsWith('.exp.direct')) {
      return `http://${host}:5195`;
    }
  }
  return 'http://localhost:5195';
}

function normalizeBaseUrl(rawUrl: string | undefined): string {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return resolveDefaultBaseUrl();
  }
  return trimmed.replace(/\/+$/, '');
}

export const API_BASE_URL = normalizeBaseUrl(process.env.EXPO_PUBLIC_API_URL);

export function createIdempotencyKey(): string {
  return Crypto.randomUUID();
}

export function getDeviceMetadata(): DeviceMetadata {
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  if (Platform.OS === 'android') {
    return {
      deviceType: DeviceType.ANDROID,
      deviceName: Constants.deviceName ?? 'Android Device',
      appVersion,
    };
  }

  if (Platform.OS === 'ios') {
    return {
      deviceType: DeviceType.IOS,
      deviceName: Constants.deviceName ?? 'iOS Device',
      appVersion,
    };
  }

  return {
    deviceType: DeviceType.WEB,
    deviceName: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 64) : 'Web Browser',
    appVersion,
  };
}
