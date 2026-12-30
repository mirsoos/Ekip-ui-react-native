// --- START OF FILE NotificationsSheet.tsx ---

import React, { useState, useMemo, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { GlassSheet } from '@/src/components/common';
import { GlassEmpty } from '@/src/components/glass';
import { TactileSegmented } from '@/src/components/common/TactileSegmented';
import { NotificationItem } from './NotificationItem';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { useAuthStore } from '@/src/store/authStore';
import { useNotificationMutations } from '../services/notificationMutations';
import { useNotificationPages, useUnreadNotificationCount } from '../services/notificationQueries';
import type { Group } from '@/src/types/database';

export function NotificationsSheetComponent({
  open,
  onClose,
  onOpenConversation,
  onOpenGroup,
  onOpenSettings,
}: {
  open: boolean;
  onClose: () => void;
  onOpenConversation?: (id: string) => void;
  onOpenGroup?: (group: Group) => void;
  onOpenSettings?: () => void;
}) {
  const userId = useAuthStore((s) => s.me.id);
  const pageQueries = useNotificationPages(userId, [undefined], open);
  const pageItems = pageQueries[0]?.data?.items;
  const notifications = useMemo(() => pageItems ?? [], [pageItems]);
  const unreadCount = useUnreadNotificationCount(userId).data ?? 0;
  const { markAsRead: markNotificationRead, markAllAsRead: markAllNotificationsRead } = useNotificationMutations(userId);
  const { t, isRTL } = useI18n();
  const { showToast } = useToast();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const refetchNotifications = pageQueries[0]?.refetch;
  useEffect(() => {
    if (open) void refetchNotifications?.();
  }, [open, refetchNotifications]);

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === 'unread') return !n.is_read;
      return true;
    });
  }, [notifications, filter]);

  const handleMarkAllRead = () => {
    void markAllNotificationsRead().then(() => showToast(t('notifications.markedAllToast'))).catch(() => {});
  };

  const handleItemPress = (n: (typeof notifications)[0]) => {
    void markNotificationRead(n.id).catch(() => {});
    if (n.type === 'chat' && onOpenConversation) {
      onClose();
      onOpenConversation(n.id);
    } else if (n.type === 'group_request' && onOpenGroup) {
      onClose();
    }
  };

  return (
    <>
      <GlassSheet
        open={open}
        onClose={onClose}
        fullHeight={true} // 👈 قفل کردن ارتفاع شیت در وب و موبایل تا با تغییر تب اصلاً نپرد!
        title={t('notifications.title')}
        headerContent={
          <View style={[styles.topControl, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
            <View style={{ flex: 1 }}>
              <TactileSegmented
                options={[
                  { label: t('common.all'), value: 'all' },
                  {
                    label: t('notifications.unread'),
                    value: 'unread',
                    badgeCount: unreadCount,
                  },
                ]}
                value={filter}
                onChange={(v) => setFilter(v as 'all' | 'unread')}
              />
            </View>

            {unreadCount > 0 && (
              <TouchableOpacity activeOpacity={0.7} onPress={handleMarkAllRead} style={styles.markBtn}>
                <Text style={styles.markText}>{t('notifications.markAllRead')}</Text>
              </TouchableOpacity>
            )}
          </View>
        }
      >
        <View style={styles.listWrapper}>
          {filtered.length === 0 ? (
            <View style={styles.emptyWrapper}>
              <GlassEmpty
                icon="Bell"
                title={isRTL ? 'هیچ اعلانی وجود ندارد' : 'No notifications'}
                subtitle={
                  filter === 'unread'
                    ? isRTL
                      ? 'تمامی اعلان‌ها بررسی شده‌اند.'
                      : 'All notifications have been reviewed.'
                    : isRTL
                    ? 'در حال حاضر هیچ اعلان جدیدی ندارید.'
                    : 'You have no notifications at this time.'
                }
              />
            </View>
          ) : (
            filtered.map((item) => (
              <NotificationItem
                key={item.id}
                notification={item}
                onPress={() => handleItemPress(item)}
              />
            ))
          )}
        </View>
      </GlassSheet>
    </>
  );
}

const styles = StyleSheet.create({
  topControl: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
    minHeight: 40,
  },
  markBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  markText: {
    color: '#f472b6',
    fontSize: 12,
    fontWeight: '700',
  },
  listWrapper: {
    marginTop: 2,
    minHeight: 380,
  },
  emptyWrapper: {
    paddingTop: 60,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export const NotificationsSheet = React.memo(NotificationsSheetComponent);
