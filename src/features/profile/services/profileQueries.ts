import { queryOptions, useMutation } from '@tanstack/react-query';
import { queryClient, sessionQueryKeys, sessionRpcKey } from '@/src/services/queryClient';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import {
  FriendRequestDirection,
  profileService,
  type BlockedUserItem,
  type UserFriendItem,
} from './profileService';
import type { ViewerRelationStatusGrpc } from '@/src/services/grpc/generated/User_pb';

export interface UserProfileQueryResult {
  profile: Awaited<ReturnType<typeof profileService.getUserProfile>>['profile'];
  cityId?: string;
  isSearchable: boolean;
  showContacts: boolean;
  showLastSeen: boolean;
  ratingsCount: number;
  publicScore: number;
  moodDescription?: string;
  moodColor?: string;
  viewerRelationStatus: ViewerRelationStatusGrpc;
}

type FriendsParams = {
  targetUserId: string;
  search?: string;
  cursor?: string;
  pageSize?: number;
};

type PendingParams = {
  direction: (typeof FriendRequestDirection)[keyof typeof FriendRequestDirection];
  cursor?: string;
  pageSize?: number;
};

type BlockedParams = { cursor?: string; pageSize?: number };
type SearchUserParams = { query: string; cursor?: string; pageSize?: number };

const sessionRoot = (viewerId: string) => sessionQueryKeys.root(viewerId);

interface ViewerSessionSnapshot {
  userId: string;
  sessionId: string;
}

function captureViewerSession(viewerId: string): ViewerSessionSnapshot {
  const session = sessionStorage.getCachedSession();
  if (!viewerId.trim() || !session || session.userId !== viewerId || !session.sessionId) {
    throw new Error('The active session does not match the query viewer.');
  }
  return { userId: session.userId, sessionId: session.sessionId };
}

function assertViewerSession(snapshot: ViewerSessionSnapshot): void {
  const current = sessionStorage.getCachedSession();
  if (current?.userId !== snapshot.userId || current.sessionId !== snapshot.sessionId) {
    throw new Error('The active session changed while the request was in flight.');
  }
}

async function withViewerSession<T>(viewerId: string, request: () => Promise<T>): Promise<T> {
  const snapshot = captureViewerSession(viewerId);
  const result = await request();
  assertViewerSession(snapshot);
  return result;
}

export const profileQueryKeys = {
  userProfileRoot: (viewerId: string) => [...sessionRoot(viewerId), 'UserGrpc', 'GetUserProfile'] as const,
  userProfile: (viewerId: string, targetUserId: string) =>
    sessionRpcKey(viewerId, 'UserGrpc', 'GetUserProfile', { userId: targetUserId }),
  searchUsersRoot: (viewerId: string) => [...sessionRoot(viewerId), 'UserGrpc', 'SearchUsers'] as const,
  searchUsers: (viewerId: string, params: SearchUserParams) =>
    sessionRpcKey(viewerId, 'UserGrpc', 'SearchUsers', {
      query: params.query.trim(),
      cursor: params.cursor ?? null,
      pageSize: params.pageSize ?? 20,
    }),
  friendsRoot: (viewerId: string) => [...sessionRoot(viewerId), 'UserRelationGrpc', 'GetUserFriends'] as const,
  friendsTarget: (viewerId: string, targetUserId: string) =>
    [...profileQueryKeys.friendsRoot(viewerId), { targetUserId }] as const,
  friends: (viewerId: string, params: FriendsParams) =>
    [...profileQueryKeys.friendsRoot(viewerId), {
      targetUserId: params.targetUserId,
      search: params.search?.trim() || null,
      cursor: params.cursor || null,
      pageSize: params.pageSize ?? 25,
    }] as const,
  pendingRoot: (viewerId: string) => [...sessionRoot(viewerId), 'UserRelationGrpc', 'GetPendingFriendRequests'] as const,
  pendingDirection: (viewerId: string, direction: PendingParams['direction']) =>
    [...profileQueryKeys.pendingRoot(viewerId), { direction }] as const,
  pending: (viewerId: string, params: PendingParams) =>
    [...profileQueryKeys.pendingRoot(viewerId), {
      direction: params.direction,
      cursor: params.cursor || null,
      pageSize: params.pageSize ?? 25,
    }] as const,
  blockedRoot: (viewerId: string) => [...sessionRoot(viewerId), 'UserRelationGrpc', 'GetBlockedUsers'] as const,
  blocked: (viewerId: string, params: BlockedParams = {}) =>
    [...profileQueryKeys.blockedRoot(viewerId), {
      cursor: params.cursor || null,
      pageSize: params.pageSize ?? 50,
    }] as const,
};

