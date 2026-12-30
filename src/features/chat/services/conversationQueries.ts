import { useQueries, useQuery } from '@tanstack/react-query';
import { queryClient, queryKeys } from '@/src/services/queryClient';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import { messagingService, type ConversationSummary } from './messagingService';
import type { Conversation } from '@/src/types/database';
import { ekipService } from '@/src/features/ekip/services/ekipService';

export const CONVERSATION_PAGE_SIZE = 25;

const listGenerations = new Map<string, number>();
const listGenerationListeners = new Map<string, Set<() => void>>();

export function getConversationListGeneration(userId: string): number {
  return userId ? listGenerations.get(userId) ?? 0 : 0;
}

export function subscribeConversationListGeneration(userId: string, listener: () => void): () => void {
  if (!userId) return () => {};
  const listeners = listGenerationListeners.get(userId) ?? new Set<() => void>();
  listeners.add(listener);
  listGenerationListeners.set(userId, listeners);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) listGenerationListeners.delete(userId);
  };
}

function advanceConversationListGeneration(userId: string): void {
  if (!userId) return;
  listGenerations.set(userId, getConversationListGeneration(userId) + 1);
  listGenerationListeners.get(userId)?.forEach((listener) => listener());
}

async function getConversationsForSession(userId: string, params: { cursor?: string; pageSize?: number }) {
  const session = sessionStorage.getCachedSession();
  if (!userId || session?.userId !== userId || !session.sessionId) {
    throw new Error('Conversation query requires the active user session.');
  }
  const sessionId = session.sessionId;
  const response = await messagingService.getConversations(params);
  const current = sessionStorage.getCachedSession();
  if (current?.userId !== userId || current.sessionId !== sessionId) {
    throw new Error('Conversation response belongs to a stale session.');
  }
  return response;
}

export type ConversationPage = {
  items: Conversation[];
  nextCursor?: string;
  hasMore: boolean;
};

export function mapConversationSummary(item: ConversationSummary): Conversation {
  return {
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
  };
}

export function conversationPageOptions(userId: string, params: { cursor?: string; pageSize?: number } = {}) {
  const normalized = {
    cursor: params.cursor,
    pageSize: params.pageSize ?? CONVERSATION_PAGE_SIZE,
  };
  const queryKey = userId
    ? queryKeys.conversations.list(userId, normalized)
    : ['disabled', 'conversations', 'list', normalized] as const;
  return {
    queryKey,
    queryFn: async () => {
      const response = await getConversationsForSession(userId, normalized);
      return {
        items: response.items.map(mapConversationSummary),
        nextCursor: response.nextCursor,
        hasMore: response.hasMore,
      } satisfies ConversationPage;
    },
    enabled: Boolean(userId),
  } as const;
}

export function useConversationPages(userId: string, cursors: (string | undefined)[], pageSize = CONVERSATION_PAGE_SIZE) {
  return useQueries({
    queries: cursors.map((cursor) => conversationPageOptions(userId, { cursor, pageSize })),
  });
}

export function useConversationSummary(userId: string, conversationId?: string) {
  return useQuery({
    ...conversationPageOptions(userId, { pageSize: CONVERSATION_PAGE_SIZE }),
    queryKey: userId
      ? [...queryKeys.conversations.all(userId), 'summary', conversationId]
      : ['disabled', 'conversations', 'summary', conversationId],
    queryFn: async () => {
      if (!conversationId) return undefined;
      const pages = queryClient.getQueriesData<ConversationPage>({ queryKey: conversationListPrefix(userId) });
      const cached = pages.flatMap(([, page]) => page?.items ?? []).find((item) => item.id === conversationId);
      if (cached) return cached;
      const page = await conversationPageOptions(userId, { pageSize: CONVERSATION_PAGE_SIZE }).queryFn();
      return page.items.find((item) => item.id === conversationId);
    },
    enabled: Boolean(userId && conversationId),
  });
}

function conversationListPrefix(userId: string) {
  return [...queryKeys.conversations.all(userId), 'list'] as const;
}

