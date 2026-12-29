import { timestampDate } from '@bufbuild/protobuf/wkt';
import { createIdempotencyKey, grpcClients } from '@/src/services/grpc';
import { locationService } from '@/src/services/location/locationService';
import { mediaService } from '@/src/services/media/mediaService';
import { mapUserProfileToAppProfile } from '@/src/features/auth/services/authService';
import { ViewerRelationStatusGrpc } from '@/src/services/grpc/generated/User_pb';
import { FriendRequestDirectionGrpc } from '@/src/services/grpc/generated/user_relation_pb';
import type { Profile } from '@/src/types/database';

export { ViewerRelationStatusGrpc };

export const FriendRequestDirection = {
  INCOMING: FriendRequestDirectionGrpc.INCOMING,
  OUTGOING: FriendRequestDirectionGrpc.OUTGOING,
} as const;

export const ReportTargetType = {
  USER_PROFILE: 1,
  EKIP: 2,
  PROFILE_REVIEW: 3,
  CHAT_MESSAGE: 4,
  NO_SHOW_ATTENDANCE: 5,
} as const;

export const ReportReasonCategory = {
  FAKE_PROFILE: 1,
  HARASSMENT: 2,
  SCAM: 3,
  SPAM: 4,
  INAPPROPRIATE_CONTENT: 5,
  NO_SHOW_AT_EVENT: 6,
  INSULT: 7,
  SEXUAL_CONTENT: 8,
} as const;

export type ReportTargetTypeValue = (typeof ReportTargetType)[keyof typeof ReportTargetType];
export type ReportReasonCategoryValue = (typeof ReportReasonCategory)[keyof typeof ReportReasonCategory];

export interface ReputationHistoryItem {
  id: string;
  eventType: number;
  xpDelta: number;
  xpBalanceAfter: number;
  honorDelta: number;
  honorBalanceAfter: number;
  description?: string;
  referenceEntityType?: string;
  referenceEntityId?: string;
  createdAtIso: string;
}

export interface UserBadgeItem {
  id: string;
  code: string;
  title: string;
  description: string;
  icon: string;
  threshold: number;
  isUnlocked: boolean;
  unlockedAtIso: string | null;
}

export interface UserMissionItem {
  id: string;
  code: string;
  title: string;
  description: string;
  recurrence: number;
  periodKey: string;
  currentCount: number;
  targetCount: number;
  rewardXp: number;
  rewardHonor: number;
  rewardBadgeId?: string;
  isCompleted: boolean;
  isClaimed: boolean;
}

export interface UserFriendItem {
  relationId: string;
  userId: string;
  username: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  isFaceVerified: boolean;
  isNationalIdVerified: boolean;
  sinceIso: string;
}

export interface BlockedUserItem {
  relationId: string;
  userId: string;
  username: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  blockedAtIso: string;
}

export interface ProfileDetailsPayload {
  firstName?: string;
  lastName?: string;
  bio?: string | null;
  jobTitle?: string | null;
  cityId?: string | null;
  mbtiTypes?: number | null;
  birthDate?: string;
  userGender?: number;
}

const BADGE_ICON_MAP: Record<string, string> = {
  award: 'Award',
  trophy: 'Trophy',
  crown: 'Crown',
  star: 'Star',
  shield: 'Shield',
  shield_check: 'ShieldCheck',
  badge_check: 'BadgeCheck',
  sparkles: 'Sparkles',
  flame: 'Flame',
  zap: 'Zap',
  heart: 'Heart',
  users: 'Users',
  compass: 'Compass',
  target: 'Target',
};

function normalizeBadgeIcon(rawKey: string): string {
  const key = rawKey.trim().toLowerCase().replace(/-/g, '_');
  return BADGE_ICON_MAP[key] ?? 'Award';
}