export function refreshFriendshipQueries(viewerId: string) {
  if (!viewerId) return;
  for (const root of [profileQueryKeys.userProfileRoot, profileQueryKeys.pendingRoot, profileQueryKeys.friendsRoot]) {
    void queryClient.invalidateQueries({ queryKey: root(viewerId) });
  }
}

export const profileQueries = {
  userProfile: (viewerId: string, targetUserId: string) => queryOptions({
    queryKey: profileQueryKeys.userProfile(viewerId, targetUserId),
    enabled: Boolean(viewerId.trim() && targetUserId.trim()),
    queryFn: (): Promise<UserProfileQueryResult> =>
      withViewerSession(viewerId, () => profileService.getUserProfile(targetUserId)),
  }),
  searchUsers: (viewerId: string, params: SearchUserParams) => queryOptions({
    queryKey: profileQueryKeys.searchUsers(viewerId, params),
    queryFn: () => withViewerSession(viewerId, () => profileService.searchUsers({
      ...params,
      query: params.query.trim(),
      pageSize: params.pageSize ?? 20,
    })),
    enabled: Boolean(viewerId.trim() && params.query.trim()),
  }),
  userFriends: (viewerId: string, params: FriendsParams) => queryOptions({
    queryKey: profileQueryKeys.friends(viewerId, params),
    enabled: Boolean(viewerId.trim()),
    queryFn: (): Promise<{ items: UserFriendItem[]; nextCursor?: string }> =>
      withViewerSession(viewerId, () => profileService.getUserFriends(params)),
  }),
  pendingFriendRequests: (viewerId: string, params: PendingParams) => queryOptions({
    queryKey: profileQueryKeys.pending(viewerId, params),
    enabled: Boolean(viewerId.trim()),
    queryFn: (): Promise<{ items: UserFriendItem[]; nextCursor?: string }> =>
      withViewerSession(viewerId, () => profileService.getPendingFriendRequests(params)),
  }),
  blockedUsers: (viewerId: string, params: BlockedParams = {}) => queryOptions({
    queryKey: profileQueryKeys.blocked(viewerId, params),
    enabled: Boolean(viewerId.trim()),
    queryFn: (): Promise<{ items: BlockedUserItem[]; nextCursor?: string; hasMore: boolean }> =>
      withViewerSession(viewerId, () => profileService.getBlockedUsers(params)),
  }),
};

async function invalidateTargetProfile(session: ViewerSessionSnapshot, targetUserId: string) {
  assertViewerSession(session);
  await queryClient.invalidateQueries({
    queryKey: profileQueryKeys.userProfile(session.userId, targetUserId),
    exact: true,
  });
}

async function invalidatePending(session: ViewerSessionSnapshot) {
  assertViewerSession(session);
  await queryClient.invalidateQueries({ queryKey: profileQueryKeys.pendingRoot(session.userId) });
}

