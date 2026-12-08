import { timestampMs } from '@bufbuild/protobuf/wkt';
import { storageService } from '../storage/storageService';
import { createIdempotencyKey } from './config';
import type { AuthTokensGrpcResponse } from './generated/User_pb';

const ACCESS_TOKEN_KEY = 'ekip.auth.access_token';
const REFRESH_TOKEN_KEY = 'ekip.auth.refresh_token';
const SESSION_META_KEY = 'ekip.auth.session_meta';
const DEVICE_ID_KEY = 'ekip.device.id';

export interface AuthSession {
  userId: string;
  sessionId: string;
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAtMs: number;
  refreshTokenExpiresAtMs: number;
  tokenVersion: number;
}

interface StoredSessionMeta {
  userId: string;
  sessionId: string;
  accessTokenExpiresAtMs: number;
  refreshTokenExpiresAtMs: number;
  tokenVersion: number;
}

let cachedSession: AuthSession | null = null;
let cachedDeviceId: string | null = null;

export function authTokensResponseToSession(res: AuthTokensGrpcResponse): AuthSession {
  return {
    userId: res.userId,
    sessionId: res.sessionId,
    accessToken: res.accessToken,
    refreshToken: res.refreshToken,
    accessTokenExpiresAtMs: res.accessTokenExpiresAtUtc ? timestampMs(res.accessTokenExpiresAtUtc) : 0,
    refreshTokenExpiresAtMs: res.refreshTokenExpiresAtUtc ? timestampMs(res.refreshTokenExpiresAtUtc) : 0,
    tokenVersion: res.tokenVersion,
  };
}

export const sessionStorage = {
  getCachedSession(): AuthSession | null {
    return cachedSession;
  },

  async loadSession(): Promise<AuthSession | null> {
    const [accessToken, refreshToken, meta] = await Promise.all([
      storageService.getSecureItem(ACCESS_TOKEN_KEY),
      storageService.getSecureItem(REFRESH_TOKEN_KEY),
      storageService.getSecureJSON<StoredSessionMeta>(SESSION_META_KEY),
    ]);

    if (!accessToken || !refreshToken || !meta?.userId || !meta?.sessionId) {
      cachedSession = null;
      return null;
    }

    cachedSession = {
      ...meta,
      accessToken,
      refreshToken,
    };
    return cachedSession;
  },

  async saveSession(session: AuthSession): Promise<void> {
    cachedSession = session;

    const meta: StoredSessionMeta = {
      userId: session.userId,
      sessionId: session.sessionId,
      accessTokenExpiresAtMs: session.accessTokenExpiresAtMs,
      refreshTokenExpiresAtMs: session.refreshTokenExpiresAtMs,
      tokenVersion: session.tokenVersion,
    };

    await Promise.all([
      storageService.setSecureItem(ACCESS_TOKEN_KEY, session.accessToken),
      storageService.setSecureItem(REFRESH_TOKEN_KEY, session.refreshToken),
      storageService.setSecureJSON(SESSION_META_KEY, meta),
    ]);
  },

  async clearSession(): Promise<void> {
    cachedSession = null;
    await Promise.all([
      storageService.removeSecureItem(ACCESS_TOKEN_KEY),
      storageService.removeSecureItem(REFRESH_TOKEN_KEY),
      storageService.removeSecureItem(SESSION_META_KEY),
    ]);
  },

  async getOrCreateDeviceId(): Promise<string> {
    if (cachedDeviceId) return cachedDeviceId;

    const existing = await storageService.getSecureItem(DEVICE_ID_KEY);
    if (existing) {
      cachedDeviceId = existing;
      return existing;
    }

    const generated = createIdempotencyKey();
    cachedDeviceId = generated;
    await storageService.setSecureItem(DEVICE_ID_KEY, generated);
    return generated;
  },
};
