// --- START OF FILE ActivityScreen.tsx ---

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  Platform,
  ActivityIndicator,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassCard, GlassEmpty, GlassBadgeIcon, GlassButton } from '@/src/components/glass';
import { StatBox } from '@/src/components/common/StatBox';
import { RequestsModal } from '../components/RequestsModal';
import { MembersSheet } from '../components/MembersSheet';
import { Icons, type IconName } from '@/src/lib/icons';
import { useTheme, colors as themeColors, spacing, radii, sharedStyles } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { getMultiRowContentPaddingTop } from '@/src/lib/headerLayout';
import { usePullToRefresh } from '@/src/lib/usePullToRefresh';
import { useAnimatedRef } from 'react-native-reanimated';
import { PullRefreshFrame } from '@/src/components/common/PullRefreshIndicator';
import { parseGrpcError } from '@/src/services/grpc';
import { useAuthStore } from '@/src/store/authStore';
import { queryClient } from '@/src/services/queryClient';
import {
  EkipApplicationStatus,
  EkipLifecycleStatusCode,
  EkipMemberRole,
  type HostEkipApplication,
  type MyEkipApplication,
} from '@/src/features/ekip/services/ekipService';
import { useEkipMutations } from '@/src/features/ekip/services/ekipMutations';
import {
  ekipApplicationsOptions,
  ekipQueryKeys,
  ekipMembersOptions,
  myEkipApplicationsOptions,
  userEkipsOptions,
} from '@/src/features/ekip/services/ekipQueries';
import type { Group, GroupMember, GroupRequest, Profile } from '@/src/types/database';

const categoryIcons: Record<string, IconName> = {
  entertainment: 'PartyPopper',
  work: 'Briefcase',
};

const EMPTY_GROUP_REQUESTS: GroupRequest[] = [];
const EMPTY_GROUP_MEMBERS: GroupMember[] = [];
const keyExtractor = (item: Group | MyEkipApplication) => item.id;

function ActivityItemSeparator() {
  return <View style={styles.itemSeparator} />;
}

