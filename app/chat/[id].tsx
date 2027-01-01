import React, { useCallback } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter, Redirect } from 'expo-router';
import { ConversationScreen, ChatHeader } from '@/src/features/chat';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { useAuthStore } from '@/src/store/authStore';
import { useConversationSummary } from '@/src/features/chat/services/conversationQueries';
import { useChatStore } from '@/src/features/chat/store/chatStore';

export default function ChatConversationRoute() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useAuthStore((s) => s.me.id);
  const convId = typeof id === 'string' ? id : id?.[0];
  const conversationQuery = useConversationSummary(userId, convId);
  const conv = conversationQuery.data;
  const handleBack = useCallback(() => router.dismissTo('/(tabs)/chat'), [router]);
  useFocusEffect(useCallback(() => {
    if (!convId || !userId) return;
    void useChatStore.getState().refreshConversationMessages(convId, userId).catch(() => {});
  }, [convId, userId]));

  if (!convId) return <Redirect href="/(tabs)/chat" />;
  if (!userId || conversationQuery.isPending) return null;
  if (!conv) return <Redirect href="/(tabs)/chat" />;

  return (
    <ScreenLayout
      header={<ChatHeader conversation={conv} onBack={handleBack} />}
      screenKey={`conversation-${convId}`}
    >
      <ConversationScreen key={`${userId}:${convId}`} conversationId={convId} onBack={handleBack} />
    </ScreenLayout>
  );
}
