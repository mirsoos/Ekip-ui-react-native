// --- START OF FILE EkipDetail.tsx ---

import React, { useState, useMemo, useCallback, useEffect, useRef, useImperativeHandle, forwardRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  StyleSheet,
  Platform,
  BackHandler,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassButton } from '@/src/components/glass';
import { GlassSheet } from '@/src/components/common';
import { Icons, type IconName } from '@/src/lib/icons';
import { getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { EkipEventInfoCard } from '../components/EkipEventInfoCard';
import { EkipHostCard } from '../components/EkipHostCard';
import { EkipMembersSection } from '../components/EkipMembersSection';
import { EkipRequirementsCard } from '../components/EkipRequirementsCard';
import { EkipActionBar } from '../components/EkipActionBar';
import { EkipJoinModal } from '../components/EkipJoinModal';
import { EkipShareSheet } from '../components/EkipShareSheet';
import { useTheme, colors as themeColors, spacing, radii, sharedStyles } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { useAuthStore } from '@/src/store/authStore';
import { useEkipMutations } from '../services/ekipMutations';
import { ekipMembersOptions, ekipQueryKeys, myEkipApplicationsOptions } from '../services/ekipQueries';
import { queryClient } from '@/src/services/queryClient';
import { parseGrpcError } from '@/src/services/grpc';
import {
  EkipApplicationStatus,
  EkipCompositionCode,
  EkipMemberRole,
} from '../services/ekipService';
import type { Group, GroupMember } from '@/src/types/database';

const categoryIcons: Record<string, IconName> = {
  entertainment: 'PartyPopper',
  work: 'Briefcase',
};

export interface EkipDetailHandle {
  openShare: () => void;
}

export interface EkipDetailProps {
  group: Group;
  onBack: () => void;
  onOpenProfile: (userId: string) => void;
  onOpenChat: (conversationId: string) => void;
  initialScrollOffset?: number;
  onScrollOffsetChange?: (offset: number) => void;
}

export const EkipDetail = React.memo(
  forwardRef<EkipDetailHandle, EkipDetailProps>(function EkipDetail(
    {
      group,
      onBack,
      onOpenProfile,
      onOpenChat,
      initialScrollOffset = 0,
      onScrollOffsetChange,
    },
    ref
  ) {
  const me = useAuthStore((s) => s.me);
  const {
    applyToEkip: applyApplication,
    cancelApplication,
    cancelEkip,
    leaveEkip,
    kickEkipMember,
    isCancelingEkip,
    isLeavingEkip,
    isKickingMember,
  } = useEkipMutations(me.id);
  const membersQuery = useQuery(ekipMembersOptions(me.id, { ekipId: group.id, pageSize: 50 }));
  const myApplicationsQuery = useQuery(myEkipApplicationsOptions(me.id, { pageSize: 50 }));
  useFocusEffect(useCallback(() => {
    if (!me.id) return;
    void queryClient.refetchQueries({ queryKey: ekipQueryKeys.members(me.id, { ekipId: group.id, pageSize: 50 }), exact: true, type: 'active' });
    void queryClient.refetchQueries({ queryKey: ekipQueryKeys.myApplications(me.id, { pageSize: 50 }), exact: true, type: 'active' });
  }, [group.id, me.id]));
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { t, isRTL, language } = useI18n();
  const { showToast } = useToast();

  const scrollRef = useRef<any>(null);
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
        scrollRef.current?.scrollTo({ y: initialScrollOffset, animated: false });
      }, 20);
      return () => clearTimeout(timer);
    }
  }, [initialScrollOffset]);

  const [showJoinSheet, setShowJoinSheet] = useState(false);
  const [joinMessage, setJoinMessage] = useState('');
  const [showShare, setShowShare] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const [showManageMembers, setShowManageMembers] = useState(false);
  const [ekipAction, setEkipAction] = useState<'cancel' | 'leave' | { type: 'kick'; targetUserId: string; memberName: string } | null>(null);
  const [ekipActionReason, setEkipActionReason] = useState('');
  const membersItems = useMemo(() => membersQuery.data?.items ?? [], [membersQuery.data?.items]);
  const canViewMembers = membersQuery.data?.canViewMembers ?? true;
  const membersCount = membersQuery.data?.approvedMembersCount ?? group.member_count;
  const myApplication = useMemo(() => myApplicationsQuery.data?.items
    .filter((item) => item.ekip_id === group.id)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0], [group.id, myApplicationsQuery.data?.items]);
  const myApplicationId = myApplication?.id ?? null;
  const myApplicationStatus = myApplication?.status ?? null;

  // پشتیبانی از دکمه Back فیزیکی اندروید
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showJoinSheet) {
        setShowJoinSheet(false);
        return true;
      }
      if (showShare) {
        setShowShare(false);
        return true;
      }
      if (showCancel) {
        setShowCancel(false);
        return true;
      }
      if (ekipAction) {
        setEkipAction(null);
        return true;
      }
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack, showJoinSheet, showShare, showCancel, ekipAction]);

  const CatIcon = (Icons as Record<string, typeof Icons.Sparkles>)[categoryIcons[group.category] ?? 'PartyPopper'] ?? Icons.PartyPopper;

  const groupMembers = useMemo<GroupMember[]>(() => {
    if (!canViewMembers) return [];
    return membersItems.map((item) => ({
      id: item.id,
      group_id: group.id,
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
        created_at: '',
      },
    }));
  }, [membersItems, canViewMembers, group.id]);

  const isMember = useMemo(
    () =>
      group.owner_id === me.id ||
      membersItems.some((item) => item.user_id === me.id) ||
      myApplicationStatus === EkipApplicationStatus.APPROVED,
    [group.owner_id, membersItems, me.id, myApplicationStatus]
  );

  // Eligibility check
  const levelOk = !group.required_level || me.level >= group.required_level;
  const honorOk = !group.required_honor || me.honor_score >= group.required_honor;
  const ageOk =
    (!group.age_min || (me.age ?? 0) >= group.age_min) &&
    (!group.age_max || (me.age ?? 0) <= group.age_max);
  const genderOk =
    !group.gender_preference ||
    group.gender_preference === 'any' ||
    me.gender === group.gender_preference;
  const premiumOk = !group.premium_only || me.is_premium;
  const eligible = levelOk && honorOk && ageOk && genderOk && premiumOk;

  const [isSubmittingJoin, setIsSubmittingJoin] = useState(false);

  const handleJoin = useCallback(async () => {
    if (isSubmittingJoin) return;
    const introNote = joinMessage.trim();
    if (introNote.length < 5) {
      showToast(
        isRTL
          ? 'لطفاً یک پیام معرفی کوتاه (حداقل ۵ حرف) بنویسید'
          : 'Please write a short intro message (at least 5 characters)',
        'error'
      );
      return;
    }
    setIsSubmittingJoin(true);
    try {
      const joinType =
        group.group_type === 'solo'
          ? EkipCompositionCode.SOLO
          : group.group_type === 'couple'
          ? EkipCompositionCode.COUPLE
          : EkipCompositionCode.GROUP;
      await applyApplication({
        ekipId: group.id,
        joinType,
        introNote,
      });
      showToast(
        group.auto_accept
          ? isRTL
            ? 'عضویت در اکیپ با موفقیت انجام شد!'
            : 'Joined Ekip successfully!'
          : isRTL
          ? 'درخواست عضویت برای میزبان اکیپ ارسال شد'
          : 'Join request sent to the host'
      );
      setShowJoinSheet(false);
      setJoinMessage('');
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsSubmittingJoin(false);
    }
  }, [group, joinMessage, isRTL, language, showToast, isSubmittingJoin, applyApplication]);

  const [isCancelling, setIsCancelling] = useState(false);

  const handleCancelRequest = useCallback(async () => {
    if (!myApplicationId || isCancelling) {
      setShowCancel(false);
      return;
    }
    setIsCancelling(true);
    try {
      await cancelApplication({ applicationId: myApplicationId, ekipId: group.id });
      showToast(isRTL ? 'درخواست عضویت لغو شد' : 'Join request cancelled');
      setShowCancel(false);
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsCancelling(false);
    }
  }, [myApplicationId, isCancelling, isRTL, language, showToast, cancelApplication, group.id]);

  const openEkipAction = useCallback((action: 'cancel' | 'leave' | { type: 'kick'; targetUserId: string; memberName: string }) => {
    setEkipAction(action);
    setEkipActionReason('');
  }, []);

  const handleEkipAction = useCallback(async () => {
    if (!ekipAction) return;
    const reason = ekipActionReason.trim();
    if (ekipAction !== 'leave' && !reason) {
      showToast(t('ekip.reasonRequired'), 'error');
      return;
    }
    try {
      if (ekipAction === 'cancel') {
        await cancelEkip({ ekipId: group.id, cityId: group.city_id ?? undefined, reason });
        showToast(t('ekip.cancelled'));
        setEkipAction(null);
        onBack();
      } else if (ekipAction === 'leave') {
        await leaveEkip(group.id);
        showToast(t('ekip.left'));
        setEkipAction(null);
        onBack();
      } else {
        await kickEkipMember({ ekipId: group.id, targetUserId: ekipAction.targetUserId, reason });
        showToast(t('ekip.memberRemoved', { name: ekipAction.memberName }));
        setEkipAction(null);
      }
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    }
  }, [ekipAction, ekipActionReason, cancelEkip, group.id, group.city_id, leaveEkip, kickEkipMember, onBack, showToast, t, language]);

  const handleOpenHostProfile = useCallback(() => {
    if (group.owner) {
      onOpenProfile(group.owner.id);
    }
  }, [group.owner, onOpenProfile]);

  useImperativeHandle(
    ref,
    () => ({
      openShare: () => setShowShare(true),
    }),
    []
  );

  return (
    <View style={styles.container}>
      <ScrollView
        ref={scrollRef}
        contentOffset={initialOffset}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: getSinglePillContentPaddingTop(insets.top),
          },
          Platform.OS !== 'web' && {
            paddingBottom: spacing.bottomNavClearance + spacing.sm + insets.bottom,
          },
        ]}
      >
        {group.cover_url ? (
          <View style={styles.ownerCoverShadow}>
            <View style={[styles.ownerCoverCard, { borderColor: colors.glassBorderStrong }]}>
              <Image
                source={{ uri: group.cover_url }}
                style={styles.ownerCoverImage}
                contentFit="cover"
                cachePolicy="memory-disk"
                transition={200}
              />
            </View>
          </View>
        ) : null}

        <View style={styles.bodyWrap}>
          {/* Category Chip */}
          <View
            style={[
              styles.categoryBadge,
              {
                backgroundColor: colors.brandPink,
                alignSelf: isRTL ? 'flex-end' : 'flex-start',
                flexDirection: isRTL ? 'row-reverse' : 'row',
              },
            ]}
          >
            <CatIcon
              size={12}
              color={colors.white}
              strokeWidth={2.4}
              style={{ marginRight: isRTL ? 0 : 4, marginLeft: isRTL ? 4 : 0 }}
            />
            <Text style={styles.categoryText}>
              {group.category === 'work' ? t('discover.cat.work') : t('discover.cat.entertainment')}
            </Text>
          </View>

          {/* Title and Description */}
          <Text style={[styles.title, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]}>
            {group.title}
          </Text>
          <Text style={[styles.desc, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
            {group.description}
          </Text>

          {/* Tags */}
          {group.tags && group.tags.length > 0 && (
            <View style={[styles.tagsWrap, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
              {group.tags.map((tag) => (
                <View
                  key={tag}
                  style={[
                    styles.tagPill,
                    { backgroundColor: colors.glassThinBg, borderColor: colors.glassBorder },
                  ]}
                >
                  <Text style={[styles.tagText, { color: colors.textTertiary }]}>
                    #{tag}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {/* Event info card */}
          <View style={{ marginTop: spacing.md }}>
            <EkipEventInfoCard group={group} />
          </View>

          {/* Host card */}
          {group.owner && (
            <View style={{ marginTop: spacing.xxs }}>
              <EkipHostCard
                host={group.owner}
                onOpenProfile={handleOpenHostProfile}
              />
            </View>
          )}

          {/* Requirements card */}
          <View style={{ marginTop: spacing.xxs }}>
            <EkipRequirementsCard group={group} user={me} />
          </View>

          {/* Deployed Operatives Section */}
          <View style={{ marginTop: spacing.xxs }}>
            <EkipMembersSection
              members={groupMembers}
              memberCount={membersCount}
              maxMembers={group.max_members}
              canViewMembers={canViewMembers}
              canManageMembers={showManageMembers && group.owner_id === me.id}
              onKickMember={(targetUserId, memberName) => openEkipAction({ type: 'kick', targetUserId, memberName })}
              onOpenProfile={onOpenProfile}
            />
          </View>
        </View>
      </ScrollView>

      {/* Bottom Action Bar */}
      <EkipActionBar
        group={group}
        onOpenProfile={onOpenProfile}
        onOpenChat={onOpenChat}
        onOpenJoinSheet={() => setShowJoinSheet(true)}
        onCancelRequest={() => setShowCancel(true)}
        onCancelEkip={() => openEkipAction('cancel')}
        onLeaveEkip={() => openEkipAction('leave')}
        onToggleManageMembers={() => setShowManageMembers((value) => !value)}
        myApplicationStatus={myApplicationStatus}
        isMember={isMember}
      />

      {/* Join Sheet */}
      <EkipJoinModal
        open={showJoinSheet}
        group={group}
        eligible={eligible}
        message={joinMessage}
        onChangeMessage={setJoinMessage}
        onSubmit={handleJoin}
        onClose={() => setShowJoinSheet(false)}
      />

      {/* Share Sheet */}
      <EkipShareSheet
        open={showShare}
        groupId={group.id}
        onClose={() => setShowShare(false)}
        onCopy={() => {
          showToast(isRTL ? 'لینک اکیپ در کلیپ‌بورد کپی شد' : 'Coordinates copied to clipboard');
          setShowShare(false);
        }}
      />

      {/* Cancel Confirmation Sheet */}
      <GlassSheet
        open={showCancel}
        onClose={() => setShowCancel(false)}
        title={isRTL ? 'لغو درخواست عضویت؟' : 'Revoke Clearance Request?'}
      >
        <View style={{ gap: spacing.md, paddingVertical: spacing.sm }}>
          <Text
            style={{
              fontSize: 14,
              color: colors.textSecondary,
              lineHeight: 20,
              textAlign: isRTL ? 'right' : 'left',
            }}
          >
            {isRTL
              ? 'آیا مطمئن هستید که می‌خواهید درخواست عضویت خود در این اکیپ را لغو کنید؟'
              : 'Are you sure you want to cancel your deployment request for this operation?'}
          </Text>
          <GlassButton variant="danger" fullWidth onPress={handleCancelRequest} disabled={isCancelling}>
            {isRTL ? 'لغو درخواست' : 'Revoke Request'}
          </GlassButton>
          <GlassButton variant="secondary" fullWidth onPress={() => setShowCancel(false)}>
            {isRTL ? 'نگه داشتن درخواست' : 'Keep Active'}
          </GlassButton>
        </View>
      </GlassSheet>

      <GlassSheet
        open={Boolean(ekipAction)}
        onClose={() => setEkipAction(null)}
        title={ekipAction === 'cancel' ? t('ekip.cancelEkip') : ekipAction === 'leave' ? t('common.leave') : t('ekip.kickMember')}
      >
        <View style={{ gap: spacing.md, paddingVertical: spacing.sm }}>
          <Text style={{ fontSize: 14, color: colors.textSecondary, lineHeight: 20, textAlign: isRTL ? 'right' : 'left' }}>
            {ekipAction === 'cancel'
              ? t('ekip.cancelEkipConfirm')
              : ekipAction === 'leave'
              ? t('ekip.leaveEkipConfirm')
              : t('ekip.kickMemberConfirm', { name: ekipAction?.type === 'kick' ? ekipAction.memberName : '' })}
          </Text>
          {ekipAction && ekipAction !== 'leave' ? (
            <TextInput
              value={ekipActionReason}
              onChangeText={setEkipActionReason}
              placeholder={t('ekip.actionReason')}
              placeholderTextColor={colors.textTertiary}
              multiline
              maxLength={300}
              textAlign={isRTL ? 'right' : 'left'}
              style={{ minHeight: 82, borderWidth: 1, borderColor: colors.glassBorderStrong, borderRadius: radii.md, padding: spacing.md, color: colors.textPrimary, backgroundColor: colors.glassInputBg }}
            />
          ) : null}
          <GlassButton
            variant="danger"
            fullWidth
            onPress={handleEkipAction}
            disabled={isCancelingEkip || isLeavingEkip || isKickingMember}
          >
            {ekipAction === 'cancel' ? t('ekip.cancelEkip') : ekipAction === 'leave' ? t('common.leave') : t('ekip.kickMember')}
          </GlassButton>
          <GlassButton variant="secondary" fullWidth onPress={() => setEkipAction(null)}>
            {t('common.cancel')}
          </GlassButton>
        </View>
      </GlassSheet>
    </View>
  );
}));

const styles = StyleSheet.create({
  container: {
    ...sharedStyles.screenContainer,
  },
  scrollContent: {
    paddingBottom: spacing.bottomNavClearance,
  },
  bodyWrap: {
    paddingHorizontal: spacing.screenPadding,
    paddingTop: spacing.screenPadding,
  },
  categoryBadge: {
    ...sharedStyles.row,
    backgroundColor: themeColors.brand.brandPink,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    marginBottom: spacing.sm,
  },
  categoryText: {
    color: themeColors.palette.white,
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    lineHeight: 28,
  },
  desc: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: spacing.sm,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  tagPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  tagText: {
    fontSize: 11,
    fontWeight: '600',
  },
  ownerCoverShadow: {
    marginHorizontal: spacing.screenPadding,
    marginBottom: spacing.sm,
    borderRadius: radii.xl,
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: themeColors.palette.black,
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.25,
          shadowRadius: 16,
        }
      : {}),
  },
  ownerCoverCard: {
    height: 180,
    borderRadius: radii.xl,
    overflow: 'hidden',
    borderWidth: 1,
    ...(Platform.OS === 'android' ? { elevation: 6 } : {}),
  },
  ownerCoverImage: {
    width: '100%',
    height: '100%',
  },
});
