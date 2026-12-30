import { create } from 'zustand';
import { messagingService } from '../features/chat/services/messagingService';
import type { Conversation } from '../types/database';

let listVersion = 0;
const seenRealtimeMessageIds = new Set<string>();

interface ConversationState {
  conversations: Conversation[];
  isLoading: boolean;
  hasMore: boolean;
  nextCursor?: string;
  fetchConversations: () => Promise<void>;
  fetchMoreConversations: () => Promise<void>;
  startDirectConversation: (targetUserId: string) => Promise<string>;
  markConversationReadLocal: (conversationId: string) => void;
  receiveRealtimeMessage: (input: { messageId: string; conversationId: string; previewText: string; createdAtUtc: string; senderId: string; currentUserId: string; isActive: boolean }) => boolean;
  resetConversations: () => void;
}

export const useConversationStore = create<ConversationState>((set, get) => ({
  conversations: [],
  isLoading: false,
  hasMore: false,
  nextCursor: undefined,

  fetchConversations: async () => {
    const version = ++listVersion;
    const before = get().conversations;
    set({ isLoading: true });
    try {
      const res = await messagingService.getConversations({ pageSize: 25 });
      if (version !== listVersion) return;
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
        theme_asset_id: item.themeAssetId,
      }));
      const previous = new Map(before.map((item) => [item.id, item]));
      const latest = get().conversations;
      const changed = latest.filter((item) => previous.get(item.id)?.last_message_at !== item.last_message_at);
      const changedIds = new Set(changed.map((item) => item.id));
      const readUpdates = new Map(latest.filter((item) =>
        previous.get(item.id)?.unread_count !== item.unread_count
      ).map((item) => [item.id, item.unread_count]));
      set({
        conversations: [...changed, ...mapped.filter((item) => !changedIds.has(item.id)).map((item) => ({
          ...item, unread_count: readUpdates.get(item.id) ?? item.unread_count,
        }))],
        nextCursor: res.nextCursor,
        hasMore: res.hasMore,
        isLoading: false,
      });
    } catch (err) {
      if (version === listVersion) set({ isLoading: false });
      throw err;
    }
  },

  fetchMoreConversations: async () => {
    const version = listVersion;
    const { nextCursor, hasMore, isLoading } = get();
    if (!hasMore || isLoading || !nextCursor) return;
    set({ isLoading: true });
    try {
      const res = await messagingService.getConversations({ cursor: nextCursor, pageSize: 25 });
      if (version !== listVersion) return;
      const { conversations } = get();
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
          theme_asset_id: item.themeAssetId,
        }));
      set({
        conversations: [...conversations, ...mapped],
        nextCursor: res.nextCursor,
        hasMore: res.hasMore,
        isLoading: false,
      });
    } catch (err) {
      if (version === listVersion) set({ isLoading: false });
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
    if (!input.messageId || seenRealtimeMessageIds.has(input.messageId)) return false;
    seenRealtimeMessageIds.add(input.messageId);
    if (seenRealtimeMessageIds.size > 500) {
      const oldest = seenRealtimeMessageIds.values().next().value;
      if (oldest) seenRealtimeMessageIds.delete(oldest);
    }
    const existing = get().conversations.find((conversation) => conversation.id === input.conversationId);
    if (!existing) {
      void get().fetchConversations().catch(() => {});
      return true;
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
    return true;
  },

  resetConversations: () => {
    listVersion++;
    seenRealtimeMessageIds.clear();
    set({ conversations: [], isLoading: false, hasMore: false, nextCursor: undefined });
  },
}));