function isConversationFirstPageKey(key: readonly unknown[], userId: string): boolean {
  const expected = conversationListPrefix(userId);
  if (key.length !== expected.length + 1 || !expected.every((part, index) => part === key[index])) return false;
  const params = key.at(-1);
  return typeof params === 'object' && params !== null &&
    (params as { cursor?: string | null; pageSize?: number }).cursor == null &&
    (params as { pageSize?: number }).pageSize === CONVERSATION_PAGE_SIZE;
}

function conversationSummaryKey(userId: string, conversationId: string) {
  return [...queryKeys.conversations.all(userId), 'summary', conversationId] as const;
}

export function markConversationReadInCache(userId: string, conversationId: string): void {
  if (!userId || !conversationId) return;
  for (const [key, page] of queryClient.getQueriesData<ConversationPage>({ queryKey: conversationListPrefix(userId) })) {
    if (!page?.items.some((item) => item.id === conversationId && item.unread_count > 0)) continue;
    queryClient.setQueryData<ConversationPage>(key, {
      ...page,
      items: page.items.map((item) => item.id === conversationId ? { ...item, unread_count: 0 } : item),
    });
  }
  const summaryKey = conversationSummaryKey(userId, conversationId);
  queryClient.setQueryData<Conversation>(summaryKey, (summary) => summary ? { ...summary, unread_count: 0 } : summary);
}

export type ConversationUnreadSnapshot = {
  pages: { key: readonly unknown[]; unreadCount: number }[];
  summaryUnreadCount?: number;
};

export function captureConversationUnreadCount(userId: string, conversationId: string): ConversationUnreadSnapshot {
  const pages = queryClient.getQueriesData<ConversationPage>({ queryKey: conversationListPrefix(userId) });
  const entries = pages.flatMap(([key, page]) => {
    const item = page?.items.find((conversation) => conversation.id === conversationId);
    return item ? [{ key, unreadCount: item.unread_count }] : [];
  });
  return {
    pages: entries,
    summaryUnreadCount: queryClient.getQueryData<Conversation>(conversationSummaryKey(userId, conversationId))?.unread_count,
  };
}

export function restoreConversationUnreadCount(
  userId: string,
  conversationId: string,
  snapshot: ConversationUnreadSnapshot
): void {
  for (const entry of snapshot.pages) {
    queryClient.setQueryData<ConversationPage>(entry.key, (page) => page ? {
      ...page,
      items: page.items.map((item) => item.id === conversationId ? { ...item, unread_count: entry.unreadCount } : item),
    } : page);
  }
  if (snapshot.summaryUnreadCount !== undefined) {
    queryClient.setQueryData<Conversation>(conversationSummaryKey(userId, conversationId), (summary) =>
      summary ? { ...summary, unread_count: snapshot.summaryUnreadCount! } : summary
    );
  }
}

const seenRealtimeMessageIds = new Set<string>();

export function rememberSentMessageId(userId: string, messageId: string): void {
  if (!userId || !messageId) return;
  const key = `${userId}:${messageId}`;
  if (seenRealtimeMessageIds.has(key)) return;
  seenRealtimeMessageIds.add(key);
  if (seenRealtimeMessageIds.size > 500) {
    const oldest = seenRealtimeMessageIds.values().next().value;
    if (oldest) seenRealtimeMessageIds.delete(oldest);
  }
}

