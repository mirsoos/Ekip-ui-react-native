import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { ChatListScreen, ChatListHeader } from '@/src/features/chat';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { useConversationStore } from '@/src/store/conversationStore';
import { useNotificationStore } from '@/src/store/notificationStore';

export default function ChatRoute() {
  const router = useRouter();
  const unreadTotal = useConversationStore((s) =>
    s.conversations.reduce((sum, conversation) => sum + conversation.unread_count, 0)
  );
  const unreadNotifications = useNotificationStore((s) => s.unreadCount);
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
