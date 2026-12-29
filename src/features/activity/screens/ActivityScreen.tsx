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
import { useEkipStore } from '@/src/store/ekipStore';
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
import {
  EkipApplicationStatus,
  EkipMemberRole,
  ekipService,
  type HostEkipApplication,
  type MyEkipApplication,
} from '@/src/features/ekip/services/ekipService';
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
  const updateRequest = useEkipStore((s) => s.updateRequest);
  const meId = useAuthStore((s) => s.me.id);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { t, isRTL, language } = useI18n();
  const { showToast } = useToast();

  const [myApplications, setMyApplications] = useState<MyEkipApplication[]>([]);
  const [myApplicationsCursor, setMyApplicationsCursor] = useState<string | undefined>(undefined);
  const [myApplicationsHasMore, setMyApplicationsHasMore] = useState(false);
  const [isLoadingMyApplications, setIsLoadingMyApplications] = useState(false);
  const [isLoadingMoreMyApplications, setIsLoadingMoreMyApplications] = useState(false);
  const myApplicationsLoadedRef = useRef(false);

  const loadMyApplications = useCallback(
    async (cursor?: string) => {
      const isNextPage = Boolean(cursor);
      if (isNextPage) setIsLoadingMoreMyApplications(true);
      else setIsLoadingMyApplications(true);
      try {
        const res = await ekipService.getMyEkipApplications({ cursor, pageSize: 20 });
        setMyApplications((prev) => {
          const base = isNextPage ? prev : [];
          const existing = new Set(base.map((item) => item.id));
          return [...base, ...res.items.filter((item) => !existing.has(item.id))];
        });
        setMyApplicationsCursor(res.nextCursor);
        setMyApplicationsHasMore(res.hasMore && Boolean(res.nextCursor));
        myApplicationsLoadedRef.current = true;
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      } finally {
        if (isNextPage) setIsLoadingMoreMyApplications(false);
        else setIsLoadingMyApplications(false);
      }
    },
    [language, showToast]
  );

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
    if (activeTab === 'requested') {
      if (myApplicationsLoadedRef.current) return;
      let cancelled = false;
      const timer = setTimeout(() => {
        if (cancelled) return;
        void loadMyApplications();
      }, 0);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }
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
  }, [meId, activeTab, loadCreatedEkips, loadJoinedEkips, loadMyApplications]);

  const flatListRef = useRef<FlatList<Group | MyEkipApplication>>(null);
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
  const [pendingRequests, setPendingRequests] = useState<GroupRequest[]>([]);
  const [isLoadingRequests, setIsLoadingRequests] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [membersGroupId, setMembersGroupId] = useState<string | null>(null);
  const [activeGroupMembers, setActiveGroupMembers] = useState<GroupMember[]>([]);
  const [isLoadingMembers, setIsLoadingMembers] = useState(false);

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

  const loadPendingRequests = useCallback(
    async (group: Group) => {
      setIsLoadingRequests(true);
      try {
        const res = await ekipService.getEkipApplications({
          ekipId: group.id,
          statusFilter: EkipApplicationStatus.PENDING_HOST_APPROVAL,
          pageSize: 50,
        });
        setPendingRequests(res.items.map((application) => toHostRequest(application, group)));
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      } finally {
        setIsLoadingRequests(false);
      }
    },
    [language, showToast, toHostRequest]
  );

  const loadMembers = useCallback(async (groupId: string) => {
    setIsLoadingMembers(true);
    try {
      const res = await ekipService.getEkipMembers({ ekipId: groupId, pageSize: 50 });
      const mapped: GroupMember[] = res.items.map((item) => ({
        id: item.id,
        group_id: groupId,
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
      setActiveGroupMembers(mapped);
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
      setActiveGroupMembers([]);
    } finally {
      setIsLoadingMembers(false);
    }
  }, [language, showToast]);

  const pendingRequestsByGroup = useMemo(() => {
    const pendingMap = new Map<string, GroupRequest[]>();
    if (requestsGroupId) pendingMap.set(requestsGroupId, pendingRequests);
    return pendingMap;
  }, [requestsGroupId, pendingRequests]);

  const ChevronRight = isRTL ? Icons.ChevronLeft : Icons.ChevronRight;

  const handleAccept = useCallback(
    async (reqId: string, profileName: string, groupTitle: string) => {
      const target = pendingRequests.find((r) => r.id === reqId);
      try {
        await ekipService.approveApplication(reqId);
        setPendingRequests((prev) => prev.filter((r) => r.id !== reqId));
        if (target) {
          setCreatedGroups((prev) =>
            prev.map((g) => (g.id === target.group_id ? { ...g, member_count: g.member_count + 1 } : g))
          );
        }
        updateRequest(reqId, 'accepted');
        showToast(isRTL ? 'درخواست پذیرفته شد' : 'Request accepted');
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      }
    },
    [pendingRequests, isRTL, language, updateRequest, showToast]
  );

  const handleReject = useCallback(
    async (reqId: string) => {
      try {
        await ekipService.rejectApplication(reqId);
        setPendingRequests((prev) => prev.filter((r) => r.id !== reqId));
        updateRequest(reqId, 'rejected');
        showToast(isRTL ? 'درخواست رد شد' : 'Request rejected');
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      }
    },
    [isRTL, language, updateRequest, showToast]
  );

  const openRequests = useCallback((groupId: string) => {
    setRequestsGroupId(groupId);
    setShowRequests(true);
    const group = createdGroups.find((g) => g.id === groupId);
    if (group) {
      setPendingRequests([]);
      void loadPendingRequests(group);
    }
  }, [createdGroups, loadPendingRequests]);

  const closeRequests = useCallback(() => {
    setShowRequests(false);
  }, []);

  const openMembers = useCallback((groupId: string) => {
    setMembersGroupId(groupId);
    setShowMembers(true);
    setActiveGroupMembers([]);
    void loadMembers(groupId);
  }, [loadMembers]);

  const closeMembers = useCallback(() => {
    setShowMembers(false);
  }, []);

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
      try {
        await ekipService.cancelEkipApplication(applicationId);
        setMyApplications((prev) =>
          prev.map((application) =>
            application.id === applicationId
              ? { ...application, status: EkipApplicationStatus.CANCELED }
              : application
          )
        );
        showToast(isRTL ? 'درخواست عضویت لغو شد' : 'Join request cancelled');
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      }
    },
    [isRTL, language, showToast]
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

  const handleRefreshActiveTab = useCallback(() => {
    if (activeTab === 'created') {
      void loadCreatedEkips();
    } else if (activeTab === 'joined') {
      void loadJoinedEkips();
    } else if (activeTab === 'requested') {
      void loadMyApplications();
    }
  }, [activeTab, loadCreatedEkips, loadJoinedEkips, loadMyApplications]);

  const handleLoadMoreActiveTab = useCallback(() => {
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
      <FlatList<Group | MyEkipApplication>
        ref={flatListRef}
        contentOffset={initialOffset}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        refreshing={isLoadingActiveTab}
        onRefresh={handleRefreshActiveTab}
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
        isLoading={isLoadingRequests}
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