export function receiveRealtimeConversationMessage(input: {
  messageId: string;
  conversationId: string;
  previewText: string;
  createdAtUtc: string;
  senderId: string;
  currentUserId: string;
  isActive: boolean;
}): boolean {
  const realtimeKey = `${input.currentUserId}:${input.messageId}`;
  if (!input.messageId || seenRealtimeMessageIds.has(realtimeKey)) return false;
  rememberSentMessageId(input.currentUserId, input.messageId);

  const userId = input.currentUserId;
  if (!userId) return false;
  const prefix = conversationListPrefix(userId);
  const pages = queryClient.getQueriesData<ConversationPage>({ queryKey: prefix });
  const foundItem = pages.flatMap(([, page]) => page?.items ?? []).find((item) => item.id === input.conversationId);
  const firstPageKey = queryKeys.conversations.list(userId, { pageSize: CONVERSATION_PAGE_SIZE });
  if (!foundItem) {
    advanceConversationListGeneration(userId);
    discardConversationCursorPages(userId);
    void queryClient.invalidateQueries({ queryKey: firstPageKey, exact: true, refetchType: 'active' });
    void queryClient.invalidateQueries({ queryKey: conversationSummaryKey(userId, input.conversationId), exact: true, refetchType: 'active' });
    return true;
  }

  const shouldCountUnread = input.senderId !== userId && !input.isActive;
  const cachedSummary = foundItem ? {
    ...foundItem,
    last_message: input.previewText,
    last_message_at: input.createdAtUtc,
    unread_count: input.isActive ? 0 : foundItem.unread_count + (shouldCountUnread ? 1 : 0),
  } : undefined;
  const firstPage = queryClient.getQueryData<ConversationPage>(firstPageKey);
  for (const [key, page] of pages) {
    if (!page?.items.some((item) => item.id === input.conversationId)) continue;
    const updatedItems = page.items.map((item) => item.id !== input.conversationId ? item : {
      ...item,
      last_message: input.previewText,
      last_message_at: input.createdAtUtc,
      unread_count: input.isActive ? 0 : item.unread_count + (shouldCountUnread ? 1 : 0),
    }).sort((a, b) => Date.parse(b.last_message_at ?? '') - Date.parse(a.last_message_at ?? ''));
    if (isConversationFirstPageKey(key, userId)) {
      queryClient.setQueryData<ConversationPage>(key, { ...page, items: updatedItems });
    } else {
      queryClient.setQueryData<ConversationPage>(key, {
        ...page,
        items: page.items.filter((item) => item.id !== input.conversationId),
      });
    }
  }
  if (cachedSummary) {
    const firstHasConversation = firstPage?.items.some((item) => item.id === input.conversationId);
    if (firstPage && !firstHasConversation) {
      queryClient.setQueryData<ConversationPage>(firstPageKey, {
        ...firstPage,
        items: [cachedSummary, ...firstPage.items].slice(0, CONVERSATION_PAGE_SIZE),
      });
    }
    queryClient.setQueryData(conversationSummaryKey(userId, input.conversationId), cachedSummary);
  }
  else void queryClient.invalidateQueries({ queryKey: conversationSummaryKey(userId, input.conversationId), exact: true, refetchType: 'active' });
  advanceConversationListGeneration(userId);
  discardConversationCursorPages(userId);
  return true;
}

export function discardConversationCursorPages(userId: string): void {
  if (!userId) return;
  queryClient.removeQueries({
    queryKey: conversationListPrefix(userId),
    predicate: (query) => {
      const params = query.queryKey.at(-1);
      return typeof params === 'object' && params !== null && 'cursor' in params &&
        (params as { cursor?: string | null }).cursor != null;
    },
  });
}

export function resetConversationListPagination(userId: string): void {
  if (!userId) return;
  advanceConversationListGeneration(userId);
  discardConversationCursorPages(userId);
  void queryClient.invalidateQueries({
    queryKey: queryKeys.conversations.list(userId, { pageSize: CONVERSATION_PAGE_SIZE }),
    exact: true,
    refetchType: 'active',
  });
}

export function invalidateConversationList(userId: string): Promise<void> {
  if (!userId) return Promise.resolve();
  advanceConversationListGeneration(userId);
  discardConversationCursorPages(userId);
  return queryClient.invalidateQueries({
    queryKey: queryKeys.conversations.list(userId, { pageSize: CONVERSATION_PAGE_SIZE }),
    exact: true,
    refetchType: 'active',
  }).then(() => undefined);
}

export function totalConversationUnread(userId: string): number {
  if (!userId) return 0;
  const pages = queryClient.getQueriesData<ConversationPage>({ queryKey: conversationListPrefix(userId) });
  const unique = new Map<string, Conversation>();
  pages.forEach(([, page]) => page?.items.forEach((item) => unique.set(item.id, item)));
  return [...unique.values()].reduce((total, item) => total + item.unread_count, 0);
}

