import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { queryClient } from '@/src/services/queryClient';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassCard, GlassButton, GlassEmpty, GlassAvatar } from '@/src/components/glass';
import { TactileSegmented } from '@/src/components/common/TactileSegmented';
import { GlassSheet, ProfileScreenSkeleton } from '@/src/components/common';
import { StatBox } from '@/src/components/common/StatBox';
import { ProfileHeaderCard } from '../components/ProfileHeaderCard';
import { ProfileXpCard } from '../components/ProfileXpCard';
import { useMyProfileQuery, userQueryKeys } from '@/src/features/auth/services/userQueries';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import { ReputationHistorySheet } from '../components/ReputationHistorySheet';
import { AbuseReportSheet } from '../components/AbuseReportSheet';
import { ProfileReviewSheet } from '../components/ProfileReviewSheet';
import { EkipCard } from '@/src/features/ekip/components/EkipCard';
import {
  darkColors,
  lightColors,
  useTheme,
  colors as themeColors,
  brandColors,
  spacing,
  radii,
  sharedStyles,
} from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { Icons, Icon } from '@/src/lib/icons';
import { parseGrpcError } from '@/src/services/grpc';
import { EMPTY_PROFILE, useAuthStore } from '@/src/store/authStore';
import { ekipQueryKeys, userEkipsOptions } from '@/src/features/ekip/services/ekipQueries';
import {
  FriendRequestDirection,
  ViewerRelationStatusGrpc,
  type UserBadgeItem,
  type UserFriendItem,
  type UserMissionItem,
} from '../services/profileService';
import { profileQueries, profileQueryKeys, useUserRelationMutations } from '../services/profileQueries';
import { profileActivityQueries, profileActivityQueryKeys, useProfileActivityMutations } from '../services/profileActivityQueries';
import type { Group } from '@/src/types/database';

type ProfileListItem =
  | { kind: 'group'; value: Group }
  | { kind: 'badge'; value: UserBadgeItem }
  | { kind: 'mission'; value: UserMissionItem }
  | { kind: 'friend_request'; value: UserFriendItem }
  | { kind: 'friend'; value: UserFriendItem };

const PROFILE_BANNER_FALLBACK_STYLE = {
  light: { backgroundColor: lightColors.glassThinBg },
  dark: { backgroundColor: darkColors.glassThinBg },
};

const keyExtractor = (item: ProfileListItem) => {
  if (item.kind === 'friend_request') return `req-${item.value.userId}`;
  if (item.kind === 'friend') return `friend-${item.value.userId}`;
  return `${item.kind}-${item.value.id}`;
};

function ProfileItemSeparator() {
  return <View style={styles.itemSeparator} />;
}

const ProfileGroupCard = React.memo(function ProfileGroupCard({
  group,
  onOpenGroup,
}: {
  group: Group;
  onOpenGroup: (group: Group) => void;
}) {
  const onPress = useCallback(() => onOpenGroup(group), [group, onOpenGroup]);
  return <EkipCard group={group} onPress={onPress} />;
});

const BadgeItemIcon = React.memo(function BadgeItemIcon({
  name,
  unlocked,
}: {
  name: string;
  unlocked: boolean;
}) {
  return (
    <Icon
      name={name}
      size={18}
      color={unlocked ? brandColors.brandPink : darkColors.textTertiary}
      strokeWidth={2.4}
    />
  );
});

const ProfileBanner = React.memo(function ProfileBanner({
  bannerUrl,
  isDark,
}: {
  bannerUrl?: string | null;
  isDark: boolean;
}) {
  return (
    <View style={styles.bannerWrap}>
      {bannerUrl ? (
        <Image
          source={{ uri: bannerUrl }}
          style={styles.bannerImg}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={200}
        />
      ) : (
        <View
          style={[
            styles.bannerImg,
            PROFILE_BANNER_FALLBACK_STYLE[isDark ? 'dark' : 'light'],
          ]}
        />
      )}
      <LinearGradient
        colors={[themeColors.dark.overlay, themeColors.palette.transparent, themeColors.dark.overlay]}
        style={styles.bannerGradient}
      />
    </View>
  );
});