export function useUserRelationMutations(viewerId: string) {
  const mutationSessionRoot = viewerId.trim() ? sessionRoot(viewerId) : ['session', 'unavailable'] as const;
  const invalidateFriends = (session: ViewerSessionSnapshot, targetUserId: string) => {
    assertViewerSession(session);
    return queryClient.invalidateQueries({ queryKey: profileQueryKeys.friendsTarget(session.userId, targetUserId) });
  };
  const invalidateBlocked = (session: ViewerSessionSnapshot) => {
    assertViewerSession(session);
    return queryClient.invalidateQueries({ queryKey: profileQueryKeys.blockedRoot(session.userId) });
  };
  const wrapMutation = <TInput, TOutput>(mutation: {
    mutateAsync: (variables: { input: TInput; session: ViewerSessionSnapshot }) => Promise<TOutput>;
  }) => ({
    mutateAsync: (input: TInput) => mutation.mutateAsync({ input, session: captureViewerSession(viewerId) }),
  });

  const sendMutation = useMutation({
    mutationKey: [...mutationSessionRoot, 'mutation', 'UserRelationGrpc', 'SendFriendRequest'],
    mutationFn: async ({ input: targetUserId, session }: { input: string; session: ViewerSessionSnapshot }) => {
      assertViewerSession(session);
      const success = await profileService.sendFriendRequest(targetUserId);
      assertViewerSession(session);
      if (!success) throw new Error('SendFriendRequest failed');
      return { targetUserId, session };
    },
    onSuccess: async ({ targetUserId, session }) => {
      await Promise.all([
        invalidateTargetProfile(session, targetUserId),
        (() => {
          assertViewerSession(session);
          return queryClient.invalidateQueries({ queryKey: profileQueryKeys.pendingDirection(session.userId, FriendRequestDirection.OUTGOING) });
        })(),
      ]);
    },
  });

  const respondMutation = useMutation({
    mutationKey: [...mutationSessionRoot, 'mutation', 'UserRelationGrpc', 'RespondFriendRequest'],
    mutationFn: async ({ input, session }: { input: { requesterId: string; accept: boolean }; session: ViewerSessionSnapshot }) => {
      assertViewerSession(session);
      const success = await profileService.respondFriendRequest(input.requesterId, input.accept);
      assertViewerSession(session);
      if (!success) throw new Error('RespondFriendRequest failed');
      return { input, session };
    },
    onSuccess: async ({ input: { requesterId, accept }, session }) => {
      const updates = [
        invalidateTargetProfile(session, requesterId),
        (() => {
          assertViewerSession(session);
          return queryClient.invalidateQueries({ queryKey: profileQueryKeys.pendingDirection(session.userId, FriendRequestDirection.INCOMING) });
        })(),
      ];
      if (accept) updates.push(invalidateFriends(session, session.userId), invalidateFriends(session, requesterId));
      await Promise.all(updates);
    },
  });

  const unfollowMutation = useMutation({
    mutationKey: [...mutationSessionRoot, 'mutation', 'UserRelationGrpc', 'UnfollowUser'],
    mutationFn: async ({ input: targetUserId, session }: { input: string; session: ViewerSessionSnapshot }) => {
      assertViewerSession(session);
      const success = await profileService.unfollowUser(targetUserId);
      assertViewerSession(session);
      if (!success) throw new Error('UnfollowUser failed');
      return { targetUserId, session };
    },
    onSuccess: async ({ targetUserId, session }) => {
      await Promise.all([invalidateTargetProfile(session, targetUserId), invalidateFriends(session, session.userId)]);
    },
  });

  const blockMutation = useMutation({
    mutationKey: [...mutationSessionRoot, 'mutation', 'UserRelationGrpc', 'BlockUser'],
    mutationFn: async ({ input: targetUserId, session }: { input: string; session: ViewerSessionSnapshot }) => {
      assertViewerSession(session);
      const success = await profileService.blockUser(targetUserId);
      assertViewerSession(session);
      if (!success) throw new Error('BlockUser failed');
      return { targetUserId, session };
    },
    onSuccess: async ({ targetUserId, session }) => {
      await Promise.all([
        invalidateTargetProfile(session, targetUserId),
        invalidateFriends(session, session.userId),
        invalidatePending(session),
        invalidateBlocked(session),
      ]);
    },
  });

  const unblockMutation = useMutation({
    mutationKey: [...mutationSessionRoot, 'mutation', 'UserRelationGrpc', 'UnblockUser'],
    mutationFn: async ({ input: targetUserId, session }: { input: string; session: ViewerSessionSnapshot }) => {
      assertViewerSession(session);
      const success = await profileService.unblockUser(targetUserId);
      assertViewerSession(session);
      if (!success) throw new Error('UnblockUser failed');
      return { targetUserId, session };
    },
    onSuccess: async ({ targetUserId, session }) => {
      await Promise.all([invalidateTargetProfile(session, targetUserId), invalidateBlocked(session)]);
    },
  });

  return {
    sendFriendRequest: wrapMutation(sendMutation),
    respondFriendRequest: wrapMutation(respondMutation),
    unfollowUser: wrapMutation(unfollowMutation),
    blockUser: wrapMutation(blockMutation),
    unblockUser: wrapMutation(unblockMutation),
  };
}
