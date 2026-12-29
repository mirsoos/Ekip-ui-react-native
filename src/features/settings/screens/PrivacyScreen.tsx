// --- START OF FILE PrivacyScreen.tsx ---

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, BackHandler, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassCard, GlassButton, GlassAvatar } from '@/src/components/glass';
import { TactileSegmented } from '@/src/components/common/TactileSegmented';
import { GlassSheet } from '@/src/components/common';
import { LiquidGlassToggle } from '@/src/components/common/LiquidGlassToggle';
import { getIcon, Icons } from '@/src/lib/icons';
import { useTheme, spacing, radii, sharedStyles } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { parseGrpcError } from '@/src/services/grpc';
import { profileService } from '@/src/features/profile/services/profileService';
import { useAuthStore } from '@/src/store/authStore';

interface PrivacyScreenProps {
  onBack: () => void;
}

type Audience = 'everyone' | 'friends_of_friends' | 'friends';
type InviteAudience = 'everyone' | 'verified' | 'friends';

interface BlockedUser {
  id: string;
  name: string;
  username: string;
  avatar: string;
}

const Eye = getIcon('Eye');
const EyeOff = getIcon('EyeOff');
const Ban = getIcon('Ban');

export function PrivacyScreen({ onBack }: PrivacyScreenProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { isRTL, language, t } = useI18n();
  const { showToast } = useToast();
  const myUserId = useAuthStore((s) => s.me.id);

  const [ghostMode, setGhostMode] = useState(false);
  const [privateProfile, setPrivateProfile] = useState(false);
  const [discoverySearch, setDiscoverySearch] = useState(true);
  const [showOnlineStatus, setShowOnlineStatus] = useState(true);
  const [showInAttendeeList, setShowInAttendeeList] = useState(true);

  useEffect(() => {
    if (!myUserId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await profileService.getUserProfile(myUserId);
        if (cancelled) return;
        setDiscoverySearch(res.isSearchable);
        setShowOnlineStatus(res.showLastSeen);
      } catch {
        // Keep default display values when privacy lookup fails.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [myUserId]);

  const persistPrivacy = useCallback(
    async (next: { isSearchable?: boolean; showLastSeen?: boolean }) => {
      try {
        await profileService.updateProfilePrivacy(next);
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
        // Reload actual values on failure.
        if (myUserId) {
          profileService
            .getUserProfile(myUserId)
            .then((res) => {
              setDiscoverySearch(res.isSearchable);
              setShowOnlineStatus(res.showLastSeen);
            })
            .catch(() => {});
        }
      }
    },
    [language, myUserId, showToast]
  );

  const handleToggleSearchable = useCallback(
    (val: boolean) => {
      setDiscoverySearch(val);
      void persistPrivacy({ isSearchable: val });
    },
    [persistPrivacy]
  );

  const handleToggleLastSeen = useCallback(
    (val: boolean) => {
      setShowOnlineStatus(val);
      void persistPrivacy({ showLastSeen: val });
    },
    [persistPrivacy]
  );
  const [preciseLocation, setPreciseLocation] = useState(false);
  const [showCityNeighborhood, setShowCityNeighborhood] = useState(true);

  const [dmAudience, setDmAudience] = useState<Audience>('friends_of_friends');
  const [inviteAudience, setInviteAudience] = useState<InviteAudience>('verified');

  const [showBlockedSheet, setShowBlockedSheet] = useState(false);
  const [blockedList, setBlockedList] = useState<BlockedUser[]>([]);
  const [blockedListState, setBlockedListState] = useState<'loading' | 'ready' | 'error'>('loading');
  const ChevronIcon = isRTL ? Icons.ChevronLeft : Icons.ChevronRight;

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showBlockedSheet) {
        setShowBlockedSheet(false);
        return true;
      }
      onBack();
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [onBack, showBlockedSheet]);

  const loadBlockedUsers = useCallback(async () => {
    setBlockedListState('loading');
    try {
      const result = await profileService.getBlockedUsers({ pageSize: 50 });
      setBlockedList(result.items.map((item) => ({
        id: item.userId,
        name: `${item.firstName} ${item.lastName}`.trim() || item.username,
        username: item.username,
        avatar: item.avatarUrl ?? '',
      })));
      setBlockedListState('ready');
    } catch (err) {
      setBlockedListState('error');
      showToast(parseGrpcError(err, language).message, 'error');
    }
  }, [language, showToast]);

  useEffect(() => {
    const timer = setTimeout(() => void loadBlockedUsers(), 0);
    return () => clearTimeout(timer);
  }, [loadBlockedUsers]);

  const handleUnblockUser = useCallback(async (id: string, name: string) => {
    try {
      await profileService.unblockUser(id);
      setBlockedList((prev) => prev.filter((user) => user.id !== id));
      showToast(isRTL ? `مسدودی کاربر «${name}» برداشته شد` : `Unblocked ${name}`, 'success');
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    }
  }, [isRTL, language, showToast]);

  const dmOptions = useMemo(
    () => [
      { label: isRTL ? 'همه' : 'Everyone', value: 'everyone', icon: 'Globe' as const },
      { label: isRTL ? 'دوستانِ دوستان' : 'Mutuals', value: 'friends_of_friends', icon: 'Users' as const },
      { label: isRTL ? 'دوستان' : 'Friends', value: 'friends', icon: 'Heart' as const },
    ],
    [isRTL]
  );

  const inviteOptions = useMemo(
    () => [
      { label: isRTL ? 'همه' : 'Everyone', value: 'everyone', icon: 'Globe' as const },
      { label: isRTL ? 'تاییدشده‌ها' : 'Verified', value: 'verified', icon: 'Award' as const },
      { label: isRTL ? 'دوستان' : 'Friends', value: 'friends', icon: 'UserCheck' as const },
    ],
    [isRTL]
  );

  const rowDir = isRTL ? ('row-reverse' as const) : ('row' as const);
  const textAlign = isRTL ? ('right' as const) : ('left' as const);
  const textSpacing = {
    marginLeft: isRTL ? 0 : 12,
    marginRight: isRTL ? 12 : 0,
  };

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.content}
        contentContainerStyle={{
          paddingTop: getSinglePillContentPaddingTop(insets.top),
          paddingHorizontal: spacing.screenPadding,
          paddingBottom: spacing.bottomNavClearance + insets.bottom,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Tactical Ghost Mode Hero */}
        <GlassCard
          variant="thick"
          style={[styles.ghostCard, { borderColor: ghostMode ? colors.glassBorderActive : colors.glassBorder }]}
        >
          <View style={[styles.ghostHeader, { flexDirection: rowDir }]}>
            <View
              style={[
                styles.iconBox,
                {
                  backgroundColor: ghostMode ? colors.glassPillBg : colors.glassThinBg,
                },
              ]}
            >
              {ghostMode ? (
                <EyeOff size={22} color={colors.brandPink} />
              ) : (
                <Eye size={22} color={colors.textPrimary} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.ghostTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'حالت مخفی (Ghost Mode)' : 'Incognito Mode'}
              </Text>
              <Text style={[styles.ghostDesc, { color: colors.textSecondary, textAlign }]}>
                {isRTL
                  ? 'مشاهده اکیپ‌ها بدون نمایش وضعیت آنلاین به سایر کاربران'
                  : 'Browse Ekips without showing your online presence'}
              </Text>
            </View>
            <LiquidGlassToggle
              checked={ghostMode}
              onChange={(val) => {
                setGhostMode(val);
                showToast(
                  val
                    ? isRTL
                      ? 'حالت مخفی فعال شد'
                      : 'Incognito activated'
                    : isRTL
                    ? 'حالت مخفی غیرفعال شد'
                    : 'Incognito deactivated'
                );
              }}
              size="sm"
            />
          </View>
        </GlassCard>

        {/* Visibility */}
        <Text style={[styles.sectionHeading, { color: colors.textTertiary, textAlign }]}>
          {isRTL ? 'قابلیت مشاهده و حریم خصوصی' : 'VISIBILITY & PRIVACY'}
        </Text>
        <GlassCard style={styles.cardSection}>
          <View style={[styles.settingRow, { flexDirection: rowDir }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'پروفایل خصوصی' : 'Private Profile'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {isRTL
                  ? 'فقط دوستان و اعضای اکیپ مشترک اطلاعات شما را ببینند'
                  : 'Only friends and shared Ekip members see full info'}
              </Text>
            </View>
            <LiquidGlassToggle
              checked={privateProfile}
              onChange={setPrivateProfile}
              size="sm"
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <View style={[styles.settingRow, { flexDirection: rowDir }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'قابل جستجو در رادار عمومی' : 'Discoverable in Global Search'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {isRTL
                  ? 'به سایر کاربران اجازه یافتن شما با نام کاربری را می‌دهد'
                  : 'Allow operators to locate you by handle'}
              </Text>
            </View>
            <LiquidGlassToggle
              checked={discoverySearch}
              onChange={handleToggleSearchable}
              size="sm"
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <View style={[styles.settingRow, { flexDirection: rowDir }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'نمایش وضعیت آنلاین بودن' : 'Show Live Online Status'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {isRTL
                  ? 'نمایش تیک سبز رنگ در هنگام حضور در برنامه'
                  : 'Display green telemetry dot when active'}
              </Text>
            </View>
            <LiquidGlassToggle
              checked={showOnlineStatus}
              onChange={handleToggleLastSeen}
              size="sm"
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <View style={[styles.settingRow, { flexDirection: rowDir }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'نمایش در اعضای اکیپ' : 'Display in Squad Attendees'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {isRTL
                  ? 'نمایش آواتار شما در اکیپ‌هایی که پیوسته‌اید'
                  : 'List your avatar in squads you have joined'}
              </Text>
            </View>
            <LiquidGlassToggle
              checked={showInAttendeeList}
              onChange={setShowInAttendeeList}
              size="sm"
            />
          </View>
        </GlassCard>

        {/* Location Visibility */}
        <Text style={[styles.sectionHeading, { color: colors.textTertiary, textAlign }]}>
          {isRTL ? 'دقت موقعیت مکانی' : 'LOCATION PRECISION'}
        </Text>
        <GlassCard style={styles.cardSection}>
          <View style={[styles.settingRow, { flexDirection: rowDir }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'موقعیت زنده با دقت بالا' : 'High-Precision GPS'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {isRTL
                  ? 'اشتراک مختصات دقیق (خطای زیر ۵۰ متر) با اکیپ'
                  : 'Share exact coordinates (within 50m) with squads'}
              </Text>
            </View>
            <LiquidGlassToggle
              checked={preciseLocation}
              onChange={setPreciseLocation}
              size="sm"
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <View style={[styles.settingRow, { flexDirection: rowDir }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'نمایش محله / بخش شهری' : 'Show Neighborhood / Sector'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {isRTL
                  ? 'محدوده تقریبی در پروفایل شما نشان داده شود'
                  : 'Approximate zone visible on your profile card'}
              </Text>
            </View>
            <LiquidGlassToggle
              checked={showCityNeighborhood}
              onChange={setShowCityNeighborhood}
              size="sm"
            />
          </View>
        </GlassCard>

        {/* Direct Messages Audience */}
        <Text style={[styles.sectionHeading, { color: colors.textTertiary, textAlign }]}>
          {isRTL ? 'مجوزهای ارتباطی' : 'COMMUNICATION PERMISSIONS'}
        </Text>
        <GlassCard style={styles.cardSection}>
          <Text style={[styles.segmentedLabel, { color: colors.textSecondary, textAlign }]}>
            {isRTL ? 'چه کسانی می‌توانند پیام خصوصی بفرستند' : 'WHO CAN DIRECT MESSAGE YOU'}
          </Text>
          <View style={{ marginTop: spacing.sm }}>
            <TactileSegmented
              options={dmOptions}
              value={dmAudience}
              onChange={(v) => {
                setDmAudience(v as Audience);
                showToast(
                  isRTL ? 'تنظیمات پیام خصوصی به‌روزرسانی شد' : `DMs set to ${v}`
                );
              }}
            />
          </View>

          <Text
            style={[
              styles.segmentedLabel,
              { marginTop: spacing.lg, color: colors.textSecondary, textAlign },
            ]}
          >
            {isRTL
              ? 'چه کسانی می‌توانند شما را به اکیپ دعوت کنند'
              : 'WHO CAN INVITE YOU TO MISSIONS'}
          </Text>
          <View style={{ marginTop: spacing.sm }}>
            <TactileSegmented
              options={inviteOptions}
              value={inviteAudience}
              onChange={(v) => {
                setInviteAudience(v as InviteAudience);
                showToast(
                  isRTL ? 'تنظیمات دعوت به اکیپ به‌روزرسانی شد' : `Invites set to ${v}`
                );
              }}
            />
          </View>
        </GlassCard>

        {/* Blocked Accounts */}
        <Text style={[styles.sectionHeading, { color: colors.textTertiary, textAlign }]}>
          {isRTL ? 'امنیت و محدودیت‌ها' : 'SAFETY & RESTRICTIONS'}
        </Text>
        <GlassCard style={styles.cardSection}>
          <TouchableOpacity
            style={[styles.blockedRow, { flexDirection: rowDir }]}
            onPress={() => {
              setShowBlockedSheet(true);
              void loadBlockedUsers();
            }}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.glassPillBg }]}>
              <Ban size={18} color={colors.danger} />
            </View>
            <View style={[{ flex: 1 }, textSpacing]}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'کاربران مسدود شده' : 'Blocked Operators'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {blockedListState === 'loading'
                  ? t('privacy.blockedLoading')
                  : isRTL
                  ? `${blockedList.length} کاربر در لیست مسدود`
                  : `${blockedList.length} accounts restricted`}
              </Text>
            </View>
            <ChevronIcon size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        </GlassCard>
      </ScrollView>

      {/* Blocked Users Sheet */}
      <GlassSheet
        open={showBlockedSheet}
        onClose={() => setShowBlockedSheet(false)}
        title={isRTL ? 'کاربران مسدود شده' : 'Blocked Operators'}
      >
        <View style={{ paddingVertical: spacing.sm }}>
          {blockedListState === 'loading' ? (
            <ActivityIndicator size="small" color={colors.brandPink} />
          ) : blockedListState === 'error' ? (
            <View style={{ alignItems: 'center', gap: spacing.sm }}>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                {isRTL ? 'بارگذاری فهرست مسدودشدگان ناموفق بود.' : 'Could not load blocked users.'}
              </Text>
              <GlassButton variant="secondary" size="sm" onPress={() => void loadBlockedUsers()}>
                {isRTL ? 'تلاش دوباره' : 'Retry'}
              </GlassButton>
            </View>
          ) : blockedList.length === 0 ? (
            <View style={{ paddingVertical: spacing.xxl, alignItems: 'center' }}>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                {isRTL ? 'هیچ کاربری در لیست مسدودی نیست' : 'No blocked accounts'}
              </Text>
            </View>
          ) : (
            blockedList.map((user) => (
              <View
                key={user.id}
                style={[
                  styles.blockedUserItem,
                  { flexDirection: rowDir, borderBottomColor: colors.divider },
                ]}
              >
                <GlassAvatar src={user.avatar} name={user.name} size={40} />
                <View style={[{ flex: 1 }, textSpacing]}>
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: '700',
                      color: colors.textPrimary,
                      textAlign,
                    }}
                  >
                    {user.name}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.textTertiary, textAlign }}>
                    @{user.username}
                  </Text>
                </View>
                <GlassButton
                  variant="secondary"
                  size="sm"
                  onPress={() => handleUnblockUser(user.id, user.name)}
                >
                  {isRTL ? 'رفع مسدودی' : 'Unblock'}
                </GlassButton>
              </View>
            ))
          )}
        </View>
      </GlassSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...sharedStyles.screenContainer,
  },
  content: {
    flex: 1,
  },
  ghostCard: {
    padding: spacing.screenPadding,
    borderRadius: radii.xl,
    borderWidth: 1,
  },
  ghostHeader: {
    ...sharedStyles.row,
    gap: spacing.md,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  ghostDesc: {
    fontSize: 11,
    marginTop: spacing.xxs,
    lineHeight: 16,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: spacing.xxl,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.xs,
  },
  cardSection: {
    padding: spacing.md,
    borderRadius: radii.lg,
  },
  settingRow: {
    ...sharedStyles.rowBetween,
    paddingVertical: spacing.xs,
    gap: spacing.md,
  },
  settingTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  settingDesc: {
    fontSize: 11,
    marginTop: spacing.xxs,
  },
  divider: {
    ...sharedStyles.divider,
    marginVertical: spacing.md,
  },
  segmentedLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  blockedRow: {
    ...sharedStyles.row,
  },
  blockedUserItem: {
    ...sharedStyles.row,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
