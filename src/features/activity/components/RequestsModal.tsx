import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { GlassCard, GlassAvatar, GlassButton, GlassEmpty, GlassBadgeIcon } from '@/src/components/glass';
import { GlassSheet } from '@/src/components/common';
import { getIcon } from '@/src/lib/icons';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import type { GroupRequest } from '@/src/types/database';

export function RequestsModalComponent({
  open,
  onClose,
  requests,
  isLoading = false,
  errorMessage,
  onAccept,
  onReject,
  onOpenProfile,
}: {
  open: boolean;
  onClose: () => void;
  requests: GroupRequest[];
  isLoading?: boolean;
  errorMessage?: string;
  onAccept: (reqId: string, name: string, groupTitle: string) => void;
  onReject: (reqId: string) => void;
  onOpenProfile?: (userId: string) => void;
}) {
  const { colors } = useTheme();
  const { t, isRTL } = useI18n();
  const ChevronRight = getIcon(isRTL ? 'ChevronLeft' : 'ChevronRight');

  const handleProfilePress = (userId: string) => {
    if (onOpenProfile) {
      onClose();
      onOpenProfile(userId);
    }
  };

  return (
    <GlassSheet open={open} onClose={onClose} title={t('activity.pendingRequestsTitle')}>
      <View style={{ gap: 12 }}>
        {isLoading ? (
          <View style={{ paddingVertical: 32, alignItems: 'center' }}>
            <ActivityIndicator size="small" color={colors.brandPink} />
          </View>
        ) : errorMessage ? (
          <Text accessibilityRole="alert" style={{ color: colors.textPrimary }}>{errorMessage}</Text>
        ) : requests.length === 0 ? (
          <GlassEmpty
            icon="UserCheck"
            title={t('activity.allCaughtUp')}
            subtitle={t('activity.noPendingRequests')}
          />
        ) : (
          requests.map((r) => {
            const profile = r.profile;
            const group = r.group;
            if (!profile || !group) return null;

            return (
              <GlassCard key={r.id} variant="thin" style={styles.card}>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => handleProfilePress(profile.id)}
                  style={[styles.profileRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}
                >
                  <GlassAvatar
                    user={profile}
                    src={profile.avatar_url}
                    name={`${profile.first_name} ${profile.last_name}`}
                    size={42}
                  />

                  <View style={{ flex: 1, marginLeft: isRTL ? 0 : 10, marginRight: isRTL ? 10 : 0 }}>
                    <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={[styles.name, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]} numberOfLines={1}>
                        {profile.first_name} {profile.last_name}
                      </Text>
                      {profile.is_verified && <GlassBadgeIcon icon="Verified" label="" color="blue" />}
                      {profile.is_premium && <GlassBadgeIcon icon="Crown" label="" color="amber" />}
                    </View>

                    <Text style={[styles.meta, { color: colors.textTertiary, textAlign: isRTL ? 'right' : 'left' }]} numberOfLines={1}>
                      {isRTL ? `سطح ${profile.level} · اعتبار ${profile.honor_score}` : `Level ${profile.level} · Honor ${profile.honor_score}`} {profile.city ? `· ${profile.city}` : ''}
                    </Text>
                  </View>

                  <ChevronRight size={18} color={colors.textTertiary} />
                </TouchableOpacity>

                {r.message && (
                  <View style={[styles.msgBox, { backgroundColor: colors.glassThinBg }]}>
                    <Text style={[styles.msgText, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
                      {`"${r.message}"`}
                    </Text>
                  </View>
                )}

                <View style={[styles.actionsRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                  <View style={{ flex: 1 }}>
                    <GlassButton
                      size="sm"
                      fullWidth
                      onPress={() =>
                        onAccept(r.id, `${profile.first_name} ${profile.last_name}`, group.title)
                      }
                    >
                      {isRTL ? 'پذیرش' : 'Accept'}
                    </GlassButton>
                  </View>
                  <View style={{ flex: 1 }}>
                    <GlassButton
                      size="sm"
                      fullWidth
                      variant="danger"
                      onPress={() => onReject(r.id)}
                    >
                      {isRTL ? 'رد درخواست' : 'Reject'}
                    </GlassButton>
                  </View>
                </View>
              </GlassCard>
            );
          })
        )}
      </View>
    </GlassSheet>
  );
}

export const RequestsModal = React.memo(RequestsModalComponent);

const styles = StyleSheet.create({
  card: {
    padding: 12,
    borderRadius: 20,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  name: {
    fontSize: 14,
    fontWeight: '700',
  },
  meta: {
    fontSize: 11,
    marginTop: 2,
  },
  msgBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 14,
  },
  msgText: {
    fontSize: 13,
    fontStyle: 'italic',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
});
