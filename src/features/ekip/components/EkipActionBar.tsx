// --- START OF FILE EkipActionBar.tsx ---

import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, Platform, Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassButton, FrostedGlass } from '@/src/components/glass';
import { Icons } from '@/src/lib/icons';
import { useTheme } from '@/src/lib/theme';
import { useAppData } from '@/src/lib/appData';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { useAuthStore } from '@/src/store/authStore';
import { getEkipConversationCached } from '@/src/features/chat/services/conversationQueries';
import { EkipApplicationStatus } from '../services/ekipService';
import { parseGrpcError } from '@/src/services/grpc';
import type { Group } from '@/src/types/database';

export function EkipActionBarComponent({
  group,
  onOpenProfile,
  onOpenChat,
  onOpenJoinSheet,
  onCancelRequest,
  onCancelEkip,
  onLeaveEkip,
  onToggleManageMembers,
  myApplicationStatus,
  isMember: isMemberOverride,
}: {
  group: Group;
  onOpenProfile?: (userId: string) => void;
  onOpenChat?: (conversationId: string) => void;
  onOpenJoinSheet?: () => void;
  onCancelRequest?: () => void;
  onCancelEkip?: () => void;
  onLeaveEkip?: () => void;
  onToggleManageMembers?: () => void;
  myApplicationStatus?: number | null;
  isMember?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { me } = useAppData();
  const { colors, isDark } = useTheme();
  const { t, isRTL, language } = useI18n();
  const { showToast } = useToast();
  const myUserId = useAuthStore((s) => s.me.id);
  const [isOpeningChat, setIsOpeningChat] = useState(false);

  const [enterAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    enterAnim.setValue(0);
    Animated.spring(enterAnim, {
      toValue: 1,
      bounciness: 4,
      speed: 14,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [enterAnim]);

  const enterTranslateY = enterAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [95, 0],
  });

  const myRequestStatus =
    myApplicationStatus === EkipApplicationStatus.APPROVED
      ? 'accepted'
      : myApplicationStatus === EkipApplicationStatus.PENDING_HOST_APPROVAL ||
        myApplicationStatus === EkipApplicationStatus.WAITLISTED
      ? 'pending'
      : myApplicationStatus === EkipApplicationStatus.CANCELED ||
        myApplicationStatus === EkipApplicationStatus.REJECTED ||
        myApplicationStatus === EkipApplicationStatus.INVALIDATED_BY_COMPANION
      ? 'rejected'
      : null;
  const myRequest = myRequestStatus ? { status: myRequestStatus } : null;

  const isOwner = group.owner_id === myUserId;
  const isMember = Boolean(isMemberOverride) || myRequestStatus === 'accepted';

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
  const spotsLeft = group.max_members ? group.max_members - group.member_count : null;
  const full = spotsLeft !== null && spotsLeft <= 0;

  const handleStartChat = useCallback(async () => {
    if (!onOpenChat || isOpeningChat) return;
    setIsOpeningChat(true);
    try {
      const conversation = await getEkipConversationCached(myUserId, group.id);
      if (!conversation) return;
      onOpenChat(conversation.id);
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsOpeningChat(false);
    }
  }, [group.id, onOpenChat, myUserId, showToast, language, isOpeningChat]);

  const rowDirStyle = { flexDirection: (isRTL ? 'row-reverse' : 'row') as 'row' | 'row-reverse' };

  return (
    <View
      style={[
        styles.outerContainer,
        {
          paddingBottom: Platform.OS === 'web' ? 12 : Math.max(12, insets.bottom + 6),
        },
      ]}
      pointerEvents="box-none"
    >
      <Animated.View
        renderToHardwareTextureAndroid={true}
        style={[
          styles.dockContainer,
          {
            borderColor: colors.glassBorderStrong,
            transform: [{ translateY: enterTranslateY }],
          },
        ]}
      >
        {/* 360° Frosted Glass */}
        <FrostedGlass
          borderRadius={36}
          marginWidth={16}
          scale={36}
          blurDeviation={2.0}
          overlayOpacity={isDark ? 0.08 : 0.15}
          style={StyleSheet.absoluteFill}
        />

        {isOwner ? (
          <View style={[styles.row, rowDirStyle]}>
            <View style={{ flex: 1, zIndex: 10 }}>
              <GlassButton variant="danger" icon="X" fullWidth onPress={onCancelEkip}>
                {t('ekip.cancelEkip')}
              </GlassButton>
            </View>
            <View style={{ flex: 1, zIndex: 10 }}>
              <GlassButton variant="secondary" icon="Users" fullWidth onPress={onToggleManageMembers}>
                {t('ekip.manage')}
              </GlassButton>
            </View>
          </View>
        ) : isMember || myRequest?.status === 'accepted' ? (
          <View style={[styles.row, rowDirStyle]}>
            <View style={{ flex: 1, zIndex: 10 }}>
              <GlassButton
                variant="secondary"
                icon="MessageCircle"
                fullWidth
                onPress={handleStartChat}
              >
                {t('nav.chat')}
              </GlassButton>
            </View>
            <View style={{ flex: 1, zIndex: 10 }}>
              <GlassButton variant="danger" icon="LogOut" fullWidth onPress={onLeaveEkip}>
                {t('common.leave')}
              </GlassButton>
            </View>
          </View>
        ) : myRequest?.status === 'pending' ? (
          <View style={[styles.row, rowDirStyle]}>
            <View style={[styles.pendingIndicator, rowDirStyle]}>
              <Icons.Clock
                size={16}
                color={colors.textSecondary}
                style={{ marginRight: isRTL ? 0 : 6, marginLeft: isRTL ? 6 : 0 }}
              />
              <Text style={[styles.pendingText, { color: colors.textSecondary }]}>
                {t('ekip.pendingClearance')}
              </Text>
            </View>
            <View style={{ zIndex: 10 }}>
              <GlassButton variant="secondary" icon="X" onPress={onCancelRequest}>
                {t('ekip.cancelRequest')}
              </GlassButton>
            </View>
          </View>
        ) : (
          <View style={{ width: '100%', zIndex: 10 }}>
            <GlassButton
              fullWidth
              size="lg"
              icon="UserPlus"
              onPress={onOpenJoinSheet}
              disabled={!eligible || full}
            >
              {!eligible
                ? t('ekip.clearanceNotMet')
                : full
                ? t('ekip.squadFull')
                : group.auto_accept
                ? t('ekip.deployNow')
                : t('common.requestJoin')}
            </GlassButton>
          </View>
        )}
      </Animated.View>
    </View>
  );
}

export const EkipActionBar = React.memo(EkipActionBarComponent);

const styles = StyleSheet.create({
  outerContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    zIndex: 900,
  },
  dockContainer: {
    position: 'relative',
    height: 70,
    borderRadius: 36,
    borderWidth: 1,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 16 },
          shadowOpacity: 0.35,
          shadowRadius: 28,
        }
      : Platform.OS === 'android'
      ? { elevation: 0 }
      : {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 16 },
          shadowOpacity: 0.35,
          shadowRadius: 28,
          elevation: 14,
        }),
    overflow: 'visible',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
  },
  pendingIndicator: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    zIndex: 10,
  },
  pendingText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
