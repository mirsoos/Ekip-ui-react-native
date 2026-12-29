import React, { useState, useMemo, useCallback, useEffect } from 'react';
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
import { authService } from '@/src/features/auth/services/authService';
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
import { useUserStore } from '@/src/store/userStore';
import { ekipService } from '@/src/features/ekip/services/ekipService';
import {
  FriendRequestDirection,
  profileService,
  ViewerRelationStatusGrpc,
  type UserBadgeItem,
  type UserFriendItem,
  type UserMissionItem,
} from '../services/profileService';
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
  const remoteProfile = useUserStore((s) => (userId ? s.profilesById[userId] : undefined));
  const remoteRelationStatus = useUserStore((s) =>
    userId ? s.relationStatusById[userId] : undefined
  );
  const fetchRemoteProfile = useUserStore((s) => s.fetchProfile);
  const setRelationStatus = useUserStore((s) => s.setRelationStatus);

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
  const [isReviewEkipsLoading, setIsReviewEkipsLoading] = useState(false);
  const [isRelationBusy, setIsRelationBusy] = useState(false);
  const [claimingMissionId, setClaimingMissionId] = useState<string | null>(null);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);

  const [userEkips, setUserEkips] = useState<Group[]>([]);
  const [isEkipsLoading, setIsEkipsLoading] = useState(false);
  const [userBadges, setUserBadges] = useState<UserBadgeItem[]>([]);
  const [isBadgesLoading, setIsBadgesLoading] = useState(false);
  const [userMissions, setUserMissions] = useState<UserMissionItem[]>([]);
  const [isMissionsLoading, setIsMissionsLoading] = useState(false);
  const [userFriends, setUserFriends] = useState<UserFriendItem[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<UserFriendItem[]>([]);
  const [isFriendsLoading, setIsFriendsLoading] = useState(false);

  const [internalScrollY] = useState(() => new Animated.Value(0));
  const scrollY = externalScrollY ?? internalScrollY;

  const isMe = isOwnProfile || (Boolean(me.id) && userId === me.id) || userId === 'me';
  const targetUserId = isMe ? me.id : (userId ?? '');
  const relationStatus = isMe
    ? ViewerRelationStatusGrpc.SELF
    : (remoteRelationStatus ?? ViewerRelationStatusGrpc.NONE);

  useEffect(() => {
    if (!isMe || !me.id) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const self = await authService.fetchProfile(me.id);
        if (!cancelled) {
          updateMe(self);
        }
      } catch {
        // Keep hydrated cached profile when offline.
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isMe, me.id, updateMe]);

  useEffect(() => {
    if (isMe || !userId || remoteProfile) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        await fetchRemoteProfile(userId);
        if (!cancelled) setProfileLoadError(null);
      } catch (err) {
        if (!cancelled) {
          setProfileLoadError(parseGrpcError(err, language).message);
        }
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isMe, userId, remoteProfile, fetchRemoteProfile, language]);

  const loadAllProfileTabs = useCallback(async () => {
    if (!targetUserId) return;

    setIsEkipsLoading(true);
    setIsBadgesLoading(true);
    setIsFriendsLoading(true);
    if (isMe) setIsMissionsLoading(true);

    const ekipsTask = ekipService
      .getUserEkips({ targetUserId, pageSize: 30 })
      .then((res) => setUserEkips(res.items.map((entry) => entry.group)))
      .catch(() => {})
      .finally(() => setIsEkipsLoading(false));

    const badgesTask = profileService
      .getUserBadges(targetUserId)
      .then((items) => setUserBadges(items))
      .catch(() => {})
      .finally(() => setIsBadgesLoading(false));

    const friendsTask = Promise.all([
      profileService.getUserFriends({ targetUserId, pageSize: 30 }),
      isMe
        ? profileService.getPendingFriendRequests({
            direction: FriendRequestDirection.INCOMING,
            pageSize: 20,
          })
        : Promise.resolve({ items: [] as UserFriendItem[], nextCursor: undefined }),
    ])
      .then(([friendsRes, pendingRes]) => {
        setUserFriends(friendsRes.items);
        setIncomingRequests(pendingRes.items);
      })
      .catch(() => {})
      .finally(() => setIsFriendsLoading(false));

    const missionsTask = isMe
      ? profileService
          .getUserMissions()
          .then((items) => setUserMissions(items))
          .catch(() => {})
          .finally(() => setIsMissionsLoading(false))
      : Promise.resolve();

    await Promise.allSettled([ekipsTask, badgesTask, friendsTask, missionsTask]);
  }, [targetUserId, isMe]);

  useEffect(() => {
    if (!targetUserId) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) {
        void loadAllProfileTabs();
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [targetUserId, loadAllProfileTabs]);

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
        const res = await profileService.claimMissionReward(mission.id, mission.periodKey);
        setUserMissions((prev) =>
          prev.map((m) => (m.id === mission.id ? { ...m, isClaimed: true } : m))
        );
        updateMe({
          xp: res.totalXp,
          level: res.currentLevel,
          honor_score: res.totalHonor,
          reputation_level: `Level ${res.currentLevel}`,
        });
        if (res.unlockedBadgeId) {
          void profileService.getUserBadges(targetUserId).then(setUserBadges).catch(() => {});
        }
        showToast(
          isRTL
            ? `پاداش چالش (+${res.rewardXp} XP) دریافت شد!`
            : `Mission reward (+${res.rewardXp} XP) claimed!`,
          'success'
        );
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      } finally {
        setClaimingMissionId(null);
      }
    },
    [claimingMissionId, updateMe, targetUserId, showToast, isRTL, language]
  );

  const handleRespondIncomingRequest = useCallback(
    async (requesterId: string, accept: boolean) => {
      if (isRelationBusy) return;
      setIsRelationBusy(true);
      try {
        await profileService.respondFriendRequest(requesterId, accept);
        setIncomingRequests((prev) => prev.filter((r) => r.userId !== requesterId));
        if (accept && targetUserId) {
          const friendsRes = await profileService.getUserFriends({ targetUserId, pageSize: 30 });
          setUserFriends(friendsRes.items);
          if (!isMe && requesterId === targetUserId) {
            setRelationStatus(targetUserId, ViewerRelationStatusGrpc.FRIENDS);
          }
        } else if (!isMe && requesterId === targetUserId) {
          setRelationStatus(targetUserId, ViewerRelationStatusGrpc.NONE);
        }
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
    [isRelationBusy, targetUserId, isMe, setRelationStatus, showToast, isRTL, language]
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

  const handleOpenReviewSheet = useCallback(async () => {
    setShowActions(false);
    setIsReviewEkipsLoading(true);
    try {
      const [ownEkips, targetEkips] = await Promise.all([
        ekipService.getUserEkips({ targetUserId: me.id, pageSize: 50 }),
        ekipService.getUserEkips({ targetUserId, pageSize: 50 }),
      ]);
      const ownEkipIds = new Set(ownEkips.items.map((entry) => entry.group.id));
      setSharedReviewEkips(targetEkips.items.map((entry) => entry.group).filter((ekip) => ownEkipIds.has(ekip.id)));
      setShowReviewSheet(true);
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsReviewEkipsLoading(false);
    }
  }, [language, me.id, showToast, targetUserId]);

  const handlePrimaryRelationAction = useCallback(async () => {
    if (!profile.id || isRelationBusy) return;
    setIsRelationBusy(true);
    try {
      if (relationStatus === ViewerRelationStatusGrpc.PENDING_INCOMING) {
        await profileService.respondFriendRequest(profile.id, true);
        setRelationStatus(profile.id, ViewerRelationStatusGrpc.FRIENDS);
        showToast(isRTL ? 'درخواست دوستی تایید شد' : 'Friend request accepted');
      } else if (relationStatus === ViewerRelationStatusGrpc.FRIENDS) {
        await profileService.unfollowUser(profile.id);
        setRelationStatus(profile.id, ViewerRelationStatusGrpc.NONE);
        showToast(isRTL ? 'دوستی / ارتباط لغو شد' : 'Removed friend');
      } else if (relationStatus === ViewerRelationStatusGrpc.BLOCKED_BY_ME) {
        await profileService.unblockUser(profile.id);
        setRelationStatus(profile.id, ViewerRelationStatusGrpc.NONE);
        showToast(isRTL ? 'رفع مسدودی انجام شد' : 'User unblocked');
      } else if (relationStatus === ViewerRelationStatusGrpc.NONE) {
        await profileService.sendFriendRequest(profile.id);
        setRelationStatus(profile.id, ViewerRelationStatusGrpc.PENDING_OUTGOING);
        showToast(isRTL ? 'درخواست دوستی ارسال شد' : 'Friend request sent');
      }
      setShowActions(false);
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsRelationBusy(false);
    }
  }, [profile.id, isRelationBusy, relationStatus, setRelationStatus, isRTL, showToast, language]);

  const handleRejectIncoming = useCallback(async () => {
    if (!profile.id || isRelationBusy) return;
    setIsRelationBusy(true);
    try {
      await profileService.respondFriendRequest(profile.id, false);
      setRelationStatus(profile.id, ViewerRelationStatusGrpc.NONE);
      showToast(isRTL ? 'درخواست دوستی رد شد' : 'Friend request declined');
      setShowActions(false);
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsRelationBusy(false);
    }
  }, [profile.id, isRelationBusy, setRelationStatus, isRTL, showToast, language]);

  const handleToggleBlock = useCallback(async () => {
    if (!profile.id || isRelationBusy) return;
    setIsRelationBusy(true);
    try {
      if (relationStatus === ViewerRelationStatusGrpc.BLOCKED_BY_ME) {
        await profileService.unblockUser(profile.id);
        setRelationStatus(profile.id, ViewerRelationStatusGrpc.NONE);
        showToast(isRTL ? 'رفع مسدودی انجام شد' : 'User unblocked');
      } else {
        await profileService.blockUser(profile.id);
        setRelationStatus(profile.id, ViewerRelationStatusGrpc.BLOCKED_BY_ME);
        showToast(isRTL ? 'کاربر مسدود شد' : 'User blocked');
      }
      setShowActions(false);
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsRelationBusy(false);
    }
  }, [profile.id, isRelationBusy, relationStatus, setRelationStatus, isRTL, showToast, language]);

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

  if (isLoading) {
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
              setProfileLoadError(null);
              void fetchRemoteProfile(userId, true).catch((err) => {
                setProfileLoadError(parseGrpcError(err, language).message);
              });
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
