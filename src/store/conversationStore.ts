import { create } from 'zustand';
import { messagingService } from '../features/chat/services/messagingService';
import type { Conversation } from '../types/database';

interface ConversationState {
  conversations: Conversation[];
  isLoading: boolean;
  hasMore: boolean;
  nextCursor?: string;
  fetchConversations: () => Promise<void>;
  fetchMoreConversations: () => Promise<void>;
  startDirectConversation: (targetUserId: string) => Promise<string>;
  markConversationReadLocal: (conversationId: string) => void;
  receiveRealtimeMessage: (input: { conversationId: string; previewText: string; createdAtUtc: string; senderId: string; currentUserId: string; isActive: boolean }) => void;
  resetConversations: () => void;
}

export const useConversationStore = create<ConversationState>((set, get) => ({
  conversations: [],
  isLoading: false,
  hasMore: false,
  nextCursor: undefined,

  fetchConversations: async () => {
    set({ isLoading: true });
    try {
      const res = await messagingService.getConversations({ pageSize: 25 });
      const mapped: Conversation[] = res.items.map((item) => ({
        id: item.id,
        type: item.type,
        title: item.title,
        avatar_url: item.avatarUrl,
        group_id: item.ekipId,
        user_id: null,
        user: null,
        last_message: item.lastMessage,
        last_message_at: item.lastMessageAt,
        unread_count: item.unreadCount,
      }));
      set({
        conversations: mapped,
        nextCursor: res.nextCursor,
        hasMore: res.hasMore,
        isLoading: false,
      });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  fetchMoreConversations: async () => {
    const { nextCursor, hasMore, isLoading, conversations } = get();
    if (!hasMore || isLoading || !nextCursor) return;
    set({ isLoading: true });
    try {
      const res = await messagingService.getConversations({ cursor: nextCursor, pageSize: 25 });
      const existing = new Set(conversations.map((c) => c.id));
      const mapped = res.items
        .filter((item) => !existing.has(item.id))
        .map((item) => ({
          id: item.id,
          type: item.type,
          title: item.title,
          avatar_url: item.avatarUrl,
          group_id: item.ekipId,
          user_id: null,
          user: null,
          last_message: item.lastMessage,
          last_message_at: item.lastMessageAt,
          unread_count: item.unreadCount,
        }));
      set({
        conversations: [...conversations, ...mapped],
        nextCursor: res.nextCursor,
        hasMore: res.hasMore,
        isLoading: false,
      });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  startDirectConversation: async (targetUserId: string) => {
    const conversationId = await messagingService.startDirectConversation(targetUserId);
    try {
      await get().fetchConversations();
    } catch {
      // Conversation exists; list refresh is best-effort.
    }
    return conversationId;
  },

  markConversationReadLocal: (conversationId) =>
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === conversationId ? { ...c, unread_count: 0 } : c
      ),
    })),

  receiveRealtimeMessage: (input) => {
    const existing = get().conversations.find((conversation) => conversation.id === input.conversationId);
    if (!existing) {
      void get().fetchConversations().catch(() => {});
      return;
    }
    const shouldCountUnread = input.senderId !== input.currentUserId && !input.isActive;
    const updated = {
      ...existing,
      last_message: input.previewText,
      last_message_at: input.createdAtUtc,
      unread_count: input.isActive ? 0 : existing.unread_count + (shouldCountUnread ? 1 : 0),
    };
    set((state) => ({
      conversations: [updated, ...state.conversations.filter((item) => item.id !== input.conversationId)],
    }));
  },

  resetConversations: () =>
    set({ conversations: [], isLoading: false, hasMore: false, nextCursor: undefined }),
}));
