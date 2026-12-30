import React, { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { ChatListScreen, ChatListHeader } from '@/src/features/chat';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { useNotificationStore } from '@/src/store/notificationStore';
import { useAuthStore } from '@/src/store/authStore';
import { useUnreadNotificationCount } from '@/src/features/notifications/services/notificationQueries';
import { invalidateConversationList, useConversationPages } from '@/src/features/chat/services/conversationQueries';
import { queryClient, queryKeys } from '@/src/services/queryClient';

export default function ChatRoute() {
  const router = useRouter();
  const userId = useAuthStore((s) => s.me.id);
  useFocusEffect(useCallback(() => {
    void invalidateConversationList(userId);
    if (userId) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.unreadCount(userId), exact: true });
    }
  }, [userId]));
  const firstConversationPage = useConversationPages(userId, [undefined])[0];
  const unreadTotal = firstConversationPage?.data?.items.reduce((sum, conversation) => sum + conversation.unread_count, 0) ?? 0;
  const unreadNotifications = useUnreadNotificationCount(userId).data ?? 0;
  const openNotifications = useNotificationStore((s) => s.openSheet);
  const [search, setSearch] = useState('');

  return (
    <ScreenLayout
      sharedBackground
      header={
        <ChatListHeader
          unreadTotal={unreadTotal}
          notificationsCount={unreadNotifications}
          search={search}
          onChangeSearch={setSearch}
          onOpenNotifications={openNotifications}
        />
      }
    >
      <ChatListScreen
        search={search}
        onOpenConversation={(cid) => router.push({ pathname: '/chat/[id]', params: { id: cid } })}
        onOpenNotifications={openNotifications}
      />
    </ScreenLayout>
  );
}