export function getEkipConversationCached(userId: string, ekipId: string) {
  const initialSession = sessionStorage.getCachedSession();
  if (!userId || !ekipId || initialSession?.userId !== userId || !initialSession.sessionId) {
    return Promise.reject(new Error('Ekip conversation requires the active user session.'));
  }
  const queryKey = queryKeys.conversations.ekip(userId, ekipId);
  return queryClient.fetchQuery({
    queryKey,
    queryFn: async () => {
      if (sessionStorage.getCachedSession()?.userId !== userId || sessionStorage.getCachedSession()?.sessionId !== initialSession.sessionId) {
        throw new Error('Ekip conversation request belongs to a stale session.');
      }
      const result = await ekipService.getEkipConversation(ekipId);
      if (sessionStorage.getCachedSession()?.userId !== userId || sessionStorage.getCachedSession()?.sessionId !== initialSession.sessionId) {
        throw new Error('Ekip conversation response belongs to a stale session.');
      }
      return result;
    },
  }).then((conversation) => {
    if (sessionStorage.getCachedSession()?.userId !== userId || sessionStorage.getCachedSession()?.sessionId !== initialSession.sessionId) {
      void queryClient.removeQueries({ queryKey, exact: true });
      throw new Error('Ekip conversation result belongs to a stale session.');
    }
    const mapped: Conversation = {
      id: conversation.id,
      type: conversation.type,
      title: conversation.title,
      avatar_url: conversation.avatarUrl,
      group_id: conversation.ekipId,
      user_id: null,
      user: null,
      last_message: conversation.lastMessage,
      last_message_at: conversation.lastMessageAt,
      unread_count: conversation.unreadCount,
      theme_asset_id: conversation.themeAssetId,
    };
    queryClient.setQueryData(conversationSummaryKey(userId, conversation.id), mapped);
    let updatedExistingPage = false;
    for (const [pageKey, page] of queryClient.getQueriesData<ConversationPage>({ queryKey: conversationListPrefix(userId) })) {
      if (!page?.items.some((item) => item.id === conversation.id)) continue;
      updatedExistingPage = true;
      queryClient.setQueryData<ConversationPage>(pageKey, {
        ...page,
        items: page.items.map((item) => item.id === conversation.id ? mapped : item),
      });
    }
    if (!updatedExistingPage) {
      resetConversationListPagination(userId);
    }
    return conversation;
  });
}

export function patchConversationPreview(
  userId: string,
  conversationId: string,
  previewText: string | null,
  createdAtUtc?: string,
  expectedCurrentPreview?: string
): void {
  if (!userId || !conversationId) return;
  const patch = (conversation: Conversation): Conversation => {
    if (expectedCurrentPreview !== undefined && conversation.last_message !== expectedCurrentPreview) return conversation;
    return {
      ...conversation,
      last_message: previewText,
      last_message_at: createdAtUtc ?? conversation.last_message_at,
    };
  };
  for (const [key, page] of queryClient.getQueriesData<ConversationPage>({ queryKey: conversationListPrefix(userId) })) {
    if (!page?.items.some((item) => item.id === conversationId)) continue;
    queryClient.setQueryData<ConversationPage>(key, {
      ...page,
      items: page.items.map((item) => item.id === conversationId ? patch(item) : item),
    });
  }
  queryClient.setQueryData<Conversation>(conversationSummaryKey(userId, conversationId), (summary) => summary ? patch(summary) : summary);
}

export async function invalidateConversationSummaryAndList(userId: string, conversationId: string): Promise<void> {
  if (!userId || !conversationId) return;
  advanceConversationListGeneration(userId);
  discardConversationCursorPages(userId);
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: queryKeys.conversations.list(userId, { pageSize: CONVERSATION_PAGE_SIZE }),
      exact: true,
      refetchType: 'active',
    }),
    queryClient.invalidateQueries({ queryKey: conversationSummaryKey(userId, conversationId), exact: true, refetchType: 'active' }),
  ]);
}
