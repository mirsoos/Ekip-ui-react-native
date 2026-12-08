// --- START OF FILE ActivityScreen.tsx ---

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { useAppData } from '@/src/lib/appData';
import { GlassCard, GlassEmpty, GlassBadgeIcon, GlassButton } from '@/src/components/glass';
import { StatBox } from '@/src/components/common/StatBox';
import { RequestsModal } from '../components/RequestsModal';
import { MembersSheet } from '../components/MembersSheet';
import { Icons, type IconName } from '@/src/lib/icons';
import { useTheme, colors as themeColors, spacing, radii, sharedStyles } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { getMultiRowContentPaddingTop } from '@/src/lib/headerLayout';
import { parseGrpcError } from '@/src/services/grpc';
import { useAuthStore } from '@/src/store/authStore';
import { EkipMemberRole, ekipService } from '@/src/features/ekip/services/ekipService';
import type { Group, GroupMember, GroupRequest } from '@/src/types/database';

const categoryIcons: Record<string, IconName> = {
  entertainment: 'PartyPopper',
  work: 'Briefcase',
};

const EMPTY_GROUP_REQUESTS: GroupRequest[] = [];
const EMPTY_GROUP_MEMBERS: GroupMember[] = [];
const keyExtractor = (item: Group | GroupRequest) => item.id;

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
  const { groups, members, requests, updateRequest, addNotification } = useAppData();
  const meId = useAuthStore((s) => s.me.id);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { t, isRTL, language } = useI18n();
  const { showToast } = useToast();

  const [createdGroups, setCreatedGroups] = useState<Group[]>([]);
  const [createdCursor, setCreatedCursor] = useState<string | undefined>(undefined);
  const [createdHasMore, setCreatedHasMore] = useState(false);
  const [isLoadingCreated, setIsLoadingCreated] = useState(false);
  const [isLoadingMoreCreated, setIsLoadingMoreCreated] = useState(false);
  const createdUserIdRef = useRef<string | null>(null);

  const [joinedGroups, setJoinedGroups] = useState<Group[]>([]);
  const [joinedCursor, setJoinedCursor] = useState<string | undefined>(undefined);
  const [joinedHasMore, setJoinedHasMore] = useState(false);
  const [isLoadingJoined, setIsLoadingJoined] = useState(false);
  const [isLoadingMoreJoined, setIsLoadingMoreJoined] = useState(false);
  const joinedUserIdRef = useRef<string | null>(null);

  const [internalTab] = useState('created');
  const activeTab = onChangeTab ? tab : internalTab;

  const loadCreatedEkips = useCallback(
    async (cursor?: string) => {
      if (!meId) return;
      const isNextPage = Boolean(cursor);
      if (isNextPage) setIsLoadingMoreCreated(true);
      else setIsLoadingCreated(true);

      try {
        const res = await ekipService.getUserEkips({
          targetUserId: meId,
          roleFilter: EkipMemberRole.HOST,
          cursor,
          pageSize: 20,
        });
        const nextGroups = res.items.map((entry) => entry.group);
        setCreatedGroups((prev) => {
          if (!isNextPage) return nextGroups;
          const existingIds = new Set(prev.map((g) => g.id));
          return [...prev, ...nextGroups.filter((g) => !existingIds.has(g.id))];
        });
        setCreatedCursor(res.nextCursor);
        setCreatedHasMore(res.hasMore && Boolean(res.nextCursor));
        createdUserIdRef.current = meId;
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      } finally {
        if (isNextPage) setIsLoadingMoreCreated(false);
        else setIsLoadingCreated(false);
      }
    },
    [meId, showToast, language]
  );

  const loadJoinedEkips = useCallback(
    async (cursor?: string) => {
      if (!meId) return;
      const isNextPage = Boolean(cursor);
      if (isNextPage) setIsLoadingMoreJoined(true);
      else setIsLoadingJoined(true);

      try {
        const participantPromise = ekipService.getUserEkips({
          targetUserId: meId,
          roleFilter: EkipMemberRole.PARTICIPANT,
          cursor,
          pageSize: 20,
        });

        const [participantRes, companionRes] = await Promise.all([
          participantPromise,
          !isNextPage
            ? ekipService
                .getUserEkips({
                  targetUserId: meId,
                  roleFilter: EkipMemberRole.HOST_COMPANION,
                  pageSize: 20,
                })
                .catch(() => ({ items: [], nextCursor: undefined, hasMore: false }))
            : Promise.resolve({ items: [], nextCursor: undefined, hasMore: false }),
        ]);

        const merged = [
          ...participantRes.items.map((entry) => entry.group),
          ...companionRes.items.map((entry) => entry.group),
        ];

        setJoinedGroups((prev) => {
          const base = isNextPage ? prev : [];
          const seen = new Set(base.map((g) => g.id));
          const unique = [...base];
          for (const g of merged) {
            if (!seen.has(g.id)) {
              seen.add(g.id);
              unique.push(g);
            }
          }
          return unique;
        });
        setJoinedCursor(participantRes.nextCursor);
        setJoinedHasMore(participantRes.hasMore && Boolean(participantRes.nextCursor));
        joinedUserIdRef.current = meId;
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      } finally {
        if (isNextPage) setIsLoadingMoreJoined(false);
        else setIsLoadingJoined(false);
      }
    },
    [meId, showToast, language]
  );

  useEffect(() => {
    if (!meId) return;
    if (activeTab === 'created' && createdUserIdRef.current === meId) return;
    if (activeTab === 'joined' && joinedUserIdRef.current === meId) return;
    if (activeTab !== 'created' && activeTab !== 'joined') return;

    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      if (activeTab === 'created') void loadCreatedEkips();
      else if (activeTab === 'joined') void loadJoinedEkips();
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [meId, activeTab, loadCreatedEkips, loadJoinedEkips]);

  const flatListRef = useRef<FlatList<Group | GroupRequest>>(null);
  const initialOffset = useMemo(
    () => (initialScrollOffset > 0 ? { x: 0, y: initialScrollOffset } : undefined),
    [initialScrollOffset]
  );

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      onScrollOffsetChange?.(e.nativeEvent.contentOffset.y);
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
  }, [initialScrollOffset]);

  const [showRequests, setShowRequests] = useState(false);
  const [requestsGroupId, setRequestsGroupId] = useState<string | null>(null);
  const [showMembers, setShowMembers] = useState(false);
  const [membersGroupId, setMembersGroupId] = useState<string | null>(null);

  const {
    groupsById,
    myRequests,
    activeMembersByGroup,
    pendingRequestsByGroup,
  } = useMemo(() => {
    const groupsByIdMap = new Map(groups.map((group) => [group.id, group]));
    const activeMembersMap = new Map<string, GroupMember[]>();

    for (const member of members) {
      if (member.status !== 'active') continue;
      const groupMembers = activeMembersMap.get(member.group_id);
      if (groupMembers) groupMembers.push(member);
      else activeMembersMap.set(member.group_id, [member]);
    }

    const pendingRequestsMap = new Map<string, GroupRequest[]>();
    const userRequests: GroupRequest[] = [];
    for (const request of requests) {
      if (request.user_id === 'me') userRequests.push(request);
      if (request.status !== 'pending') continue;
      const groupRequests = pendingRequestsMap.get(request.group_id);
      if (groupRequests) groupRequests.push(request);
      else pendingRequestsMap.set(request.group_id, [request]);
    }

    return {
      groupsById: groupsByIdMap,
      myRequests: userRequests,
      activeMembersByGroup: activeMembersMap,
      pendingRequestsByGroup: pendingRequestsMap,
    };
  }, [groups, members, requests]);

  const ChevronRight = isRTL ? Icons.ChevronLeft : Icons.ChevronRight;

  const handleAccept = useCallback(
    (reqId: string, profileName: string, groupTitle: string) => {
      updateRequest(reqId, 'accepted');
      addNotification({
        type: 'group_request',
        title: isRTL ? 'درخواست تایید شد' : 'Request accepted',
        body: isRTL
          ? `شما ${profileName} را به ${groupTitle} پذیرفتید.`
          : `You accepted ${profileName} into ${groupTitle}.`,
        icon: 'CheckCircle2',
      });
      showToast(isRTL ? 'درخواست پذیرفته شد' : 'Request accepted');
    },
    [addNotification, isRTL, updateRequest, showToast]
  );

  const handleReject = useCallback(
    (reqId: string) => {
      updateRequest(reqId, 'rejected');
      showToast(isRTL ? 'درخواست رد شد' : 'Request rejected');
    },
    [isRTL, updateRequest, showToast]
  );

  const openRequests = useCallback((groupId: string) => {
    setRequestsGroupId(groupId);
    setShowRequests(true);
  }, []);

  const closeRequests = useCallback(() => {
    setShowRequests(false);
  }, []);

  const openMembers = useCallback((groupId: string) => {
    setMembersGroupId(groupId);
    setShowMembers(true);
  }, []);

  const closeMembers = useCallback(() => {
    setShowMembers(false);
  }, []);

  const activeGroupRequests = requestsGroupId
    ? pendingRequestsByGroup.get(requestsGroupId) ?? EMPTY_GROUP_REQUESTS
    : EMPTY_GROUP_REQUESTS;
  const activeGroupMembers = membersGroupId
    ? activeMembersByGroup.get(membersGroupId) ?? EMPTY_GROUP_MEMBERS
    : EMPTY_GROUP_MEMBERS;

  const listData = useMemo(
    () =>
      activeTab === 'created'
        ? createdGroups
        : activeTab === 'joined'
        ? joinedGroups
        : myRequests.filter((request) => groupsById.has(request.group_id)),
    [activeTab, createdGroups, groupsById, joinedGroups, myRequests]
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
    ({ item }: { item: Group | GroupRequest }) => {
      if (activeTab === 'created' && !('group_id' in item)) {
        const group = item;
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
                {pendingReqs.length > 0 && (
                  <View style={{ flex: 1 }}>
                    <GlassButton
                      size="sm"
                      icon="UserPlus"
                      onPress={() => openRequests(group.id)}
                      fullWidth
                    >
                      {t('activity.requestsPending', { count: pendingReqs.length })}
                    </GlassButton>
                  </View>
                )}
              </View>
            </View>
          </GlassCard>
        );
      }

      if (activeTab === 'joined' && !('group_id' in item)) {
        const group = item;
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

      if (activeTab === 'requested' && 'group_id' in item) {
        const group = groupsById.get(item.group_id);
        if (!group) return null;
        const statusConfig: Record<
          string,
          { icon: IconName; color: 'blue' | 'green' | 'pink'; label: string }
        > = {
          pending: { icon: 'Clock', color: 'blue', label: t('activity.pendingBadge') },
          accepted: { icon: 'CheckCircle2', color: 'green', label: t('activity.acceptedBadge') },
          rejected: { icon: 'XCircle', color: 'pink', label: t('activity.rejectedBadge') },
        };
        const status = statusConfig[item.status] ?? statusConfig.pending;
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
                  {new Date(group.event_date).toLocaleDateString(isRTL ? 'fa-IR' : 'en-US', {
                    month: 'short',
                    day: 'numeric',
                  })}
                </Text>
                <GlassBadgeIcon icon={status.icon} label={status.label} color={status.color} solid />
              </View>
              <ChevronRight size={18} color={colors.textTertiary} />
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
      t,
      typeLabels,
    ]
  );

  const isLoadingActiveTab =
    activeTab === 'created'
      ? isLoadingCreated
      : activeTab === 'joined'
      ? isLoadingJoined
      : false;

  const isLoadingMoreActiveTab =
    activeTab === 'created'
      ? isLoadingMoreCreated
      : activeTab === 'joined'
      ? isLoadingMoreJoined
      : false;

  const handleRefreshActiveTab = useCallback(() => {
    if (activeTab === 'created') {
      void loadCreatedEkips();
    } else if (activeTab === 'joined') {
      void loadJoinedEkips();
    }
  }, [activeTab, loadCreatedEkips, loadJoinedEkips]);

  const handleLoadMoreActiveTab = useCallback(() => {
    if (activeTab === 'created' && createdHasMore && !isLoadingCreated && !isLoadingMoreCreated) {
      void loadCreatedEkips(createdCursor);
    } else if (activeTab === 'joined' && joinedHasMore && !isLoadingJoined && !isLoadingMoreJoined) {
      void loadJoinedEkips(joinedCursor);
    }
  }, [
    activeTab,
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
      <FlatList<Group | GroupRequest>
        ref={flatListRef}
        contentOffset={initialOffset}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        refreshing={isLoadingActiveTab}
        onRefresh={activeTab === 'created' || activeTab === 'joined' ? handleRefreshActiveTab : undefined}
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

      {/* Requests Modal Sheet */}
      <RequestsModal
        open={showRequests}
        onClose={closeRequests}
        requests={activeGroupRequests}
        onAccept={handleAccept}
        onReject={handleReject}
        onOpenProfile={onOpenProfile}
      />

      {/* Members Sheet */}
      <MembersSheet
        open={showMembers}
        onClose={closeMembers}
        members={activeGroupMembers}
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
