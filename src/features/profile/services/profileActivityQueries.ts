import { queryOptions, useMutation } from '@tanstack/react-query';
import { queryClient, sessionQueryKeys, sessionRpcKey } from '@/src/services/queryClient';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import { profileQueryKeys } from './profileQueries';
import {
  profileService,
  type ReportReasonCategoryValue,
  type ReportTargetTypeValue,
  type ReputationHistoryItem,
  type UserBadgeItem,
  type UserMissionItem,
} from './profileService';

export interface ReputationHistoryParams {
  cursor?: string;
  pageSize?: number;
}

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

async function invalidateForSession(
  session: ViewerSessionSnapshot,
  queryKey: readonly unknown[],
  exact = false,
): Promise<void> {
  assertViewerSession(session);
  await queryClient.invalidateQueries({ queryKey, exact });
}

const sessionRoot = (viewerId: string) => sessionQueryKeys.root(viewerId);

export const profileActivityQueryKeys = {
  missions: (viewerId: string) => sessionRpcKey(viewerId, 'GamificationGrpc', 'GetUserMissions'),
  badgesRoot: (viewerId: string) => [...sessionRoot(viewerId), 'GamificationGrpc', 'GetUserBadges'] as const,
  badges: (viewerId: string, targetUserId?: string) =>
    sessionRpcKey(viewerId, 'GamificationGrpc', 'GetUserBadges', { targetUserId: targetUserId || null }),
  reputationRoot: (viewerId: string) => [...sessionRoot(viewerId), 'GamificationGrpc', 'GetReputationHistory'] as const,
  reputation: (viewerId: string, params: ReputationHistoryParams = {}) =>
    sessionRpcKey(viewerId, 'GamificationGrpc', 'GetReputationHistory', {
      cursor: params.cursor || null,
      pageSize: params.pageSize ?? 20,
    }),
};

export const profileActivityQueries = {
  missions: (viewerId: string) => queryOptions({
    queryKey: profileActivityQueryKeys.missions(viewerId),
    enabled: Boolean(viewerId.trim()),
    queryFn: (): Promise<UserMissionItem[]> => withViewerSession(viewerId, () => profileService.getUserMissions()),
  }),
  badges: (viewerId: string, targetUserId?: string) => queryOptions({
    queryKey: profileActivityQueryKeys.badges(viewerId, targetUserId),
    enabled: Boolean(viewerId.trim()),
    queryFn: (): Promise<UserBadgeItem[]> =>
      withViewerSession(viewerId, () => profileService.getUserBadges(targetUserId)),
  }),
  reputationHistory: (viewerId: string, params: ReputationHistoryParams = {}) => queryOptions({
    queryKey: profileActivityQueryKeys.reputation(viewerId, params),
    enabled: Boolean(viewerId.trim()),
    queryFn: (): Promise<{ items: ReputationHistoryItem[]; nextCursor?: string; hasMore: boolean }> =>
      withViewerSession(viewerId, () => profileService.getReputationHistory(params.cursor, params.pageSize ?? 20)),
  }),
};

type ClaimMissionInput = { missionId: string; periodKey?: string };
type SubmitReviewInput = { ekipId: string; targetUserId: string; score: number; commentText?: string };
type SubmitReportInput = {
  targetId: string;
  targetType: ReportTargetTypeValue;
  reason: ReportReasonCategoryValue;
  description?: string;
  evidenceMediaAssetIds?: string[];
};

type MutationVariables<T> = { input: T; session: ViewerSessionSnapshot };

export function useProfileActivityMutations(viewerId: string) {
  const mutationSessionRoot = viewerId.trim() ? sessionRoot(viewerId) : ['session', 'unavailable'] as const;
  const wrapMutation = <TInput, TOutput>(mutation: {
    mutateAsync: (variables: MutationVariables<TInput>) => Promise<TOutput>;
  }) => ({
    mutateAsync: (input: TInput) => mutation.mutateAsync({
      input,
      session: captureViewerSession(viewerId),
    }),
  });

  const claimMissionMutation = useMutation({
    mutationKey: [...mutationSessionRoot, 'mutation', 'GamificationGrpc', 'ClaimMissionReward'],
    mutationFn: async ({ input, session }: MutationVariables<ClaimMissionInput>) => {
      assertViewerSession(session);
      const response = await profileService.claimMissionReward(input.missionId, input.periodKey);
      assertViewerSession(session);
      return { input, response, session };
    },
    onSuccess: async ({ input, session }) => {
      assertViewerSession(session);
      queryClient.setQueryData<UserMissionItem[]>(profileActivityQueryKeys.missions(session.userId), (missions) =>
        missions?.map((mission) => mission.id === input.missionId && mission.periodKey === input.periodKey
          ? { ...mission, isClaimed: true }
          : mission)
      );
      await Promise.all([
        invalidateForSession(session, profileActivityQueryKeys.missions(session.userId), true),
        invalidateForSession(session, profileActivityQueryKeys.badgesRoot(session.userId)),
        invalidateForSession(session, profileActivityQueryKeys.reputationRoot(session.userId)),
        invalidateForSession(session, [...sessionQueryKeys.root(session.userId), 'UserGrpc', 'GetMyAccountOverview']),
      ]);
    },
  });

  const submitReviewMutation = useMutation({
    mutationKey: [...mutationSessionRoot, 'mutation', 'ProfileReviewGrpc', 'SubmitProfileReview'],
    mutationFn: async ({ input, session }: MutationVariables<SubmitReviewInput>) => {
      assertViewerSession(session);
      const reviewId = await profileService.submitProfileReview(input);
      assertViewerSession(session);
      return { input, reviewId, session };
    },
    onSuccess: async ({ input, session }) => {
      await invalidateForSession(session, profileQueryKeys.userProfile(session.userId, input.targetUserId), true);
    },
  });

  const submitReportMutation = useMutation({
    mutationKey: [...mutationSessionRoot, 'mutation', 'ModerationGrpc', 'SubmitAbuseReport'],
    mutationFn: async ({ input, session }: MutationVariables<SubmitReportInput>) => {
      assertViewerSession(session);
      const reportId = await profileService.submitAbuseReport(input);
      assertViewerSession(session);
      return { reportId, session };
    },
  });

  return {
    claimMissionReward: wrapMutation(claimMissionMutation),
    submitProfileReview: wrapMutation(submitReviewMutation),
    submitAbuseReport: wrapMutation(submitReportMutation),
  };
}
