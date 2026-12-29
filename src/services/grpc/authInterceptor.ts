import { Code, ConnectError, type Interceptor } from '@connectrpc/connect';
import type { AuthSession } from './sessionStorage';

const ACCESS_TOKEN_REFRESH_BUFFER_MS = 30_000;

export const PUBLIC_AUTH_METHODS = new Set<string>([
  'ekip.user.v1.UserGrpc/CheckUsernameAvailability',
  'ekip.user.v1.UserGrpc/CompleteTwoFactorLogin',
  'ekip.user.v1.UserGrpc/Login',
  'ekip.user.v1.UserGrpc/RegisterUser',
  'ekip.user.v1.UserGrpc/RefreshToken',
  'ekip.user.v1.UserGrpc/LoginWithOAuth',
  'ekip.user.v1.UserGrpc/CompleteOAuthRegistration',
  'ekip.user.v1.UserGrpc/RequestOtp',
  'ekip.user.v1.UserGrpc/VerifyRegisterOtp',
  'ekip.user.v1.UserGrpc/LoginWithOtp',
  'ekip.user.v1.UserGrpc/ResetPasswordWithOtp',
]);

export interface AuthInterceptorDeps {
  getSession: () => AuthSession | null;
  refreshSession: (refreshToken: string) => Promise<AuthSession>;
  saveSession: (session: AuthSession) => Promise<void>;
  clearSession: () => Promise<void>;
  onSessionRefreshed?: (session: AuthSession) => void;
  onUnauthorized?: () => void;
  now?: () => number;
}

export function isPublicAuthMethod(serviceTypeName: string, methodName: string): boolean {
  return PUBLIC_AUTH_METHODS.has(`${serviceTypeName}/${methodName}`);
}

export function createAuthInterceptor(deps: AuthInterceptorDeps): Interceptor {
  let inFlightRefresh: Promise<string | null> | null = null;
  const now = deps.now ?? Date.now;

  const ensureFreshAccessToken = async (): Promise<string | null> => {
    if (inFlightRefresh) {
      return inFlightRefresh;
    }

    const current = deps.getSession();
    if (!current?.refreshToken) {
      return null;
    }

    inFlightRefresh = (async () => {
      try {
        const refreshed = await deps.refreshSession(current.refreshToken);
        if (deps.getSession()?.refreshToken !== current.refreshToken) {
          throw new ConnectError('Session changed', Code.Canceled);
        }
        await deps.saveSession(refreshed);
        deps.onSessionRefreshed?.(refreshed);
        return refreshed.accessToken;
      } catch (err) {
        const rejected = err instanceof ConnectError && (
          err.code === Code.Unauthenticated ||
          err.metadata.get('x-error-code') === 'AUTH.ACCOUNT_BANNED' ||
          err.metadata.get('x-error-code') === 'AUTH.ACCOUNT_SUSPENDED' ||
          err.metadata.get('x-error-code') === 'AUTH.INVALID_REFRESH_TOKEN'
        );
        if (!rejected || deps.getSession()?.refreshToken !== current.refreshToken) throw err;
        await deps.clearSession();
        deps.onUnauthorized?.();
        return null;
      } finally {
        inFlightRefresh = null;
      }
    })();

    return inFlightRefresh;
  };

  const getValidTokenForRequest = async (): Promise<string | null> => {
    const session = deps.getSession();
    if (!session?.accessToken) {
      return null;
    }

    const isExpiringSoon =
      session.accessTokenExpiresAtMs > 0 &&
      session.accessTokenExpiresAtMs - now() <= ACCESS_TOKEN_REFRESH_BUFFER_MS;

    if (isExpiringSoon && session.refreshToken) {
      return ensureFreshAccessToken();
    }

    return session.accessToken;
  };

  return (next) => async (req) => {
    if (isPublicAuthMethod(req.service.typeName, req.method.name)) {
      return next(req);
    }

    if (!req.header.has('authorization')) {
      const token = await getValidTokenForRequest();
      if (token) {
        req.header.set('authorization', `Bearer ${token}`);
      }
    }

    try {
      return await next(req);
    } catch (err) {
      const isUnauthenticated = err instanceof ConnectError && err.code === Code.Unauthenticated;
      const hasRefreshToken = Boolean(deps.getSession()?.refreshToken);

      if (!isUnauthenticated || !hasRefreshToken || req.stream) {
        throw err;
      }

      const freshToken = await ensureFreshAccessToken();
      if (!freshToken) {
        throw err;
      }

      req.header.set('authorization', `Bearer ${freshToken}`);
      return next(req);
    }
  };
}