export function ProfileScreenComponent({
  userId,
  isOwnProfile,
  onOpenGroup,
  onOpenProfile,
  onOpenVerification,
  scrollY: externalScrollY,
  contentOffset = 0,
  isLoading = false,
}: {
  userId?: string;
  isOwnProfile: boolean;
  onBack?: () => void;
  onOpenGroup: (group: Group) => void;
  onOpenProfile?: (userId: string) => void;
  onOpenSettings: () => void;
  onOpenPersonalInfo?: () => void;
  onOpenVerification?: () => void;
  scrollY?: Animated.Value;
  contentOffset?: number;
  isLoading?: boolean;
}) {
  const me = useAuthStore((s) => s.me);
  const updateMe = useAuthStore((s) => s.updateMe);
  const sessionId = sessionStorage.getCachedSession()?.userId === me.id
    ? sessionStorage.getCachedSession()?.sessionId ?? ''
    : '';

  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { t, isRTL, language } = useI18n();
  const { showToast } = useToast();

  const [tab, setTab] = useState('activity');
  const [showActions, setShowActions] = useState(false);
  const [showReputationSheet, setShowReputationSheet] = useState(false);
  const [showReportSheet, setShowReportSheet] = useState(false);
  const [showReviewSheet, setShowReviewSheet] = useState(false);
  const [sharedReviewEkips, setSharedReviewEkips] = useState<Group[]>([]);
  const [isRelationBusy, setIsRelationBusy] = useState(false);
  const [claimingMissionId, setClaimingMissionId] = useState<string | null>(null);

  const [internalScrollY] = useState(() => new Animated.Value(0));
  const scrollY = externalScrollY ?? internalScrollY;

  const isMe = isOwnProfile || (Boolean(me.id) && userId === me.id) || userId === 'me';
  const targetUserId = isMe ? me.id : (userId ?? '');
  const myProfileQuery = useMyProfileQuery(me.id || 'unavailable', sessionId);
  const userEkipsQuery = useQuery({
    ...userEkipsOptions(me.id || 'unavailable', { targetUserId: targetUserId || 'unavailable', pageSize: 30 }),
    enabled: Boolean(me.id && targetUserId),
  });
  const ownEkipsQuery = useQuery({
    ...userEkipsOptions(me.id || 'unavailable', { targetUserId: me.id || 'unavailable', pageSize: 50 }),
    enabled: Boolean(me.id),
  });
  const userBadgesQuery = useQuery({
    ...profileActivityQueries.badges(me.id || 'unavailable', targetUserId || 'unavailable'),
    enabled: Boolean(me.id && targetUserId),
  });
  const userMissionsQuery = useQuery({
    ...profileActivityQueries.missions(me.id || 'unavailable'),
    enabled: Boolean(me.id && isMe),
  });
  const userEkips = useMemo(() => userEkipsQuery.data?.items.map((entry) => entry.group) ?? [], [userEkipsQuery.data?.items]);
  const userBadges = useMemo(() => userBadgesQuery.data ?? [], [userBadgesQuery.data]);
  const userMissions = useMemo(() => isMe ? userMissionsQuery.data ?? [] : [], [isMe, userMissionsQuery.data]);
  const isEkipsLoading = userEkipsQuery.isLoading;
  const isBadgesLoading = userBadgesQuery.isLoading;
  const isMissionsLoading = isMe && userMissionsQuery.isLoading;
  const isReviewEkipsLoading = userEkipsQuery.isLoading || ownEkipsQuery.isLoading;
  const remoteProfileQuery = useQuery({
    ...profileQueries.userProfile(me.id || 'unavailable', targetUserId || 'unavailable'),
    enabled: Boolean(me.id && targetUserId && !isMe),
  });
  const profileActivityMutations = useProfileActivityMutations(me.id);
  const userFriendsQuery = useQuery({
    ...profileQueries.userFriends(me.id || 'unavailable', { targetUserId: targetUserId || 'unavailable', pageSize: 30 }),
    enabled: Boolean(me.id && targetUserId),
  });
  const incomingRequestsQuery = useQuery({
    ...profileQueries.pendingFriendRequests(me.id || 'unavailable', {
      direction: FriendRequestDirection.INCOMING,
      pageSize: 20,
    }),
    enabled: Boolean(me.id && targetUserId && isMe),
  });
  useFocusEffect(useCallback(() => {
    if (!me.id || !targetUserId) return;
    const activeOnly = { refetchType: 'active' as const };
    void Promise.all([
      isMe
        ? queryClient.invalidateQueries({ queryKey: userQueryKeys.myProfile(me.id, sessionId), exact: true, ...activeOnly })
        : queryClient.invalidateQueries({ queryKey: profileQueries.userProfile(me.id, targetUserId).queryKey, exact: true, ...activeOnly }),
      queryClient.invalidateQueries({ queryKey: ekipQueryKeys.userEkips(me.id, { targetUserId, pageSize: 30 }), exact: true, ...activeOnly }),
      queryClient.invalidateQueries({ queryKey: profileActivityQueryKeys.badges(me.id, targetUserId), exact: true, ...activeOnly }),
      queryClient.invalidateQueries({ queryKey: profileQueryKeys.friends(me.id, { targetUserId, pageSize: 30 }), exact: true, ...activeOnly }),
      ...(isMe ? [
        queryClient.invalidateQueries({ queryKey: profileActivityQueryKeys.missions(me.id), exact: true, ...activeOnly }),
        queryClient.invalidateQueries({ queryKey: profileQueryKeys.pending(me.id, { direction: FriendRequestDirection.INCOMING, pageSize: 20 }), exact: true, ...activeOnly }),
      ] : []),
    ]).catch(() => {});
  }, [isMe, me.id, sessionId, targetUserId]));
  const relationMutations = useUserRelationMutations(me.id);
  const { sendFriendRequest, respondFriendRequest, unfollowUser, blockUser, unblockUser } = relationMutations;
  const remoteProfile = remoteProfileQuery.data?.profile;
  const remoteRelationStatus = remoteProfileQuery.data?.viewerRelationStatus;
  const userFriends = useMemo(() => userFriendsQuery.data?.items ?? [], [userFriendsQuery.data?.items]);
  const incomingRequests = useMemo(() => incomingRequestsQuery.data?.items ?? [], [incomingRequestsQuery.data?.items]);
  const isFriendsLoading = userFriendsQuery.isLoading || (isMe && incomingRequestsQuery.isLoading);
  const profileLoadError = remoteProfileQuery.error
    ? parseGrpcError(remoteProfileQuery.error, language).message
    : null;
  const relationStatus = isMe
    ? ViewerRelationStatusGrpc.SELF
    : (remoteRelationStatus ?? ViewerRelationStatusGrpc.NONE);

  useEffect(() => {
    if (isMe && myProfileQuery.data) updateMe(myProfileQuery.data);
  }, [isMe, myProfileQuery.data, updateMe]);

  const profile = useMemo(() => {
    if (isMe) return me;
    return remoteProfile ?? EMPTY_PROFILE;
  }, [isMe, me, remoteProfile]);

  const unlockedBadgesCount = useMemo(
    () => userBadges.filter((b) => b.isUnlocked).length,
    [userBadges]
  );

  const profileTabs = useMemo(
    () => [
      { label: t('profile.tabOps'), value: 'activity', icon: 'Layers' as const },
      { label: t('profile.tabMedals'), value: 'badges', icon: 'Award' as const },
      { label: t('profile.tabDirectives'), value: 'missions', icon: 'Target' as const },
      { label: t('profile.tabContacts'), value: 'friends', icon: 'Users' as const },
    ],
    [t]
  );

  const listData = useMemo<ProfileListItem[]>(() => {
    if (tab === 'activity') return userEkips.map((value) => ({ kind: 'group', value }));
    if (tab === 'badges') {
      const sorted = [...userBadges].sort((a, b) => Number(b.isUnlocked) - Number(a.isUnlocked));
      return sorted.map((value) => ({ kind: 'badge', value }));
    }
    if (tab === 'missions') {
      return isMe ? userMissions.map((value) => ({ kind: 'mission', value })) : [];
    }
    const reqItems: ProfileListItem[] = isMe
      ? incomingRequests.map((value) => ({ kind: 'friend_request', value }))
      : [];
    const friendItems: ProfileListItem[] = userFriends.map((value) => ({ kind: 'friend', value }));
    return [...reqItems, ...friendItems];
  }, [tab, userEkips, userBadges, isMe, userMissions, incomingRequests, userFriends]);

  const rowDirStyle = useMemo(
    () => ({ flexDirection: (isRTL ? 'row-reverse' : 'row') as 'row' | 'row-reverse' }),
    [isRTL]
  );

  const textDirStyle = useMemo(
    () => ({ textAlign: (isRTL ? 'right' : 'left') as 'left' | 'right' }),
    [isRTL]
  );

  const itemTextSpacing = useMemo(
    () => ({
      marginLeft: isRTL ? 0 : 10,
      marginRight: isRTL ? 10 : 0,
    }),
    [isRTL]
  );

  const handleClaimMission = useCallback(
    async (mission: UserMissionItem) => {
      if (claimingMissionId) return;
      setClaimingMissionId(mission.id);
      try {
        const res = await profileActivityMutations.claimMissionReward.mutateAsync({
          missionId: mission.id,
          periodKey: mission.periodKey,
        });
        updateMe({
          xp: res.response.totalXp,
          level: res.response.currentLevel,
          honor_score: res.response.totalHonor,
          reputation_level: `Level ${res.response.currentLevel}`,
        });
        showToast(
          isRTL
            ? `پاداش چالش (+${res.response.rewardXp} XP) دریافت شد!`
            : `Mission reward (+${res.response.rewardXp} XP) claimed!`,
          'success'
        );
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      } finally {
        setClaimingMissionId(null);
      }
    },
    [claimingMissionId, profileActivityMutations.claimMissionReward, updateMe, showToast, isRTL, language]
  );

  const handleRespondIncomingRequest = useCallback(
    async (requesterId: string, accept: boolean) => {
      if (isRelationBusy) return;
      setIsRelationBusy(true);
      try {
        await respondFriendRequest.mutateAsync({ requesterId, accept });
        showToast(
          accept
            ? isRTL
              ? 'درخواست دوستی تایید شد'
              : 'Friend request accepted'
            : isRTL
              ? 'درخواست دوستی رد شد'
              : 'Friend request declined'
        );
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      } finally {
        setIsRelationBusy(false);
      }
    },
    [isRelationBusy, respondFriendRequest, showToast, isRTL, language]
  );

  const renderItem = useCallback(
    ({ item }: { item: ProfileListItem }) => {
      if (item.kind === 'group') {
        return <ProfileGroupCard group={item.value} onOpenGroup={onOpenGroup} />;
      }

      if (item.kind === 'badge') {
        const badge = item.value;
        return (
          <GlassCard
            variant="thin"
            style={[
              styles.badgeCard,
              rowDirStyle,
              !badge.isUnlocked && { opacity: 0.55 },
            ]}
          >
            <View style={styles.badgeIcon}>
              <BadgeItemIcon name={badge.icon} unlocked={badge.isUnlocked} />
            </View>
            <View style={[styles.itemText, itemTextSpacing]}>
              <Text
                style={[styles.itemTitle, { color: colors.textPrimary }, textDirStyle]}
                numberOfLines={1}
              >
                {badge.title}
              </Text>
              <Text
                style={[styles.itemDescription, { color: colors.textTertiary }, textDirStyle]}
                numberOfLines={1}
              >
                {badge.description}
              </Text>
            </View>
            <Text
              style={[
                styles.badgeStateText,
                { color: badge.isUnlocked ? '#10b981' : colors.textTertiary },
              ]}
            >
              {badge.isUnlocked ? (isRTL ? 'باز شده' : 'Unlocked') : isRTL ? 'قفل' : 'Locked'}
            </Text>
          </GlassCard>
        );
      }

      if (item.kind === 'mission') {
        const mission = item.value;
        const progress = Math.min(
          100,
          Math.max(0, (mission.currentCount / (mission.targetCount || 1)) * 100)
        );
        const canClaim = mission.isCompleted && !mission.isClaimed;
        return (
          <GlassCard variant="thin" style={styles.missionCard}>
            <View style={[styles.missionTop, rowDirStyle]}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }, textDirStyle]}>
                {mission.title}
              </Text>
              <Text style={styles.missionReward}>
                +{mission.rewardXp} XP
                {mission.rewardHonor > 0 ? ` · +${mission.rewardHonor} Honor` : ''}
              </Text>
            </View>
            <Text style={[styles.itemDescription, { color: colors.textSecondary }, textDirStyle]}>
              {mission.description}
            </Text>
            <View style={[styles.missionProgressRow, rowDirStyle]}>
              <Text style={[styles.itemDescription, { color: colors.textTertiary }]}>
                {isRTL ? 'میزان پیشرفت' : 'Progress'}
              </Text>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {mission.currentCount} / {mission.targetCount}
              </Text>
            </View>
            <View
              style={[
                styles.missionProgressTrack,
                rowDirStyle,
                { backgroundColor: colors.glassThinBg, borderColor: colors.glassBorder },
              ]}
            >
              <View style={[styles.missionProgressBar, { width: `${progress}%` }]} />
            </View>
            {canClaim ? (
              <View style={{ marginTop: spacing.sm }}>
                <GlassButton
                  size="sm"
                  variant="primary"
                  disabled={claimingMissionId === mission.id}
                  onPress={() => handleClaimMission(mission)}
                >
                  {claimingMissionId === mission.id
                    ? t('common.loading')
                    : isRTL
                      ? 'دریافت پاداش'
                      : 'Claim Reward'}
                </GlassButton>
              </View>
            ) : mission.isClaimed ? (
              <Text style={[styles.missionComplete, { alignSelf: isRTL ? 'flex-end' : 'flex-start' }]}>
                {isRTL ? 'پاداش دریافت شد' : 'Reward Claimed'}
              </Text>
            ) : null}
          </GlassCard>
        );
      }

      if (item.kind === 'friend_request') {
        const reqUser = item.value;
        return (
          <GlassCard variant="thin" style={[styles.friendCard, rowDirStyle]}>
            <TouchableOpacity
              activeOpacity={0.8}
              style={[styles.friendInfoTouch, rowDirStyle]}
              onPress={() => onOpenProfile?.(reqUser.userId)}
            >
              <GlassAvatar
                src={reqUser.avatarUrl}
                name={`${reqUser.firstName} ${reqUser.lastName}`}
                size={42}
              />
              <View style={[styles.itemText, itemTextSpacing]}>
                <Text
                  style={[styles.itemTitle, { color: colors.textPrimary }, textDirStyle]}
                  numberOfLines={1}
                >
                  {reqUser.firstName} {reqUser.lastName}
                </Text>
                <Text
                  style={[styles.itemDescription, { color: brandColors.brandPink }, textDirStyle]}
                  numberOfLines={1}
                >
                  @{reqUser.username} · {isRTL ? 'درخواست دوستی' : 'Friend Request'}
                </Text>
              </View>
            </TouchableOpacity>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <GlassButton
                size="sm"
                variant="primary"
                disabled={isRelationBusy}
                onPress={() => handleRespondIncomingRequest(reqUser.userId, true)}
              >
                {isRTL ? 'تایید' : 'Accept'}
              </GlassButton>
              <GlassButton
                size="sm"
                variant="secondary"
                disabled={isRelationBusy}
                onPress={() => handleRespondIncomingRequest(reqUser.userId, false)}
              >
                {isRTL ? 'رد' : 'Decline'}
              </GlassButton>
            </View>
          </GlassCard>
        );
      }

      const friend = item.value;
      const ChevronIcon = isRTL ? Icons.ChevronLeft : Icons.ChevronRight;
      return (
        <TouchableOpacity activeOpacity={0.75} onPress={() => onOpenProfile?.(friend.userId)}>
          <GlassCard variant="thin" style={[styles.friendCard, rowDirStyle]}>
            <GlassAvatar
              src={friend.avatarUrl}
              name={`${friend.firstName} ${friend.lastName}`}
              size={42}
            />
            <View style={[styles.itemText, itemTextSpacing]}>
              <Text
                style={[styles.itemTitle, { color: colors.textPrimary }, textDirStyle]}
                numberOfLines={1}
              >
                {friend.firstName} {friend.lastName}
              </Text>
              <Text
                style={[styles.itemDescription, { color: colors.textTertiary }, textDirStyle]}
                numberOfLines={1}
              >
                @{friend.username}
              </Text>
            </View>
            <ChevronIcon size={18} color={colors.textTertiary} />
          </GlassCard>
        </TouchableOpacity>
      );
    },
    [
      colors,
      isRTL,
      itemTextSpacing,
      onOpenGroup,
      onOpenProfile,
      rowDirStyle,
      textDirStyle,
      claimingMissionId,
      handleClaimMission,
      t,
      isRelationBusy,
      handleRespondIncomingRequest,
    ]
  );

  const scrollContentStyle = useMemo(
    () => [
      styles.scrollContent,
      {
        paddingBottom: isOwnProfile ? spacing.bottomNavClearance + insets.bottom : spacing.xxl + insets.bottom,
      },
    ],
    [insets.bottom, isOwnProfile]
  );

  const initialOffset = useMemo(
    () => (contentOffset > 0 ? { x: 0, y: contentOffset } : undefined),
    [contentOffset]
  );

  const onScroll = useMemo(
    () =>
      Animated.event(
        [{ nativeEvent: { contentOffset: { y: scrollY } } }],
        { useNativeDriver: Platform.OS !== 'web' }
      ),
    [scrollY]
  );

  const closeActions = useCallback(() => setShowActions(false), []);

  const handleOpenReportSheet = useCallback(() => {
    setShowActions(false);
    setShowReportSheet(true);
  }, []);

  const handleOpenReviewSheet = useCallback(() => {
    setShowActions(false);
    if (userEkipsQuery.isError || ownEkipsQuery.isError) {
      showToast(isRTL ? 'اطلاعات اکیپ‌ها بارگذاری نشد' : 'Could not load ekip details', 'error');
      return;
    }
    const ownEkipIds = new Set((ownEkipsQuery.data?.items ?? []).map((entry) => entry.group.id));
    setSharedReviewEkips((userEkipsQuery.data?.items ?? [])
      .map((entry) => entry.group)
      .filter((ekip) => ownEkipIds.has(ekip.id)));
    setShowReviewSheet(true);
  }, [isRTL, ownEkipsQuery.data?.items, ownEkipsQuery.isError, showToast, userEkipsQuery.data?.items, userEkipsQuery.isError]);

  const handlePrimaryRelationAction = useCallback(async () => {
    if (!profile.id || isRelationBusy) return;
    setIsRelationBusy(true);
    try {
      if (relationStatus === ViewerRelationStatusGrpc.PENDING_INCOMING) {
        await respondFriendRequest.mutateAsync({ requesterId: profile.id, accept: true });
        showToast(isRTL ? 'درخواست دوستی تایید شد' : 'Friend request accepted');
      } else if (relationStatus === ViewerRelationStatusGrpc.FRIENDS) {
        await unfollowUser.mutateAsync(profile.id);
        showToast(isRTL ? 'دوستی / ارتباط لغو شد' : 'Removed friend');
      } else if (relationStatus === ViewerRelationStatusGrpc.BLOCKED_BY_ME) {
        await unblockUser.mutateAsync(profile.id);
        showToast(isRTL ? 'رفع مسدودی انجام شد' : 'User unblocked');
      } else if (relationStatus === ViewerRelationStatusGrpc.NONE) {
        await sendFriendRequest.mutateAsync(profile.id);
        showToast(isRTL ? 'درخواست دوستی ارسال شد' : 'Friend request sent');
      }
      setShowActions(false);
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsRelationBusy(false);
    }
  }, [profile.id, isRelationBusy, relationStatus, respondFriendRequest, unfollowUser, unblockUser, sendFriendRequest, isRTL, showToast, language]);

  const handleRejectIncoming = useCallback(async () => {
    if (!profile.id || isRelationBusy) return;
    setIsRelationBusy(true);
    try {
      await respondFriendRequest.mutateAsync({ requesterId: profile.id, accept: false });
      showToast(isRTL ? 'درخواست دوستی رد شد' : 'Friend request declined');
      setShowActions(false);
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsRelationBusy(false);
    }
  }, [profile.id, isRelationBusy, respondFriendRequest, isRTL, showToast, language]);

  const handleToggleBlock = useCallback(async () => {
    if (!profile.id || isRelationBusy) return;
    setIsRelationBusy(true);
    try {
      if (relationStatus === ViewerRelationStatusGrpc.BLOCKED_BY_ME) {
        await unblockUser.mutateAsync(profile.id);
        showToast(isRTL ? 'رفع مسدودی انجام شد' : 'User unblocked');
      } else {
        await blockUser.mutateAsync(profile.id);
        showToast(isRTL ? 'کاربر مسدود شد' : 'User blocked');
      }
      setShowActions(false);
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsRelationBusy(false);
    }
  }, [profile.id, isRelationBusy, relationStatus, unblockUser, blockUser, isRTL, showToast, language]);

  const handleOpenActions = useCallback(() => setShowActions(true), []);

  const isFriendAccepted = relationStatus === ViewerRelationStatusGrpc.FRIENDS;

  const listHeader = useMemo(
    () => (
      <View>
        <ProfileBanner bannerUrl={profile.banner_url} isDark={isDark} />
        <ProfileHeaderCard
          profile={profile}
          isOwnProfile={isOwnProfile}
          isFriend={isFriendAccepted}
          relationStatus={relationStatus}
          onAddFriend={handlePrimaryRelationAction}
          onOpenActions={handleOpenActions}
          onOpenVerification={onOpenVerification}
          hideAvatar
        />
        <View style={[styles.statsRow, rowDirStyle]}>
          <StatBox icon="Layers" value={userEkips.length} label={t('profile.operations')} />
          <StatBox icon="Award" value={unlockedBadgesCount} label={t('profile.medals')} />
          <StatBox icon="Users" value={userFriends.length} label={t('profile.contacts')} />
          <StatBox icon="Shield" value={profile.honor_score} label={t('profile.readiness')} highlight />
        </View>
        <View style={styles.xpWrap}>
          <ProfileXpCard
            profile={profile}
            onPressHistory={isOwnProfile ? () => setShowReputationSheet(true) : undefined}
          />
        </View>
        <View style={styles.tabsWrap}>
          <TactileSegmented options={profileTabs} value={tab} onChange={setTab} />
        </View>
        <View style={styles.headerBottomSpacer} />
      </View>
    ),
    [
      profile,
      isDark,
      isOwnProfile,
      isFriendAccepted,
      relationStatus,
      handlePrimaryRelationAction,
      handleOpenActions,
      onOpenVerification,
      rowDirStyle,
      userEkips.length,
      t,
      unlockedBadgesCount,
      userFriends.length,
      profileTabs,
      tab,
    ]
  );

  const activeTabLoading =
    (tab === 'activity' && isEkipsLoading) ||
    (tab === 'badges' && isBadgesLoading) ||
    (tab === 'missions' && isMissionsLoading) ||
    (tab === 'friends' && isFriendsLoading);

  const emptyComponent = useMemo(() => {
    if (activeTabLoading) {
      return (
        <View style={[styles.tabContentWrap, { paddingVertical: spacing.xxl, alignItems: 'center' }]}>
          <ActivityIndicator size="small" color={colors.brandPink} />
        </View>
      );
    }

    const emptyNode =
      tab === 'activity' ? (
        <GlassEmpty
          icon="Layers"
          title={t('profile.noMissions')}
          subtitle={
            isRTL
              ? 'در اکیپ‌ها و دورهمی‌های مختلف شرکت کنید تا آمار فعالیت شما ثبت شود.'
              : 'Join Ekips and hangouts to build your activity stats.'
          }
        />
      ) : tab === 'badges' ? (
        <GlassEmpty
          icon="Award"
          title={isRTL ? 'هنوز نشانی دریافت نکرده‌اید' : 'No badges earned'}
          subtitle={
            isRTL
              ? 'در دورهمی‌ها شرکت کنید و چالش‌ها را کامل کنید تا نشان‌ها فعال شوند.'
              : 'Join hangouts and complete challenges to unlock badges.'
          }
        />
      ) : tab === 'missions' ? (
        <GlassEmpty
          icon="Target"
          title={
            !isMe
              ? isRTL
                ? 'چالش‌ها فقط در پروفایل شخصی نمایش داده می‌شوند'
                : 'Challenges are private to your own profile'
              : isRTL
                ? 'هیچ چالش فعالی وجود ندارد'
                : 'No active challenges'
          }
          subtitle={
            !isMe
              ? ''
              : isRTL
                ? 'چالش‌ها و ماموریت‌های جدید به زودی اضافه خواهند شد.'
                : 'New social challenges are added periodically.'
          }
        />
      ) : (
        <GlassEmpty
          icon="Users"
          title={isRTL ? 'هیچ مخاطبی متصل نشده است' : 'No linked contacts'}
          subtitle={
            isRTL
              ? 'با سایر اعضای فعال در اکیپ‌ها ارتباط برقرار کنید.'
              : 'Connect with active members across Ekips.'
          }
        />
      );

    return <View style={styles.tabContentWrap}>{emptyNode}</View>;
  }, [activeTabLoading, colors.brandPink, isMe, isRTL, t, tab]);

  const renderListItem = useCallback(
    ({ item }: { item: ProfileListItem }) => (
      <View style={styles.tabContentWrap}>{renderItem({ item })}</View>
    ),
    [renderItem]
  );

  if (isLoading || (!isMe && remoteProfileQuery.isLoading)) {
    return (
      <View style={styles.container}>
        <ProfileScreenSkeleton />
      </View>
    );
  }

  if (!isMe && profileLoadError && !remoteProfile) {
    return (
      <View style={[styles.container, styles.errorWrap]}>
        <GlassEmpty
          icon="AlertCircle"
          title={isRTL ? 'خطا در دریافت پروفایل' : 'Failed to load profile'}
          subtitle={profileLoadError}
        />
        {userId && (
          <GlassButton
            variant="secondary"
            onPress={() => {
              void remoteProfileQuery.refetch().catch(() => {});
            }}
          >
            {t('common.tryAgain')}
          </GlassButton>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Animated.FlatList<ProfileListItem>
        data={listData}
        contentOffset={initialOffset}
        renderItem={renderListItem}
        keyExtractor={keyExtractor}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={emptyComponent}
        ItemSeparatorComponent={ProfileItemSeparator}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={scrollContentStyle}
        scrollEventThrottle={16}
        onScroll={onScroll}
      />

      <GlassSheet
        open={showActions}
        onClose={closeActions}
        title={isRTL ? 'گزینه‌های کاربر' : 'Operative Options'}
      >
        <View style={{ gap: spacing.md, paddingVertical: spacing.sm }}>
          {relationStatus === ViewerRelationStatusGrpc.PENDING_INCOMING ? (
            <>
              <GlassButton
                fullWidth
                variant="primary"
                disabled={isRelationBusy}
                onPress={handlePrimaryRelationAction}
              >
                {isRTL ? 'تایید درخواست دوستی' : 'Accept Friend Request'}
              </GlassButton>
              <GlassButton
                fullWidth
                variant="secondary"
                disabled={isRelationBusy}
                onPress={handleRejectIncoming}
              >
                {isRTL ? 'رد درخواست دوستی' : 'Decline Friend Request'}
              </GlassButton>
            </>
          ) : relationStatus === ViewerRelationStatusGrpc.FRIENDS ? (
            <GlassButton
              fullWidth
              variant="secondary"
              disabled={isRelationBusy}
              onPress={handlePrimaryRelationAction}
            >
              {isRTL ? 'لغو دوستی / ارتباط' : 'Remove Friend'}
            </GlassButton>
          ) : relationStatus === ViewerRelationStatusGrpc.NONE ? (
            <GlassButton
              fullWidth
              variant="secondary"
              disabled={isRelationBusy}
              onPress={handlePrimaryRelationAction}
            >
              {isRTL ? 'ارسال درخواست دوستی' : 'Send Friend Request'}
            </GlassButton>
          ) : null}

          <GlassButton fullWidth variant="secondary" onPress={handleOpenReviewSheet}>
            {isRTL ? 'ثبت امتیاز و نظر' : 'Rate & Review User'}
          </GlassButton>

          <GlassButton fullWidth variant="danger" disabled={isRelationBusy} onPress={handleToggleBlock}>
            {relationStatus === ViewerRelationStatusGrpc.BLOCKED_BY_ME
              ? isRTL
                ? 'رفع مسدودی کاربر'
                : 'Unblock User'
              : isRTL
                ? 'مسدود کردن کاربر'
                : 'Block User'}
          </GlassButton>

          <GlassButton fullWidth variant="danger" onPress={handleOpenReportSheet}>
            {isRTL ? 'ثبت گزارش تخلف' : 'Report User'}
          </GlassButton>
        </View>
      </GlassSheet>

      {isOwnProfile && (
        <ReputationHistorySheet
          open={showReputationSheet}
          onClose={() => setShowReputationSheet(false)}
        />
      )}

      {!isOwnProfile && profile.id ? (
        <>
          <AbuseReportSheet
            open={showReportSheet}
            targetUserId={profile.id}
            onClose={() => setShowReportSheet(false)}
          />
          <ProfileReviewSheet
            key={profile.id}
            open={showReviewSheet}
            targetUserId={profile.id}
            ekips={sharedReviewEkips}
            isLoadingEkips={isReviewEkipsLoading}
            onClose={() => setShowReviewSheet(false)}
          />
        </>
      ) : null}
    </View>
  );
}

export const ProfileScreen = React.memo(ProfileScreenComponent);

const styles = StyleSheet.create({
  container: {
    ...sharedStyles.screenContainer,
  },
  errorWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.screenPadding,
    gap: spacing.md,
  },
  scrollContent: {
    paddingBottom: spacing.xxl,
  },
  bannerWrap: {
    position: 'relative',
    height: 180,
    width: '100%',
  },
  bannerImg: {
    width: '100%',
    height: '100%',
  },
  bannerGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  statsRow: {
    ...sharedStyles.row,
    gap: spacing.sm,
    paddingHorizontal: spacing.screenPadding,
    marginTop: spacing.md,
  },
  xpWrap: {
    paddingHorizontal: spacing.screenPadding,
    marginTop: spacing.md,
  },
  tabsWrap: {
    paddingHorizontal: spacing.screenPadding,
    marginTop: spacing.sm,
  },
  headerBottomSpacer: {
    height: spacing.md,
  },
  itemSeparator: {
    height: spacing.sm,
  },
  tabContentWrap: {
    paddingHorizontal: spacing.screenPadding,
  },
  badgeCard: {
    ...sharedStyles.row,
    padding: spacing.sm,
    borderRadius: radii.lg,
  },
  badgeIcon: {
    width: 38,
    height: 38,
    borderRadius: radii.input,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: darkColors.glassPillBg,
  },
  badgeStateText: {
    fontSize: 10,
    fontWeight: '700',
  },
  itemText: {
    flex: 1,
    minWidth: 0,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  itemDescription: {
    fontSize: 11,
    marginTop: spacing.xxs,
  },
  missionCard: {
    padding: spacing.md,
    borderRadius: radii.card,
  },
  missionTop: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  missionReward: {
    fontSize: 11,
    fontWeight: '800',
    color: darkColors.brandPink,
  },
  missionProgressRow: {
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  missionProgressTrack: {
    height: 8,
    borderRadius: radii.xxs,
    borderWidth: 1,
    overflow: 'hidden',
  },
  missionProgressBar: {
    height: '100%',
    borderRadius: radii.xxs,
    backgroundColor: darkColors.brandPink,
  },
  missionComplete: {
    fontSize: 10,
    fontWeight: '700',
    color: darkColors.success,
    marginTop: spacing.sm,
  },
  friendCard: {
    ...sharedStyles.row,
    padding: spacing.sm,
    borderRadius: radii.card,
    gap: spacing.sm,
  },
  friendInfoTouch: {
    flex: 1,
    alignItems: 'center',
    minWidth: 0,
  },
});
