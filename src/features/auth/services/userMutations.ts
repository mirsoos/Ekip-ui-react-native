import { useMutation } from '@tanstack/react-query';
import { queryClient, sessionRpcKey } from '@/src/services/queryClient';
import { authService, OtpChannelValue, OAuthProvider } from './authService';
import { grpcClients } from '@/src/services/grpc';
import { profileService, type ProfileDetailsPayload } from '@/src/features/profile/services/profileService';
import type { Profile } from '@/src/types/database';
import {
  isCurrentUserSession,
  requireCurrentUserSession,
  userQueryKeys,
  invalidateMyProfile,
} from './userQueries';

type SessionResult<T> = { value: T; sessionId: string };
const userRpcPrefix = (userId: string, rpc: string) => ['session', userId, 'UserGrpc', rpc] as const;

export function useUserMutations(userId: string, sessionId: string) {
  const root = ['session', userId || 'unavailable', 'mutation', 'UserGrpc', { sessionId }] as const;
  const run = async <T,>(rpc: string, operation: () => Promise<T>): Promise<SessionResult<T>> => {
    try { requireCurrentUserSession(userId, sessionId); }
    catch { throw new Error(`${rpc} requires the active user session.`); }
    const value = await operation();
    try { requireCurrentUserSession(userId, sessionId); }
    catch { throw new Error(`${rpc} response belongs to a stale session.`); }
    return { value, sessionId };
  };
  const invalidateAccount = () => queryClient.invalidateQueries({
    queryKey: userQueryKeys.accountOverview(userId, sessionId), exact: true,
  });
  const invalidateSecurity = () => queryClient.invalidateQueries({
    queryKey: userQueryKeys.securitySettings(userId, sessionId), exact: true,
  });
  const invalidateSessions = () => queryClient.invalidateQueries({
    queryKey: userQueryKeys.activeSessionsRoot(userId),
  });

  const requestTwoFactorOtp = useMutation({
    mutationKey: [...root, 'RequestTwoFactorOtp'],
    mutationFn: (channel: OtpChannelValue) => run('RequestTwoFactorOtp', () => authService.requestTwoFactorOtp(channel)),
  });
  const setTwoFactorWithOtp = useMutation({
    mutationKey: [...root, 'SetTwoFactorWithOtp'],
    mutationFn: (input: { code: string; enable: boolean }) => run('SetTwoFactorWithOtp', async () => {
      if (!await authService.setTwoFactorWithOtp(input.code, input.enable)) throw new Error('SetTwoFactorWithOtp failed.');
      return input.enable;
    }),
    onSuccess: async (result) => {
      if (!isCurrentUserSession(userId, sessionId)) return;
      queryClient.setQueryData(userQueryKeys.securitySettings(userId, sessionId), (current) =>
        current ? { ...current, twoFactorEnabled: result.value } : current
      );
      queryClient.setQueryData(userQueryKeys.accountOverview(userId, sessionId), (current) =>
        current ? { ...current, twoFactorEnabled: result.value } : current
      );
    },
  });
  const revokeSession = useMutation({
    mutationKey: [...root, 'RevokeSession'],
    mutationFn: (targetSessionId: string) => run('RevokeSession', async () => {
      if (!await authService.revokeSession(targetSessionId)) throw new Error('RevokeSession failed.');
      return targetSessionId;
    }),
    onSuccess: async () => {
      if (!isCurrentUserSession(userId, sessionId)) return;
      await Promise.all([invalidateSessions(), invalidateSecurity()]);
    },
  });
  const changePassword = useMutation({
    mutationKey: [...root, 'ChangePassword'],
    mutationFn: (input: { currentPassword: string; newPassword: string }) => run('ChangePassword', async () => {
      const result = await authService.changePassword(input);
      if (!result.success) throw new Error('ChangePassword failed.');
      return result;
    }),
    onSuccess: async () => {
      if (!isCurrentUserSession(userId, sessionId)) return;
      await Promise.all([invalidateSessions(), invalidateSecurity()]);
    },
  });
  const submitFaceVerification = useMutation({
    mutationKey: [...root, 'SubmitFaceVerification'],
    mutationFn: (assetId: string) => run('SubmitFaceVerification', () => profileService.submitFaceVerification(assetId)),
    onSuccess: async () => {
      if (!isCurrentUserSession(userId, sessionId)) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: userQueryKeys.faceVerification(userId, sessionId), exact: true }),
        invalidateAccount(), invalidateMyProfile(userId),
      ]);
    },
  });
  const updateProfileDetails = useMutation({
    mutationKey: [...root, 'UpdateProfileDetails'],
    mutationFn: (input: ProfileDetailsPayload) => run('UpdateProfileDetails', async () => {
      if (!await profileService.updateProfileDetails(input)) throw new Error('UpdateProfileDetails failed.');
      return input;
    }),
    onSuccess: async () => {
      if (!isCurrentUserSession(userId, sessionId)) return;
      await Promise.all([invalidateMyProfile(userId), invalidateAccount()]);
    },
  });
  const updateProfileMedia = useMutation({
    mutationKey: [...root, 'UpdateProfileMedia'],
    mutationFn: (input: Parameters<typeof profileService.updateProfileMedia>[0]) => run('UpdateProfileMedia', async () => {
      if (!await profileService.updateProfileMedia(input)) throw new Error('UpdateProfileMedia failed.');
      return input;
    }),
    onSuccess: async () => {
      if (!isCurrentUserSession(userId, sessionId)) return;
      await Promise.all([
        invalidateMyProfile(userId), invalidateAccount(),
        queryClient.invalidateQueries({ queryKey: sessionRpcKey(userId, 'MediaGrpc', 'GetMyMediaAssets') }),
        queryClient.invalidateQueries({ queryKey: userQueryKeys.faceVerification(userId, sessionId), exact: true }),
      ]);
    },
  });
  const setMoodWidget = useMutation({
    mutationKey: [...root, 'SetMoodWidget'],
    mutationFn: (input: Parameters<typeof profileService.setMoodWidget>[0]) => run('SetMoodWidget', async () => {
      if (!await profileService.setMoodWidget(input)) throw new Error('SetMoodWidget failed.');
      return input;
    }),
    onSuccess: async () => {
      if (!isCurrentUserSession(userId, sessionId)) return;
      await invalidateMyProfile(userId);
    },
  });
  const updateUserSocialLinks = useMutation({
    mutationKey: [...root, 'UpdateUserSocialLinks'],
    mutationFn: (links: { platform: string; url: string }[]) => run('UpdateUserSocialLinks', async () => {
      if (!await profileService.updateSocialLinks(links)) throw new Error('UpdateUserSocialLinks failed.');
      return links;
    }),
    onSuccess: async () => {
      if (isCurrentUserSession(userId, sessionId)) await invalidateMyProfile(userId);
    },
  });
  const updateUserInterests = useMutation({
    mutationKey: [...root, 'UpdateUserInterests'],
    mutationFn: (interests: string[]) => run('UpdateUserInterests', async () => {
      if (!await profileService.updateInterests(interests)) throw new Error('UpdateUserInterests failed.');
      return interests;
    }),
    onSuccess: async () => {
      if (isCurrentUserSession(userId, sessionId)) await invalidateMyProfile(userId);
    },
  });
  const updateProfilePrivacy = useMutation({
    mutationKey: [...root, 'UpdateProfilePrivacy'],
    mutationFn: (input: Parameters<typeof profileService.updateProfilePrivacy>[0]) => run('UpdateProfilePrivacy', async () => {
      if (!await profileService.updateProfilePrivacy(input)) throw new Error('UpdateProfilePrivacy failed.');
      return input;
    }),
    onSuccess: async () => {
      if (!isCurrentUserSession(userId, sessionId)) return;
      await Promise.all([
        invalidateMyProfile(userId),
        queryClient.invalidateQueries({ queryKey: userRpcPrefix(userId, 'GetUserProfile') }),
        queryClient.invalidateQueries({ queryKey: userRpcPrefix(userId, 'SearchUsers') }),
      ]);
    },
  });
  const changeUsername = useMutation({
    mutationKey: [...root, 'ChangeUsername'],
    mutationFn: (username: string) => run('ChangeUsername', async () => {
      const result = await profileService.changeUsername(username);
      if (!result.success) throw new Error('ChangeUsername failed.');
      return result.username;
    }),
    onSuccess: async (result) => {
      if (!isCurrentUserSession(userId, sessionId)) return;
      queryClient.setQueriesData<Profile>({ queryKey: ['session', userId, 'UserGrpc', 'GetMyProfile'] }, (current) =>
        current ? { ...current, username: result.value } : current
      );
      queryClient.setQueryData(userQueryKeys.accountOverview(userId, sessionId), (current) =>
        current ? { ...current, username: result.value } : current
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: userRpcPrefix(userId, 'GetUserProfile') }),
        queryClient.invalidateQueries({ queryKey: userRpcPrefix(userId, 'SearchUsers') }),
      ]);
    },
  });
  const linkOAuthProvider = useMutation({
    mutationKey: [...root, 'LinkOAuthProvider'],
    mutationFn: (input: { provider: number; idToken: string }) => run('LinkOAuthProvider', async () => {
      const response = await grpcClients.user.linkOAuthProvider({ provider: input.provider, idToken: input.idToken.trim() });
      if (!response.success) throw new Error('LinkOAuthProvider failed.');
      return input.provider;
    }),
    onSuccess: async () => {
      if (!isCurrentUserSession(userId, sessionId)) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: userQueryKeys.linkedOAuthProviders(userId, sessionId), exact: true }),
        invalidateSecurity(),
      ]);
    },
  });
  const unlinkOAuthProvider = useMutation({
    mutationKey: [...root, 'UnlinkOAuthProvider'],
    mutationFn: (provider: number) => run('UnlinkOAuthProvider', async () => {
      const response = await grpcClients.user.unlinkOAuthProvider({ provider });
      if (!response.success) throw new Error('UnlinkOAuthProvider failed.');
      return provider;
    }),
    onSuccess: async () => {
      if (!isCurrentUserSession(userId, sessionId)) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: userQueryKeys.linkedOAuthProviders(userId, sessionId), exact: true }),
        invalidateSecurity(),
      ]);
    },
  });

  return {
    requestTwoFactorOtp,
    setTwoFactorWithOtp,
    revokeSession,
    changePassword,
    submitFaceVerification,
    updateProfileDetails,
    updateProfileMedia,
    setMoodWidget,
    updateUserSocialLinks,
    updateUserInterests,
    updateProfilePrivacy,
    changeUsername,
    linkOAuthProvider,
    unlinkOAuthProvider,
    oauthProviders: OAuthProvider,
  };
}