export const profileService = {
  async getUserProfile(userId: string): Promise<{
    profile: Profile;
    cityId?: string;
    isSearchable: boolean;
    showContacts: boolean;
    showLastSeen: boolean;
    ratingsCount: number;
    publicScore: number;
    moodDescription?: string;
    moodColor?: string;
    viewerRelationStatus: ViewerRelationStatusGrpc;
  }> {
    const dto = await grpcClients.user.getUserProfile({ userId });
    const [avatarUrl, bannerUrl] = await Promise.all([
      mediaService.resolveMediaUrl(dto.avatarAssetId),
      mediaService.resolveMediaUrl(dto.bannerAssetId),
    ]);
    const cityLabel = locationService.getCachedCityLabel(dto.cityId);
    const profile = mapUserProfileToAppProfile(dto, {
      avatarUrl,
      bannerUrl,
      cityLabel,
    });

    return {
      profile,
      cityId: dto.cityId,
      isSearchable: dto.isSearchable,
      showContacts: dto.showContacts,
      showLastSeen: dto.showLastSeen,
      ratingsCount: dto.ratingsCount,
      publicScore: dto.publicScore,
      moodDescription: dto.moodWidget?.moodDescription,
      moodColor: dto.moodWidget?.moodColor,
      viewerRelationStatus: dto.viewerRelationStatus,
    };
  },

  async updateProfileDetails(payload: ProfileDetailsPayload): Promise<boolean> {
    const paths = Object.keys(payload).map((key) => key.replace(/[A-Z]/g, c => '_' + c.toLowerCase()));
    if (!paths.length) return true;
    const res = await grpcClients.user.updateProfileDetails({
      patch: {
        ...payload,
        bio: payload.bio ?? undefined,
        jobTitle: payload.jobTitle ?? undefined,
        cityId: payload.cityId ?? undefined,
        mbtiTypes: payload.mbtiTypes ?? undefined,
      },
      updateMask: { paths },
    });
    return res.success;
  },

  async updateProfileMedia(params: {
    avatarAssetId?: string;
    bannerAssetId?: string;
    clearAvatar?: boolean;
    clearBanner?: boolean;
  }): Promise<boolean> {
    const res = await grpcClients.user.updateProfileMedia({
      avatarAssetId: params.avatarAssetId,
      bannerAssetId: params.bannerAssetId,
      clearAvatar: Boolean(params.clearAvatar),
      clearBanner: Boolean(params.clearBanner),
    });
    return res.success;
  },

  async setMoodWidget(params: {
    moodEmoji?: string;
    moodDescription?: string;
    moodColor?: string;
    clearMood?: boolean;
  }): Promise<boolean> {
    const res = await grpcClients.user.setMoodWidget({
      moodEmoji: params.moodEmoji,
      moodDescription: params.moodDescription,
      moodColor: params.moodColor,
      clearMood: Boolean(params.clearMood),
    });
    return res.success;
  },

  async updateSocialLinks(links: { platform: string; url: string }[]): Promise<boolean> {
    const res = await grpcClients.user.updateUserSocialLinks({
      socialLinks: links.map((item) => ({
        platform: item.platform.trim(),
        url: item.url.trim(),
      })),
    });
    return res.success;
  },

  async updateInterests(interests: string[]): Promise<boolean> {
    const res = await grpcClients.user.updateUserInterests({ interests });
    return res.success;
  },

  async updateProfilePrivacy(params: { isSearchable?: boolean; showLastSeen?: boolean; showContacts?: boolean }): Promise<boolean> {
    const paths = Object.keys(params).map((key) => key.replace(/[A-Z]/g, c => '_' + c.toLowerCase()));
    const res = await grpcClients.user.updateProfilePrivacy({ patch: params, updateMask: { paths } });
    return res.success;
  },

  async submitFaceVerification(selfieMediaAssetId: string): Promise<{ attemptId: string; status: number }> {
    const res = await grpcClients.user.submitFaceVerification({
      selfieMediaAssetId,
    });
    return { attemptId: res.attemptId, status: res.status };
  },

  async getMyFaceVerificationStatus(): Promise<{
    isFaceVerified: boolean;
    verifiedFaceAssetId?: string;
    latestAttempt?: {
      attemptId: string;
      avatarAssetId: string;
      selfieAssetId: string;
      isAvatarReVerification: boolean;
      status: number;
      similarityScore?: number;
      livenessScore?: number;
      failureReason?: string;
      createdAt: string;
      processedAt?: string;
    };
  }> {
    const res = await grpcClients.user.getMyFaceVerificationStatus({});
    const attempt = res.latestAttempt;
    return {
      isFaceVerified: res.isFaceVerified,
      verifiedFaceAssetId: res.verifiedFaceAssetId,
      latestAttempt: attempt
        ? {
            attemptId: attempt.attemptId,
            avatarAssetId: attempt.avatarAssetId,
            selfieAssetId: attempt.selfieAssetId,
            isAvatarReVerification: attempt.isAvatarReVerification,
            status: attempt.status,
            similarityScore: attempt.similarityScore,
            livenessScore: attempt.livenessScore,
            failureReason: attempt.failureReason,
            createdAt: attempt.createdAtUtc ? timestampDate(attempt.createdAtUtc).toISOString() : '',
            processedAt: attempt.processedAtUtc
              ? timestampDate(attempt.processedAtUtc).toISOString()
              : undefined,
          }
        : undefined,
    };
  },

  async changeUsername(newUsername: string): Promise<{ success: boolean; username: string }> {
    const res = await grpcClients.user.changeUsername({ newUsername: newUsername.trim() });
    return { success: res.success, username: res.username };
  },

  async searchUsers(params: {
    query: string;
    cursor?: string;
    pageSize?: number;
  }): Promise<{
    items: {
      id: string;
      username: string;
      first_name: string;
      last_name: string;
      avatar_url: string | null;
      is_verified: boolean;
      is_identity_verified: boolean;
      level: number;
    }[];
    nextCursor?: string;
    hasMore: boolean;
  }> {
    const res = await grpcClients.user.searchUsers({
      query: params.query.trim(),
      cursor: params.cursor || undefined,
      pageSize: params.pageSize ?? 20,
    });
    const items = await Promise.all(
      res.items.map(async (item) => ({
        id: item.userId,
        username: item.username,
        first_name: item.firstName,
        last_name: item.lastName,
        avatar_url: await mediaService.resolveMediaUrl(item.avatarAssetId),
        is_verified: item.isFaceVerified,
        is_identity_verified: item.isNationalIdVerified,
        level: item.currentLevel,
      }))
    );
    return { items, nextCursor: res.nextCursor, hasMore: res.hasMore };
  },

  async sendFriendRequest(targetUserId: string): Promise<boolean> {
    const res = await grpcClients.userRelation.sendFriendRequest({ targetUserId });
    return res.success;
  },

  async respondFriendRequest(requesterId: string, accept: boolean): Promise<boolean> {
    const res = await grpcClients.userRelation.respondFriendRequest({ requesterId, accept });
    return res.success;
  },

  async unfollowUser(targetUserId: string): Promise<boolean> {
    const res = await grpcClients.userRelation.unfollowUser({ targetUserId });
    return res.success;
  },

  async blockUser(targetUserId: string): Promise<boolean> {
    const res = await grpcClients.userRelation.blockUser({ targetUserId });
    return res.success;
  },

  async unblockUser(targetUserId: string): Promise<boolean> {
    const res = await grpcClients.userRelation.unblockUser({ targetUserId });
    return res.success;
  },

  async getBlockedUsers(params: {
    cursor?: string;
    pageSize?: number;
  } = {}): Promise<{ items: BlockedUserItem[]; nextCursor?: string; hasMore: boolean }> {
    const res = await grpcClients.userRelation.getBlockedUsers({
      cursor: params.cursor || undefined,
      pageSize: params.pageSize ?? 50,
    });
    const items = await Promise.all(res.items.map(async (item) => ({
      relationId: item.relationId,
      userId: item.userId,
      username: item.username,
      firstName: item.firstName,
      lastName: item.lastName,
      avatarUrl: await mediaService.resolveMediaUrl(item.avatarAssetId),
      blockedAtIso: item.blockedAtUtc ? timestampDate(item.blockedAtUtc).toISOString() : '',
    })));
    return { items, nextCursor: res.nextCursor, hasMore: res.hasMore };
  },

  async getUserFriends(params: {
    targetUserId: string;
    search?: string;
    cursor?: string;
    pageSize?: number;
  }): Promise<{ items: UserFriendItem[]; nextCursor?: string }> {
    const res = await grpcClients.userRelation.getUserFriends({
      targetUserId: params.targetUserId,
      search: params.search?.trim() || undefined,
      cursor: params.cursor || undefined,
      pageSize: params.pageSize ?? 25,
    });

    const items = await Promise.all(
      res.items.map(async (item) => ({
        relationId: item.relationId,
        userId: item.userId,
        username: item.username,
        firstName: item.firstName,
        lastName: item.lastName,
        avatarUrl: await mediaService.resolveMediaUrl(item.avatarAssetId),
        isFaceVerified: item.isFaceVerified,
        isNationalIdVerified: item.isNationalIdVerified,
        sinceIso: item.friendsSinceUtc ? timestampDate(item.friendsSinceUtc).toISOString() : '',
      }))
    );

    return { items, nextCursor: res.nextCursor };
  },

  async getPendingFriendRequests(params: {
    direction: FriendRequestDirectionGrpc;
    cursor?: string;
    pageSize?: number;
  }): Promise<{ items: UserFriendItem[]; nextCursor?: string }> {
    const res = await grpcClients.userRelation.getPendingFriendRequests({
      direction: params.direction,
      cursor: params.cursor || undefined,
      pageSize: params.pageSize ?? 25,
    });

    const items = await Promise.all(
      res.items.map(async (item) => ({
        relationId: item.relationId,
        userId: item.userId,
        username: item.username,
        firstName: item.firstName,
        lastName: item.lastName,
        avatarUrl: await mediaService.resolveMediaUrl(item.avatarAssetId),
        isFaceVerified: item.isFaceVerified,
        isNationalIdVerified: item.isNationalIdVerified,
        sinceIso: item.requestedAtUtc ? timestampDate(item.requestedAtUtc).toISOString() : '',
      }))
    );

    return { items, nextCursor: res.nextCursor };
  },

  async getReputationHistory(cursor?: string, pageSize = 20): Promise<{
    items: ReputationHistoryItem[];
    nextCursor?: string;
    hasMore: boolean;
  }> {
    const res = await grpcClients.gamification.getReputationHistory({
      cursor: cursor || undefined,
      pageSize,
    });

    return {
      items: res.items.map((item) => ({
        id: item.id,
        eventType: item.eventType,
        xpDelta: item.xpDelta,
        xpBalanceAfter: item.xpBalanceAfter,
        honorDelta: item.honorDelta,
        honorBalanceAfter: item.honorBalanceAfter,
        description: item.description,
        referenceEntityType: item.referenceEntityType,
        referenceEntityId: item.referenceEntityId,
        createdAtIso: item.createdAtUtc ? timestampDate(item.createdAtUtc).toISOString() : '',
      })),
      nextCursor: res.nextCursor,
      hasMore: res.hasMore,
    };
  },

  async getUserBadges(targetUserId?: string): Promise<UserBadgeItem[]> {
    const res = await grpcClients.gamification.getUserBadges({
      targetUserId: targetUserId || undefined,
    });
    return res.items.map((item) => ({
      id: item.badgeId,
      code: item.code,
      title: item.title,
      description: item.description,
      icon: normalizeBadgeIcon(item.iconKey),
      threshold: item.threshold,
      isUnlocked: item.isUnlocked,
      unlockedAtIso: item.unlockedAtUtc ? timestampDate(item.unlockedAtUtc).toISOString() : null,
    }));
  },

  async getUserMissions(): Promise<UserMissionItem[]> {
    const res = await grpcClients.gamification.getUserMissions({});
    return res.items.map((item) => ({
      id: item.missionId,
      code: item.code,
      title: item.title,
      description: item.description,
      recurrence: item.recurrence,
      periodKey: item.periodKey,
      currentCount: item.currentCount,
      targetCount: item.targetCount,
      rewardXp: item.rewardXp,
      rewardHonor: item.rewardHonor,
      rewardBadgeId: item.rewardBadgeId,
      isCompleted: item.isCompleted,
      isClaimed: item.isClaimed,
    }));
  },

  async claimMissionReward(missionId: string, periodKey?: string): Promise<{
    rewardXp: number;
    rewardHonor: number;
    totalXp: number;
    currentLevel: number;
    totalHonor: number;
    unlockedBadgeId?: string;
  }> {
    const res = await grpcClients.gamification.claimMissionReward({
      missionId,
      periodKey: periodKey || undefined,
    });
    return {
      rewardXp: res.rewardXp,
      rewardHonor: res.rewardHonor,
      totalXp: res.totalXp,
      currentLevel: res.currentLevel,
      totalHonor: res.totalHonor,
      unlockedBadgeId: res.unlockedBadgeId,
    };
  },

  async submitProfileReview(params: {
    ekipId: string;
    targetUserId: string;
    score: number;
    commentText?: string;
  }): Promise<string> {
    const res = await grpcClients.profileReview.submitProfileReview({
      idempotencyKey: createIdempotencyKey(),
      ekipId: params.ekipId,
      targetUserId: params.targetUserId,
      score: params.score,
      commentText: params.commentText?.trim() || undefined,
    });
    return res.reviewId;
  },

  async submitAbuseReport(params: {
    targetId: string;
    targetType: ReportTargetTypeValue;
    reason: ReportReasonCategoryValue;
    description?: string;
    evidenceMediaAssetIds?: string[];
  }): Promise<string> {
    const res = await grpcClients.moderation.submitAbuseReport({
      idempotencyKey: createIdempotencyKey(),
      targetId: params.targetId,
      targetType: params.targetType,
      reason: params.reason,
      description: params.description?.trim() || undefined,
      evidenceMediaAssetIds: params.evidenceMediaAssetIds ?? [],
    });
    return res.reportId;
  },
};
