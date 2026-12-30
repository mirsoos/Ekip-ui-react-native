import React from 'react';
import { View, Text, FlatList, Platform, TouchableOpacity, StyleSheet } from 'react-native';
import { GlassCard, GlassAvatar } from '@/src/components/glass';
import { Icons } from '@/src/lib/icons';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import type { GroupMember } from '@/src/types/database';

export function EkipMembersSection({
  members,
  memberCount,
  maxMembers,
  onOpenProfile,
  canViewMembers = true,
  canManageMembers = false,
  onKickMember,
}: {
  members: GroupMember[];
  memberCount: number;
  maxMembers: number | null;
  onOpenProfile: (userId: string) => void;
  canViewMembers?: boolean;
  canManageMembers?: boolean;
  onKickMember?: (userId: string, memberName: string) => void;
}) {
  const { colors } = useTheme();
  const { isRTL, t } = useI18n();
  const activeMembers = React.useMemo(
    () => members.filter((m) => m.status === 'active' && m.profile),
    [members]
  );

  return (
    <GlassCard style={styles.card}>
      <View style={[styles.header, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center' }}>
          <Icons.Users size={16} color="#f472b6" strokeWidth={2.4} style={{ marginRight: isRTL ? 0 : 6, marginLeft: isRTL ? 6 : 0 }} />
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            {isRTL ? 'اعضای اکیپ' : 'Ekip Members'}
          </Text>
        </View>
        <Text style={[styles.spots, { color: colors.textTertiary }]}>
          {isRTL
            ? `${memberCount} از ${maxMembers ?? '∞'} نفر`
            : `${memberCount} ${maxMembers ? `/ ${maxMembers}` : ''} spots`}
        </Text>
      </View>

      {!canViewMembers ? (
        <Text style={[styles.spots, { color: colors.textTertiary }]}>
          {isRTL
            ? 'اعضای این اکیپ به‌صورت خصوصی نمایش داده می‌شوند.'
            : 'Members of this Ekip are private.'}
        </Text>
      ) : (
        <FlatList
          data={activeMembers}
          keyExtractor={memberKey}
          getItemLayout={memberLayout}
          initialNumToRender={6}
          maxToRenderPerBatch={5}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 12, paddingVertical: 4, flexDirection: isRTL ? 'row-reverse' : 'row' }}
          renderItem={({ item: m }) => {
          const profile = m.profile;
          if (!profile) return null;
          return (
            <View style={styles.memberItem}>
              <TouchableOpacity activeOpacity={0.75} onPress={() => onOpenProfile(profile.id)}>
                <GlassAvatar
                  user={profile}
                  src={profile.avatar_url}
                  name={`${profile.first_name} ${profile.last_name}`}
                  size={40}
                  ring={m.role === 'owner'}
                />
                <Text style={[styles.memberName, { color: colors.textSecondary }]} numberOfLines={1}>
                  {profile.first_name}
                </Text>
              </TouchableOpacity>
              {canManageMembers && m.role !== 'owner' && onKickMember ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={t('ekip.removeMemberNamed', { name: profile.first_name })}
                  onPress={() => onKickMember(profile.id, `${profile.first_name} ${profile.last_name}`.trim())}
                  style={[styles.kickButton, { backgroundColor: colors.glassThinBg, borderColor: colors.glassBorderStrong }]}
                >
                  <Icons.X size={12} color={colors.textSecondary} strokeWidth={2.5} />
                </TouchableOpacity>
              ) : null}
            </View>
          );
          }}
        />
      )}
    </GlassCard>
  );
}

const memberKey = (member: GroupMember) => member.id;
const memberLayout = (_: unknown, index: number) => ({
  length: 52, offset: index * (52 + 12), index,
});

const styles = StyleSheet.create({
  card: {
    padding: 14,
    borderRadius: 22,
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
  },
  spots: {
    fontSize: 12,
    fontWeight: '500',
  },
  memberItem: {
    alignItems: 'center',
    width: 52,
    position: 'relative',
  },
  memberName: {
    fontSize: 11,
    marginTop: 6,
    textAlign: 'center',
  },
  kickButton: {
    position: 'absolute',
    top: -4,
    right: -3,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
