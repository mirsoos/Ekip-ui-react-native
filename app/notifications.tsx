import React, { useCallback } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { NotificationsScreen } from '@/src/features/notifications';
import { SettingsHeader } from '@/src/features/settings';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { useI18n } from '@/src/lib/i18n';
import { useAuthStore } from '@/src/store/authStore';
import { queryClient, queryKeys } from '@/src/services/queryClient';

export default function NotificationsRoute() {
  const router = useRouter();
  const { t } = useI18n();
  const userId = useAuthStore((s) => s.me.id);
  useFocusEffect(useCallback(() => {
    if (!userId) return;
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.notifications.all(userId), 'list'],
      refetchType: 'active',
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.notifications.unreadCount(userId),
      exact: true,
    });
  }, [userId]));

  return (
    <ScreenLayout header={<SettingsHeader onBack={() => router.back()} title={t('settings.headerNotifications')} />}>
      <NotificationsScreen
        onBack={() => router.back()}
        onOpenConversation={(cid) => router.push({ pathname: '/chat/[id]', params: { id: cid } })}
      />
    </ScreenLayout>
  );
}