export function ActivityScreenComponent({
  tab = 'created',
  onChangeTab,
  onOpenGroup,
  onOpenProfile,
  onOpenNotifications,
  initialScrollOffset = 0,
  onScrollOffsetChange,
}: {
  tab?: string;
  onChangeTab?: (tab: string) => void;
  onOpenGroup: (group: Group) => void;
  onOpenProfile: (userId: string) => void;
  onOpenNotifications: () => void;
  initialScrollOffset?: number;
  onScrollOffsetChange?: (offset: number) => void;
}) {
  const meId = useAuthStore((s) => s.me.id);
  const {
    approveApplication: approveApplicationMutation,
    rejectApplication: rejectApplicationMutation,
    cancelApplication: cancelApplicationMutation,
  } = useEkipMutations(meId);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { t, isRTL, language } = useI18n();
  const { showToast } = useToast();

  const [pageCursors, setPageCursors] = useState<Record<string, (string | undefined)[]>>({});
  const cursorPages = (key: string) => pageCursors[key] ?? [undefined];

  const [internalTab] = useState('created');
  const activeTab = onChangeTab ? tab : internalTab;

  const myApplicationCursors = cursorPages('applications');
  const createdCursors = cursorPages('created');
  const joinedCursors = cursorPages('joined');
  const myApplicationQueries = useQueries({ queries: myApplicationCursors.map((cursor) => ({
    ...myEkipApplicationsOptions(meId, { cursor, pageSize: 20 }), enabled: Boolean(meId && activeTab === 'requested'),
  })) });
  const createdQueries = useQueries({ queries: createdCursors.map((cursor) => ({
    ...userEkipsOptions(meId, { targetUserId: meId, roleFilter: EkipMemberRole.HOST, cursor, pageSize: 20 }),
    enabled: Boolean(meId && activeTab === 'created'),
  })) });
  const joinedParticipantQueries = useQueries({ queries: joinedCursors.map((cursor) => ({
    ...userEkipsOptions(meId, { targetUserId: meId, roleFilter: EkipMemberRole.PARTICIPANT, cursor, pageSize: 20 }),
    enabled: Boolean(meId && activeTab === 'joined'),
  })) });
  const joinedCompanionQuery = useQuery({
    ...userEkipsOptions(meId, { targetUserId: meId, roleFilter: EkipMemberRole.HOST_COMPANION, pageSize: 20 }),
    enabled: Boolean(meId && activeTab === 'joined'),
  });
  const myApplications = myApplicationQueries.flatMap((query) => query.data?.items ?? []);
  const createdGroups = createdQueries.flatMap((query) => query.data?.items.map((entry) => entry.group) ?? []);
  const joinedGroups = useMemo(() => [...new Map([
    ...joinedParticipantQueries.flatMap((query) => query.data?.items.map((entry) => entry.group) ?? []),
    ...(joinedCompanionQuery.data?.items.map((entry) => entry.group) ?? []),
  ].map((group) => [group.id, group])).values()], [joinedParticipantQueries, joinedCompanionQuery.data?.items]);
  const myApplicationsLastPage = myApplicationQueries.at(-1)?.data;
  const createdLastPage = createdQueries.at(-1)?.data;
  const joinedLastPage = joinedParticipantQueries.at(-1)?.data;
  const myApplicationsCursor = myApplicationsLastPage?.nextCursor;
  const createdCursor = createdLastPage?.nextCursor;
  const joinedCursor = joinedLastPage?.nextCursor;
  const myApplicationsHasMore = Boolean(myApplicationsLastPage?.hasMore && myApplicationsCursor);
  const createdHasMore = Boolean(createdLastPage?.hasMore && createdCursor);
  const joinedHasMore = Boolean(joinedLastPage?.hasMore && joinedCursor);
  const isLoadingMyApplications = Boolean(myApplicationQueries[0]?.isPending);
  const isLoadingCreated = Boolean(createdQueries[0]?.isPending);
  const isLoadingJoined = Boolean(joinedParticipantQueries[0]?.isPending);
  const isLoadingMoreMyApplications = Boolean(myApplicationQueries.at(-1)?.isFetching && myApplicationCursors.length > 1);
  const isLoadingMoreCreated = Boolean(createdQueries.at(-1)?.isFetching && createdCursors.length > 1);
  const isLoadingMoreJoined = Boolean(joinedParticipantQueries.at(-1)?.isFetching && joinedCursors.length > 1);

  const loadCreatedEkips = useCallback((cursor?: string) => {
    setPageCursors((state) => ({
      ...state,
      created: cursor && !createdCursors.includes(cursor) ? [...createdCursors, cursor] : [undefined],
    }));
  }, [createdCursors]);
  const loadJoinedEkips = useCallback((cursor?: string) => {
    setPageCursors((state) => ({
      ...state,
      joined: cursor && !joinedCursors.includes(cursor) ? [...joinedCursors, cursor] : [undefined],
    }));
  }, [joinedCursors]);
  const loadMyApplications = useCallback((cursor?: string) => {
    setPageCursors((state) => ({
      ...state,
      applications: cursor && !myApplicationCursors.includes(cursor) ? [...myApplicationCursors, cursor] : [undefined],
    }));
  }, [myApplicationCursors]);

  const flatListRef = useAnimatedRef<FlatList<Group | MyEkipApplication>>();
  const initialOffset = useMemo(
    () => (initialScrollOffset > 0 ? { x: 0, y: initialScrollOffset } : undefined),
    [initialScrollOffset]
  );

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      onScrollOffsetChange?.(Math.max(0, e.nativeEvent.contentOffset.y));
    },
    [onScrollOffsetChange]
  );

  useEffect(() => {
    if (initialScrollOffset > 0) {
      const timer = setTimeout(() => {
        flatListRef.current?.scrollToOffset({ offset: initialScrollOffset, animated: false });
      }, 20);
      return () => clearTimeout(timer);
    }
  }, [flatListRef, initialScrollOffset]);

  const [showRequests, setShowRequests] = useState(false);
  const [requestsGroupId, setRequestsGroupId] = useState<string | null>(null);
  const [showMembers, setShowMembers] = useState(false);
  const [membersGroupId, setMembersGroupId] = useState<string | null>(null);
  const requestsQuery = useQuery({
    ...ekipApplicationsOptions(meId, {
      ekipId: requestsGroupId ?? '',
      statusFilter: EkipApplicationStatus.PENDING_HOST_APPROVAL,
      pageSize: 50,
    }),
    enabled: Boolean(meId && showRequests && requestsGroupId),
    staleTime: 0,
  });
  const membersQuery = useQuery({
    ...ekipMembersOptions(meId, { ekipId: membersGroupId ?? '', pageSize: 50 }),
    enabled: Boolean(meId && showMembers && membersGroupId),
  });
  const reloadTab = useCallback(async () => {
    if (!meId) return;
    if (activeTab === 'requested') {
      setPageCursors(state => ({ ...state, applications: [undefined] }));
      await queryClient.invalidateQueries({ queryKey: ekipQueryKeys.myApplicationsPrefix(meId), refetchType: 'none' });
      await queryClient.refetchQueries({ queryKey: ekipQueryKeys.myApplications(meId, { pageSize: 20 }), exact: true });
      return;
    }

    const roles = activeTab === 'joined'
      ? [EkipMemberRole.PARTICIPANT, EkipMemberRole.HOST_COMPANION]
      : [EkipMemberRole.HOST];
    setPageCursors(state => ({ ...state, [activeTab]: [undefined] }));
    await Promise.all(roles.map(async roleFilter => {
      const params = { targetUserId: meId, roleFilter, pageSize: 20 };
      await queryClient.invalidateQueries({
        queryKey: [...ekipQueryKeys.userEkipsPrefix(meId), params],
        refetchType: 'none',
      });
      await queryClient.refetchQueries({ queryKey: ekipQueryKeys.userEkips(meId, params), exact: true });
    }));
  }, [activeTab, meId]);
  const refresh = usePullToRefresh(`${meId}:${activeTab}`, reloadTab);

  useFocusEffect(useCallback(() => {
    if (!meId) return;
    void reloadTab();
    if (showRequests && requestsGroupId) {
      void queryClient.invalidateQueries({
        queryKey: ekipQueryKeys.applications(meId, { ekipId: requestsGroupId, statusFilter: EkipApplicationStatus.PENDING_HOST_APPROVAL, pageSize: 50 }),
        exact: true, refetchType: 'active',
      });
    }
    if (showMembers && membersGroupId) {
      void queryClient.invalidateQueries({ queryKey: ekipQueryKeys.members(meId, { ekipId: membersGroupId, pageSize: 50 }), exact: true, refetchType: 'active' });
    }
  }, [reloadTab, meId, membersGroupId, requestsGroupId, showMembers, showRequests]));

  const toHostRequest = useCallback(
    (application: HostEkipApplication, group: Group): GroupRequest => {
      const profile: Profile = {
        id: application.applicant_id,
        username: application.applicant_username,
        first_name: application.applicant_first_name,
        last_name: application.applicant_last_name,
        email: null,
        phone: null,
        gender: null,
        age: null,
        city: null,
        job: null,
        bio: null,
        avatar_url: application.applicant_avatar_url,
        banner_url: null,
        interests: null,
        personality_type: null,
        social_links: null,
        is_premium: false,
        is_verified: application.applicant_is_face_verified,
        is_identity_verified: false,
        level: application.applicant_level,
        xp: 0,
        xp_to_next: 100,
        honor_score: Math.round(application.applicant_public_score * 20),
        reputation_level: `Level ${application.applicant_level}`,
        mood: null,
        created_at: application.created_at,
      };
      return {
        id: application.id,
        group_id: application.ekip_id,
        user_id: application.applicant_id,
        status: 'pending',
        message: application.intro_note || null,
        created_at: application.created_at,
        group,
        profile,
      };
    },
    []
  );

  const activeRequestsGroup = createdGroups.find((group) => group.id === requestsGroupId);
  const pendingRequests = useMemo(
    () => activeRequestsGroup ? (requestsQuery.data?.items ?? []).map((item) => toHostRequest(item, activeRequestsGroup)) : EMPTY_GROUP_REQUESTS,
    [activeRequestsGroup, requestsQuery.data?.items, toHostRequest]
  );
  const activeGroupMembers = useMemo<GroupMember[]>(() => {
    if (!membersGroupId) return EMPTY_GROUP_MEMBERS;
    return (membersQuery.data?.items ?? []).map((item) => ({
      id: item.id,
      group_id: membersGroupId,
      user_id: item.user_id,
      role: item.role === EkipMemberRole.HOST ? 'owner' : 'member',
      status: 'active',
      joined_at: item.joined_at,
      profile: {
        id: item.user_id,
        username: item.username,
        first_name: item.first_name,
        last_name: item.last_name,
        email: null,
        phone: null,
        gender: null,
        age: null,
        city: null,
        job: null,
        bio: null,
        avatar_url: item.avatar_url,
        banner_url: null,
        interests: null,
        personality_type: null,
        social_links: null,
        is_premium: false,
        is_verified: item.is_verified,
        is_identity_verified: item.is_identity_verified,
        level: 1,
        xp: 0,
        xp_to_next: 100,
        honor_score: 0,
        reputation_level: 'Level 1',
        mood: null,
        created_at: item.joined_at,
      },
    }));
  }, [membersGroupId, membersQuery.data?.items]);
  const isLoadingRequests = requestsQuery.isLoading;
  const isLoadingMembers = membersQuery.isLoading;

  const pendingRequestsByGroup = useMemo(() => {
    const pendingMap = new Map<string, GroupRequest[]>();
    if (requestsGroupId) pendingMap.set(requestsGroupId, pendingRequests);
    return pendingMap;
  }, [requestsGroupId, pendingRequests]);

  const ChevronRight = isRTL ? Icons.ChevronLeft : Icons.ChevronRight;

  const handleAccept = useCallback(
    async (reqId: string, profileName: string, groupTitle: string) => {
      const target = pendingRequests.find((r) => r.id === reqId);
      const ekipId = target?.group_id ?? requestsGroupId;
      if (!ekipId) return;
      try {
        await approveApplicationMutation({ applicationId: reqId, ekipId });
        setPageCursors((state) => ({ ...state, created: [undefined] }));
        showToast(isRTL ? 'درخواست پذیرفته شد' : 'Request accepted');
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      }
    },
    [pendingRequests, requestsGroupId, approveApplicationMutation, isRTL, language, showToast]
  );

  const handleReject = useCallback(
    async (reqId: string) => {
      const target = pendingRequests.find((r) => r.id === reqId);
      const ekipId = target?.group_id ?? requestsGroupId;
      if (!ekipId) return;
      try {
        await rejectApplicationMutation({ applicationId: reqId, ekipId });
        showToast(isRTL ? 'درخواست رد شد' : 'Request rejected');
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      }
    },
    [pendingRequests, requestsGroupId, rejectApplicationMutation, isRTL, language, showToast]
  );

  const openRequests = useCallback((groupId: string) => {
    setRequestsGroupId(groupId);
    setShowRequests(true);
  }, [setRequestsGroupId, setShowRequests]);

  const closeRequests = useCallback(() => {
    setShowRequests(false);
  }, [setShowRequests]);

  const openMembers = useCallback((groupId: string) => {
    setMembersGroupId(groupId);
    setShowMembers(true);
  }, [setMembersGroupId, setShowMembers]);

  const closeMembers = useCallback(() => {
    setShowMembers(false);
  }, [setShowMembers]);

  const activeGroupRequests = requestsGroupId
    ? pendingRequestsByGroup.get(requestsGroupId) ?? EMPTY_GROUP_REQUESTS
    : EMPTY_GROUP_REQUESTS;
  const activeMembers = membersGroupId
    ? activeGroupMembers.length > 0 ? activeGroupMembers : EMPTY_GROUP_MEMBERS
    : EMPTY_GROUP_MEMBERS;

  // Member counts for the "created" cards come from the backend Ekip details
  // (approvedMembersCount) and the locally loaded member sheet.
  const activeMembersByGroup = useMemo(() => {
    const map = new Map<string, GroupMember[]>();
    if (membersGroupId) map.set(membersGroupId, activeGroupMembers);
    return map;
  }, [membersGroupId, activeGroupMembers]);

  const groupsById = useMemo(() => {
    const map = new Map<string, Group>();
    for (const g of [...createdGroups, ...joinedGroups]) map.set(g.id, g);
    return map;
  }, [createdGroups, joinedGroups]);

  const handleCancelApplication = useCallback(
    async (applicationId: string) => {
      const target = myApplications.find((application) => application.id === applicationId);
      if (!target) return;
      try {
        await cancelApplicationMutation({ applicationId, ekipId: target.ekip_id });
        setPageCursors((state) => ({ ...state, applications: [undefined] }));
        showToast(isRTL ? 'درخواست عضویت لغو شد' : 'Join request cancelled');
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      }
    },
    [myApplications, cancelApplicationMutation, isRTL, language, showToast]
  );

  const listData = useMemo<(Group | MyEkipApplication)[]>(
    () =>
      activeTab === 'created'
        ? createdGroups
        : activeTab === 'joined'
        ? joinedGroups
        : myApplications,
    [activeTab, createdGroups, joinedGroups, myApplications]
  );

  const typeLabels = useMemo<Record<string, string>>(
    () => ({
      solo: t('ekip.typeSolo'),
      couple: t('ekip.typeCouple'),
      group: t('ekip.typeGroup'),
    }),
    [t]
  );

  const categoryLabels = useMemo<Record<string, string>>(
    () => ({
      work: t('discover.cat.work'),
      entertainment: t('discover.cat.entertainment'),
    }),
    [t]
  );

  const renderItem = useCallback(
    ({ item }: { item: Group | GroupRequest | MyEkipApplication }) => {
      if (activeTab === 'created' && !('group_id' in item)) {
        const group = item as Group;
        const pendingReqs = pendingRequestsByGroup.get(group.id) ?? EMPTY_GROUP_REQUESTS;
        const groupMembers = activeMembersByGroup.get(group.id) ?? EMPTY_GROUP_MEMBERS;

        const eventDate = new Date(group.event_date);
        const dateStr = eventDate.toLocaleDateString(isRTL ? 'fa-IR' : 'en-US', {
          month: 'short',
          day: 'numeric',
        });
        const timeStr = eventDate.toLocaleTimeString(isRTL ? 'fa-IR' : 'en-US', {
          hour: 'numeric',
          minute: '2-digit',
        });

        const CatIcon = Icons[categoryIcons[group.category] ?? 'PartyPopper'];
        const CalendarIcon = Icons.Calendar;
        const CrownIcon = Icons.Crown;

        return (
          <GlassCard style={styles.cardContainer}>
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => onOpenGroup(group)}
              style={styles.bannerWrapper}
            >
              {group.cover_url ? (
                <Image
                  source={{ uri: group.cover_url }}
                  style={styles.bannerImage}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={200}
                />
              ) : (
                <View style={[styles.bannerImage, { backgroundColor: colors.glassThinBg }]} />
              )}
              <LinearGradient
                colors={[colors.transparent, colors.overlay]}
                style={styles.bannerGradient}
              />

              {/* Top badges */}
              <View style={[styles.topBadgesRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                <View style={[styles.chipsGroup, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                  <View style={[styles.tagChip, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                    <CatIcon
                      size={11}
                      color={colors.white}
                      strokeWidth={2.4}
                      style={{ marginRight: isRTL ? 0 : 3, marginLeft: isRTL ? 3 : 0 }}
                    />
                    <Text style={styles.tagChipText}>
                      {categoryLabels[group.category] ?? group.category}
                    </Text>
                  </View>
                  <View style={styles.tagChip}>
                    <Text style={styles.tagChipText}>
                      {typeLabels[group.group_type] ?? group.group_type}
                    </Text>
                  </View>
                  {group.lifecycle_status === EkipLifecycleStatusCode.CANCELED ? (
                    <View style={[styles.tagChip, styles.canceledTagChip]}>
                      <Text style={styles.tagChipText}>{t('ekip.statusCanceled')}</Text>
                    </View>
                  ) : null}
                  {group.premium_only && (
                    <LinearGradient
                      colors={[colors.warning, colors.brandAmber]}
                      style={[
                        styles.tagChip,
                        { borderColor: colors.transparent, flexDirection: isRTL ? 'row-reverse' : 'row' },
                      ]}
                    >
                      <CrownIcon
                        size={11}
                        color={colors.white}
                        strokeWidth={2.4}
                        style={{ marginRight: isRTL ? 0 : 3, marginLeft: isRTL ? 3 : 0 }}
                      />
                      <Text style={styles.tagChipText}>{t('ekip.premium')}</Text>
                    </LinearGradient>
                  )}
                </View>
              </View>

              {/* Date pill at bottom */}
              <View style={[styles.datePill, isRTL ? styles.datePillRTL : styles.datePillLTR]}>
                <CalendarIcon
                  size={11}
                  color={colors.white}
                  strokeWidth={2.2}
                  style={{ marginRight: isRTL ? 0 : 4, marginLeft: isRTL ? 4 : 0 }}
                />
                <Text style={styles.datePillText}>
                  {dateStr} · {timeStr}
                </Text>
              </View>
            </TouchableOpacity>
            <View style={styles.cardBody}>
              <Text
                style={[
                  styles.groupCardTitle,
                  { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' },
                ]}
                numberOfLines={1}
              >
                {group.title}
              </Text>
              <View style={[styles.statsGrid, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                <StatBox
                  icon="Users"
                  value={groupMembers.length || group.member_count}
                  label={t('common.members')}
                  onPress={() => openMembers(group.id)}
                />
                <StatBox
                  icon="TrendingUp"
                  value={`${group.member_count}/${group.max_members ?? '∞'}`}
                  label={t('activity.capacity')}
                />
                <StatBox icon="Eye" value={group.views} label={t('activity.views')} />
              </View>
              <View style={[styles.actionsRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                <View style={{ flex: 1 }}>
                  <GlassButton
                    size="sm"
                    variant="secondary"
                    icon="Edit"
                    onPress={() => onOpenGroup(group)}
                    fullWidth
                  >
                    {t('common.edit')}
                  </GlassButton>
                </View>
                <View style={{ flex: 1 }}>
                  <GlassButton
                    size="sm"
                    icon="UserPlus"
                    onPress={() => openRequests(group.id)}
                    fullWidth
                  >
                    {pendingReqs.length > 0
                      ? t('activity.requestsPending', { count: pendingReqs.length })
                      : isRTL
                      ? 'درخواست‌های عضویت'
                      : 'Join requests'}
                  </GlassButton>
                </View>
              </View>
            </View>
          </GlassCard>
        );
      }

      if (activeTab === 'joined' && !('ekip_id' in item)) {
        const group = item as Group;
        return (
          <TouchableOpacity activeOpacity={0.82} onPress={() => onOpenGroup(group)}>
            <GlassCard
              variant="thin"
              style={[styles.joinedCard, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}
            >
              {group.cover_url ? (
                <Image
                  source={{ uri: group.cover_url }}
                  style={styles.thumbImage}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={200}
                />
              ) : (
                <View style={[styles.thumbImage, { backgroundColor: colors.glassThinBg }]} />
              )}
              <View style={[styles.joinedInfo, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}>
                <Text
                  style={[
                    styles.groupTitle,
                    { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' },
                  ]}
                  numberOfLines={1}
                >
                  {group.title}
                </Text>
                <Text
                  style={[
                    styles.groupMeta,
                    { color: colors.textTertiary, textAlign: isRTL ? 'right' : 'left' },
                  ]}
                >
                  {group.city} ·{' '}
                  {new Date(group.event_date).toLocaleDateString(isRTL ? 'fa-IR' : 'en-US', {
                    month: 'short',
                    day: 'numeric',
                  })}
                </Text>
                <GlassBadgeIcon
                  icon="CheckCircle2"
                  label={t('activity.joinedBadge')}
                  color="green"
                  solid
                />
              </View>
              <ChevronRight size={18} color={colors.textTertiary} />
            </GlassCard>
          </TouchableOpacity>
        );
      }

      if (activeTab === 'requested') {
        const application = item as MyEkipApplication;
        const statusConfig: Record<
          number,
          { icon: IconName; color: 'blue' | 'green' | 'pink'; label: string }
        > = {
          [EkipApplicationStatus.PENDING_HOST_APPROVAL]: {
            icon: 'Clock',
            color: 'blue',
            label: t('activity.pendingBadge'),
          },
          [EkipApplicationStatus.WAITLISTED]: {
            icon: 'Clock',
            color: 'blue',
            label: t('activity.pendingBadge'),
          },
          [EkipApplicationStatus.APPROVED]: {
            icon: 'CheckCircle2',
            color: 'green',
            label: t('activity.acceptedBadge'),
          },
          [EkipApplicationStatus.REJECTED]: {
            icon: 'XCircle',
            color: 'pink',
            label: t('activity.rejectedBadge'),
          },
          [EkipApplicationStatus.CANCELED]: {
            icon: 'XCircle',
            color: 'pink',
            label: isRTL ? 'لغو شده' : 'Canceled',
          },
        };
        const status = statusConfig[application.status] ?? statusConfig[EkipApplicationStatus.PENDING_HOST_APPROVAL];
        const canCancel =
          application.status === EkipApplicationStatus.PENDING_HOST_APPROVAL ||
          application.status === EkipApplicationStatus.WAITLISTED;
        const eventDate = application.ekip_event_date ? new Date(application.ekip_event_date) : null;
        return (
          <TouchableOpacity
            activeOpacity={0.82}
            onPress={() => {
              const group = groupsById.get(application.ekip_id);
              if (group) {
                onOpenGroup(group);
              } else {
                onOpenGroup({
                  id: application.ekip_id,
                  owner_id: '',
                  title: application.ekip_title,
                  description: '',
                  category: 'entertainment',
                  group_type: 'group',
                  min_members: 2,
                  max_members: null,
                  city: application.ekip_location_name,
                  location_name: application.ekip_location_name || null,
                  latitude: null,
                  longitude: null,
                  tags: null,
                  age_min: null,
                  age_max: null,
                  required_level: null,
                  required_honor: null,
                  gender_preference: null,
                  avg_cost: null,
                  cover_url: application.ekip_cover_url,
                  premium_only: false,
                  visibility: 'public',
                  auto_accept: false,
                  is_repeating: false,
                  event_date: application.ekip_event_date,
                  views: 0,
                  member_count: 0,
                  created_at: application.created_at,
                });
              }
            }}
          >
            <GlassCard
              variant="thin"
              style={[styles.joinedCard, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}
            >
              {application.ekip_cover_url ? (
                <Image
                  source={{ uri: application.ekip_cover_url }}
                  style={styles.thumbImage}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={200}
                />
              ) : (
                <View style={[styles.thumbImage, { backgroundColor: colors.glassThinBg }]} />
              )}
              <View style={[styles.joinedInfo, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}>
                <Text
                  style={[
                    styles.groupTitle,
                    { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' },
                  ]}
                  numberOfLines={1}
                >
                  {application.ekip_title}
                </Text>
                <Text
                  style={[
                    styles.groupMeta,
                    { color: colors.textTertiary, textAlign: isRTL ? 'right' : 'left' },
                  ]}
                >
                  {eventDate
                    ? eventDate.toLocaleDateString(isRTL ? 'fa-IR' : 'en-US', {
                        month: 'short',
                        day: 'numeric',
                      })
                    : application.ekip_location_name}
                </Text>
                <GlassBadgeIcon icon={status.icon} label={status.label} color={status.color} solid />
              </View>
              {canCancel && (
                <GlassButton
                  size="sm"
                  variant="danger"
                  onPress={() => void handleCancelApplication(application.id)}
                >
                  {isRTL ? 'لغو' : 'Cancel'}
                </GlassButton>
              )}
              {!canCancel && <ChevronRight size={18} color={colors.textTertiary} />}
            </GlassCard>
          </TouchableOpacity>
        );
      }
      return null;
    },
    [
      activeMembersByGroup,
      activeTab,
      categoryLabels,
      colors,
      ChevronRight,
      groupsById,
      isRTL,
      onOpenGroup,
      openMembers,
      openRequests,
      pendingRequestsByGroup,
      handleCancelApplication,
      t,
      typeLabels,
    ]
  );

  const isLoadingActiveTab =
    activeTab === 'created'
      ? isLoadingCreated
      : activeTab === 'joined'
      ? isLoadingJoined
      : isLoadingMyApplications;

  const isLoadingMoreActiveTab =
    activeTab === 'created'
      ? isLoadingMoreCreated
      : activeTab === 'joined'
      ? isLoadingMoreJoined
      : isLoadingMoreMyApplications;

  const handleLoadMoreActiveTab = useCallback(() => {
    if (refresh.refreshing) return;
    if (activeTab === 'created' && createdHasMore && !isLoadingCreated && !isLoadingMoreCreated) {
      void loadCreatedEkips(createdCursor);
    } else if (activeTab === 'joined' && joinedHasMore && !isLoadingJoined && !isLoadingMoreJoined) {
      void loadJoinedEkips(joinedCursor);
    } else if (
      activeTab === 'requested' &&
      myApplicationsHasMore &&
      !isLoadingMyApplications &&
      !isLoadingMoreMyApplications
    ) {
      void loadMyApplications(myApplicationsCursor);
    }
  }, [
    activeTab,
    refresh.refreshing,
    createdHasMore,
    isLoadingCreated,
    isLoadingMoreCreated,
    loadCreatedEkips,
    createdCursor,
    joinedHasMore,
    isLoadingJoined,
    isLoadingMoreJoined,
    loadJoinedEkips,
    joinedCursor,
    myApplicationsHasMore,
    isLoadingMyApplications,
    isLoadingMoreMyApplications,
    loadMyApplications,
    myApplicationsCursor,
  ]);

  const emptyList = useMemo(
    () =>
      isLoadingActiveTab ? (
        <View style={{ paddingVertical: spacing.xxxl, alignItems: 'center' }}>
          <ActivityIndicator size="small" color={colors.brandPink} />
        </View>
      ) : activeTab === 'created' ? (
        <GlassEmpty
          icon="Crown"
          title={t('activity.noCreated')}
          subtitle={t('activity.noCreatedSub')}
        />
      ) : activeTab === 'joined' ? (
        <GlassEmpty
          icon="Users"
          title={t('activity.noJoined')}
          subtitle={t('activity.noJoinedSub')}
        />
      ) : (
        <GlassEmpty
          icon="Clock"
          title={t('activity.noRequests')}
          subtitle={t('activity.noRequestsSub')}
        />
      ),
    [activeTab, colors.brandPink, isLoadingActiveTab, t]
  );

  const listFooter = useMemo(
    () =>
      isLoadingMoreActiveTab ? (
        <View style={{ paddingVertical: spacing.md, alignItems: 'center' }}>
          <ActivityIndicator size="small" color={colors.brandPink} />
        </View>
      ) : undefined,
    [isLoadingMoreActiveTab, colors.brandPink]
  );

  const contentContainerStyle = useMemo(
    () => [
      styles.scrollContent,
      {
        paddingTop: getMultiRowContentPaddingTop(insets.top),
        paddingBottom: spacing.bottomNavClearance + insets.bottom,
      },
    ],
    [insets.top, insets.bottom]
  );

  return (
    <View style={styles.container}>
      <PullRefreshFrame listRef={flatListRef} {...refresh}>
        <FlatList<Group | MyEkipApplication>
          ref={flatListRef}
          contentOffset={initialOffset}
          scrollEventThrottle={16}
          bounces={false}
          overScrollMode="never"
          contentInsetAdjustmentBehavior="never"
          onScroll={handleScroll}
          onEndReached={handleLoadMoreActiveTab}
          onEndReachedThreshold={0.4}
          ListFooterComponent={listFooter}
          data={listData}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={contentContainerStyle}
          ItemSeparatorComponent={ActivityItemSeparator}
          ListEmptyComponent={emptyList}
        />
      </PullRefreshFrame>

      {/* Requests Modal Sheet */}
      <RequestsModal
        open={showRequests}
        onClose={closeRequests}
        requests={activeGroupRequests}
        isLoading={isLoadingRequests}
        errorMessage={requestsQuery.isError ? parseGrpcError(requestsQuery.error, language).message : undefined}
        onAccept={handleAccept}
        onReject={handleReject}
        onOpenProfile={onOpenProfile}
      />

      {/* Members Sheet */}
      <MembersSheet
        open={showMembers}
        onClose={closeMembers}
        members={activeMembers}
        isLoading={isLoadingMembers}
        onOpenProfile={onOpenProfile}
      />
    </View>
  );
}

export const ActivityScreen = React.memo(ActivityScreenComponent);

const styles = StyleSheet.create({
  container: {
    ...sharedStyles.screenContainer,
  },
  headerRow: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    zIndex: 50,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  scrollContent: {
    paddingHorizontal: spacing.screenPadding,
    paddingBottom: spacing.bottomNavClearance,
  },
  itemSeparator: {
    height: spacing.md,
  },
  cardContainer: {
    borderRadius: radii.xxl,
    overflow: 'hidden',
  },
  bannerWrapper: {
    position: 'relative',
    height: 140,
    width: '100%',
    overflow: 'hidden',
  },
  bannerImage: {
    width: '100%',
    height: '100%',
  },
  bannerGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  topBadgesRow: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    right: spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  chipsGroup: {
    ...sharedStyles.row,
    gap: spacing.xs,
  },
  tagChip: {
    ...sharedStyles.row,
    backgroundColor: themeColors.dark.overlay,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: themeColors.dark.glassBorder,
  },
  canceledTagChip: {
    backgroundColor: 'rgba(239, 68, 68, 0.72)',
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  tagChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: themeColors.palette.white,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  datePill: {
    position: 'absolute',
    bottom: spacing.sm,
    ...sharedStyles.row,
    backgroundColor: themeColors.dark.overlay,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: themeColors.dark.glassBorder,
  },
  datePillLTR: {
    left: spacing.sm,
  },
  datePillRTL: {
    right: spacing.sm,
    flexDirection: 'row-reverse',
  },
  datePillText: {
    fontSize: 10,
    fontWeight: '600',
    color: themeColors.palette.white,
  },
  cardBody: {
    padding: spacing.md,
  },
  groupCardTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: spacing.md,
  },
  statsGrid: {
    ...sharedStyles.row,
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  actionsRow: {
    ...sharedStyles.row,
    gap: spacing.sm,
  },
  joinedCard: {
    ...sharedStyles.row,
    padding: spacing.md,
    borderRadius: radii.xl,
    gap: spacing.md,
  },
  thumbImage: {
    width: 64,
    height: 64,
    borderRadius: radii.card,
  },
  joinedInfo: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    gap: spacing.xs,
  },
  groupTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  groupMeta: {
    fontSize: 12,
  },
});
