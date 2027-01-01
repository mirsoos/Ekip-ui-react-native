import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { GlassCard, GlassEmpty, GlassAvatar, GlassButton, GlassInput } from '@/src/components/glass';
import { TactileSegmented } from '@/src/components/common/TactileSegmented';
import { GlassSheet } from '@/src/components/common';
import { useAuthStore } from '@/src/store/authStore';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { profileQueries } from '@/src/features/profile/services/profileQueries';
import type { profileService } from '@/src/features/profile/services/profileService';

import { MemberAddRemoveButton } from './MemberAddRemoveButton';

export type Companion = Pick<Awaited<ReturnType<typeof profileService.searchUsers>>['items'][number],
  'id' | 'username' | 'first_name' | 'last_name' | 'avatar_url' | 'is_verified' | 'is_identity_verified'>;

export interface SelectMembersSheetProps {
  open: boolean;
  onClose: () => void;
  selectedMembers: Companion[];
  onToggleMember: (profile: Companion) => void;
  maxSelection?: number;
}

function MemberPicker({ open, onClose, selectedMembers, onToggleMember, maxSelection }: SelectMembersSheetProps) {
  const viewer = useAuthStore(s => s.me.id);
  const { colors } = useTheme();
  const { t, isRTL } = useI18n();
  const [friends, setFriends] = useState(true);
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [pages, setPages] = useState<string[]>([]);
  const cursor = pages[pages.length - 1];
  const term = input.trim();
  const waiting = term !== query;
  const prompt = !friends && !term;

  useEffect(() => {
    if (!open || !waiting) return;
    const timer = setTimeout(() => {
      setPages([]);
      setQuery(term);
    }, 350);
    return () => clearTimeout(timer);
  }, [open, term, waiting]);

  const enabled = open && !!viewer && !waiting;
  const contacts = useQuery({
    ...profileQueries.userFriends(viewer, { targetUserId: viewer, search: query, cursor }),
    enabled: enabled && friends,
  });
  const users = useQuery({
    ...profileQueries.searchUsers(viewer, { query, cursor }),
    enabled: enabled && !friends && !!query,
  });
  const result = friends ? contacts : users;
  const next = result.data?.nextCursor;
  const members = useMemo(() => {
    const rows = friends ? contacts.data?.items.map(f => ({
      id: f.userId, username: f.username, first_name: f.firstName,
      last_name: f.lastName, avatar_url: f.avatarUrl, is_verified: f.isFaceVerified, is_identity_verified: f.isNationalIdVerified,
    })) : users.data?.items;
    return [...new Map(rows?.filter(m => m.id && m.id !== viewer).map(m => [m.id, m])).values()];
  }, [friends, contacts.data, users.data, viewer]);
  const options = useMemo(() => [
    { label: t('create.friends'), value: 'friends', icon: 'Users' as const },
    { label: t('common.search'), value: 'search', icon: 'Search' as const },
  ], [t]);
  const activeTab = friends ? 'friends' : 'search';
  const selectedIds = new Set(selectedMembers.map(m => m.id));
  const currentList = prompt ? selectedMembers : members;

  return (
    <GlassSheet
      open={open}
      onClose={onClose}
      fullHeight={true} // 👈 قفل کردن ارتفاع شیت تا هنگام سرچ یا تعویض تب دوستان/جستجو نپرد!
      title={
        typeof maxSelection === 'number'
          ? isRTL
            ? `معرفی اعضا (حداکثر ${maxSelection} نفر)`
            : `Introduce Members (Max ${maxSelection})`
          : isRTL
          ? 'معرفی اعضای اولیه'
          : 'Introduce Initial Members'
      }
      headerContent={
        <View style={{ gap: 10 }}>
          <TactileSegmented
            options={options}
            value={activeTab}
            onChange={v => { setFriends(v === 'friends'); setPages([]); setInput(''); setQuery(''); }}
          />

          <GlassInput
            icon="Search"
            placeholder={t(friends ? 'create.findFriend' : 'create.findUser')}
            value={input}
            autoCapitalize="none"
            onChangeText={setInput}
          />
        </View>
      }
      footerContent={
        <GlassButton variant="primary" fullWidth onPress={onClose}>
          {isRTL
            ? `تایید (${selectedMembers.length} نفر انتخاب شده)`
            : `Confirm (${selectedMembers.length} selected)`}
        </GlassButton>
      }
    >
      <View style={{ gap: 10, paddingBottom: 10 }}>
        {prompt && !selectedMembers.length ? (
          <GlassEmpty icon="Search" title={t('create.findUser')} />
        ) : !prompt && (waiting || result.isPending) ? (
          <ActivityIndicator color={colors.accentPink} />
        ) : !prompt && result.isError ? (
          <GlassButton onPress={() => void result.refetch()}>{t('create.retryMembers')}</GlassButton>
        ) : currentList.length === 0 ? (
          <GlassEmpty
            icon={activeTab === 'friends' ? 'Users' : 'Search'}
            title={
              activeTab === 'friends'
                ? isRTL
                  ? 'دوستی یافت نشد'
                  : 'No friends found'
                : isRTL
                ? 'کاربری یافت نشد'
                : 'No users found'
            }
            subtitle={
              activeTab === 'friends'
                ? isRTL
                  ? 'هیچ موردی مطابق جستجو یافت نشد.'
                  : 'No matching friends found.'
                : isRTL
                ? 'عبارت دیگری را جستجو کنید.'
                : 'Try a different search term.'
            }
          />
        ) : (
          currentList.map((profile) => {
            const isAdded = selectedIds.has(profile.id);
            const isLimitReached =
              !isAdded && typeof maxSelection === 'number' && selectedMembers.length >= maxSelection;

            return (
              <GlassCard key={profile.id} variant="thin" style={styles.card}>
                <View style={[styles.profileRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                  <GlassAvatar
                    user={profile}
                    src={profile.avatar_url}
                    name={`${profile.first_name} ${profile.last_name}`}
                    size={42}
                  />

                  <View
                    style={{
                      flex: 1,
                      marginLeft: isRTL ? 0 : 10,
                      marginRight: isRTL ? 10 : 0,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: isRTL ? 'row-reverse' : 'row',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Text
                        style={[
                          styles.name,
                          { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' },
                        ]}
                        numberOfLines={1}
                      >
                        {profile.first_name} {profile.last_name}
                      </Text>
                    </View>

                    <Text
                      style={[
                        styles.meta,
                        { color: colors.textTertiary, textAlign: isRTL ? 'right' : 'left' },
                      ]}
                      numberOfLines={1}
                    >
                      @{profile.username}
                    </Text>
                  </View>

                  <MemberAddRemoveButton
                    isAdded={isAdded}
                    disabled={isLimitReached}
                    onPress={() => onToggleMember(profile)}
                  />
                </View>
              </GlassCard>
            );
          })
        )}
        {!waiting && !prompt && next && next !== cursor && (
          <GlassButton onPress={() => setPages(prev => [...prev, next])}>{t('create.nextMembers')}</GlassButton>
        )}
        {pages.length > 0 && !waiting && (
          <GlassButton variant="ghost" onPress={() => setPages(prev => prev.slice(0, -1))}>
            {t('create.prevMembers')}
          </GlassButton>
        )}
      </View>
    </GlassSheet>
  );
}

export const SelectMembersSheet = React.memo(MemberPicker);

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
});
