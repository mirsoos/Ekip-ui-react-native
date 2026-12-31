import React from 'react';
import { useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { GlassButton } from '@/src/components/glass';
import { messagingService } from '@/src/features/chat/services/messagingService';
import { invalidateConversationList } from '@/src/features/chat/services/conversationQueries';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { parseGrpcError } from '@/src/services/grpc';
import { useAuthStore } from '@/src/store/authStore';

export function FriendMessageButton({ targetUserId }: { targetUserId: string }) {
  const router = useRouter();
  const { t, language } = useI18n();
  const { showToast } = useToast();
  const viewerId = useAuthStore(s => s.me.id);
  const chat = useMutation({
    mutationFn: () => messagingService.startDirectConversation(targetUserId),
  });
  const openChat = () => {
    if (chat.isPending || !viewerId || !targetUserId) return;
    chat.mutate(undefined, {
      onSuccess: id => {
        if (useAuthStore.getState().me.id !== viewerId) return;
        void invalidateConversationList(viewerId);
        router.push({ pathname: '/chat/[id]', params: { id } });
      },
      onError: error => showToast(parseGrpcError(error, language).message, 'error'),
    });
  };
  return (
    <GlassButton size="sm" icon="MessageCircle" disabled={chat.isPending} onPress={openChat}>
      {t('profile.message')}
    </GlassButton>
  );
}
