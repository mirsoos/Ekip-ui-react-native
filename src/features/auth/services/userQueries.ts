import { queryOptions, useQuery } from '@tanstack/react-query';
import { queryClient, sessionRpcKey } from '@/src/services/queryClient';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import { authService } from './authService';
import { profileService } from '@/src/features/profile/services/profileService';

export type ActiveSessionPage = Awaited<ReturnType<typeof authService.getActiveSessions>>;
export type AccountOverview = Awaited<ReturnType<typeof authService.getMyAccountOverview>>;
export type SecuritySettings = Awaited<ReturnType<typeof authService.getSecuritySettings>>;
export type LinkedOAuthProviders = Awaited<ReturnType<typeof authService.getLinkedOAuthProviders>>;
export type FaceVerificationStatus = Awaited<ReturnType<typeof profileService.getMyFaceVerificationStatus>>;

const userRpcPrefix = (userId: string, rpc: string) => ['session', userId, 'UserGrpc', rpc] as const;
const profilePrefix = (userId: string) => userRpcPrefix(userId, 'GetMyProfile');

export const userQueryKeys = {
  myProfile: (userId: string, sessionId: string) => sessionRpcKey(userId, 'UserGrpc', 'GetMyProfile', { sessionId }),
  myProfilePrivacy: (userId: string, sessionId: string) => sessionRpcKey(userId, 'UserGrpc', 'GetMyProfile', { sessionId, projection: 'privacy' }),
  accountOverview: (userId: string, sessionId: string) => sessionRpcKey(userId, 'UserGrpc', 'GetMyAccountOverview', { sessionId }),
  securitySettings: (userId: string, sessionId: string) => sessionRpcKey(userId, 'UserGrpc', 'GetSecuritySettings', { sessionId }),
  activeSessionsRoot: (userId: string) => userRpcPrefix(userId, 'GetUserActiveSessions'),
  activeSessions: (userId: string, sessionId: string, params: { cursor?: string; pageSize?: number }) =>
    sessionRpcKey(userId, 'UserGrpc', 'GetUserActiveSessions', {
      sessionId,
      cursor: params.cursor ?? null,
      pageSize: params.pageSize ?? 20,
    }),
  linkedOAuthProviders: (userId: string, sessionId: string) => sessionRpcKey(userId, 'UserGrpc', 'GetLinkedOAuthProviders', { sessionId }),
  faceVerification: (userId: string, sessionId: string) => sessionRpcKey(userId, 'UserGrpc', 'GetMyFaceVerificationStatus', { sessionId }),
};

export function isCurrentUserSession(userId: string, sessionId: string): boolean {
  const session = sessionStorage.getCachedSession();
  return Boolean(userId && sessionId && session?.userId === userId && session.sessionId === sessionId);
}

export function requireCurrentUserSession(userId: string, sessionId: string): void {
  if (!isCurrentUserSession(userId, sessionId)) throw new Error('This request belongs to a stale or missing user session.');
}

function sessionQuery<T>(userId: string, sessionId: string, queryKey: readonly unknown[], queryFn: () => Promise<T>) {
  return {
    queryKey,
    enabled: isCurrentUserSession(userId, sessionId),
    queryFn: async () => {
      requireCurrentUserSession(userId, sessionId);
      const result = await queryFn();
      requireCurrentUserSession(userId, sessionId);
      return result;
    },
  } as const;
}

export const userQueries = {
  myProfile: (userId: string, sessionId: string) => queryOptions(sessionQuery(
    userId, sessionId, userQueryKeys.myProfile(userId, sessionId), () => authService.fetchProfile(userId)
  )),
  myProfilePrivacy: (userId: string, sessionId: string) => queryOptions(sessionQuery(
    userId, sessionId, userQueryKeys.myProfilePrivacy(userId, sessionId), () => authService.getMyProfilePrivacy()
  )),
  accountOverview: (userId: string, sessionId: string) => queryOptions(sessionQuery(
    userId, sessionId, userQueryKeys.accountOverview(userId, sessionId), () => authService.getMyAccountOverview()
  )),
  securitySettings: (userId: string, sessionId: string) => queryOptions(sessionQuery(
    userId, sessionId, userQueryKeys.securitySettings(userId, sessionId), () => authService.getSecuritySettings()
  )),
  activeSessions: (userId: string, sessionId: string, params: { cursor?: string; pageSize?: number } = {}) => queryOptions(sessionQuery(
    userId, sessionId, userQueryKeys.activeSessions(userId, sessionId, params), () => authService.getActiveSessions(params)
  )),
  linkedOAuthProviders: (userId: string, sessionId: string) => queryOptions(sessionQuery(
    userId, sessionId, userQueryKeys.linkedOAuthProviders(userId, sessionId), () => authService.getLinkedOAuthProviders()
  )),
  faceVerification: (userId: string, sessionId: string) => queryOptions(sessionQuery(
    userId, sessionId, userQueryKeys.faceVerification(userId, sessionId), () => profileService.getMyFaceVerificationStatus()
  )),
};

export function useMyProfileQuery(userId: string, sessionId: string) {
  return useQuery(userQueries.myProfile(userId, sessionId));
}

export function useMyProfilePrivacyQuery(userId: string, sessionId: string) {
  return useQuery(userQueries.myProfilePrivacy(userId, sessionId));
}

export function useAccountOverviewQuery(userId: string, sessionId: string) {
  return useQuery(userQueries.accountOverview(userId, sessionId));
}

export function useSecuritySettingsQuery(userId: string, sessionId: string) {
  return useQuery(userQueries.securitySettings(userId, sessionId));
}

export function useActiveSessionsQuery(userId: string, sessionId: string, params: { cursor?: string; pageSize?: number } = {}) {
  return useQuery(userQueries.activeSessions(userId, sessionId, params));
}

export function useLinkedOAuthProvidersQuery(userId: string, sessionId: string) {
  return useQuery(userQueries.linkedOAuthProviders(userId, sessionId));
}

export function useFaceVerificationQuery(userId: string, sessionId: string) {
  return useQuery(userQueries.faceVerification(userId, sessionId));
}

export async function invalidateMyProfile(userId: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: profilePrefix(userId) }),
    queryClient.invalidateQueries({ queryKey: userRpcPrefix(userId, 'GetUserProfile') }),
  ]);
}
