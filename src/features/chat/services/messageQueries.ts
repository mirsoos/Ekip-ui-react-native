import { queryClient, queryKeys, sessionQueryKeys } from '@/src/services/queryClient';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import { messagingService } from './messagingService';
import type { Message } from '../types/chat.types';
import type { Conversation } from '@/src/types/database';

export const MESSAGE_PAGE_SIZE = 30;
export type ConversationMessagePage = Awaited<ReturnType<typeof messagingService.getConversationMessages>>;
export type MessagePageParams = { conversationId: string; cursor?: string; pageSize?: number; currentUserId: string };

export function conversationMessagePageOptions(userId: string, params: MessagePageParams) {
  const normalized = {
    conversationId: params.conversationId,
    cursor: params.cursor,
    pageSize: params.pageSize ?? MESSAGE_PAGE_SIZE,
    currentUserId: params.currentUserId,
  };
  return {
    queryKey: userId
      ? queryKeys.conversations.messages(userId, normalized)
      : ['disabled', 'conversationMessages', normalized] as const,
    queryFn: async () => {
      assertCurrentMessageSession(userId, params.currentUserId);
      const requestSessionId = sessionStorage.getCachedSession()?.sessionId;
      const page = await messagingService.getConversationMessages(normalized);
      if (!isCurrentMessageSession(userId, params.currentUserId, requestSessionId)) {
        throw new Error('Conversation message response belongs to a stale session.');
      }
      return page;
    },
    enabled: Boolean(userId && params.conversationId && params.currentUserId === userId),
  } as const;
}

function isCurrentMessageSession(userId: string, currentUserId: string, sessionId?: string): boolean {
  const session = sessionStorage.getCachedSession();
  return Boolean(userId && currentUserId === userId && session?.userId === userId && session.sessionId &&
    (!sessionId || session.sessionId === sessionId));
}

function assertCurrentMessageSession(userId: string, currentUserId: string): void {
  if (!isCurrentMessageSession(userId, currentUserId)) {
    throw new Error('Conversation messages require the active user session.');
  }
}

export function fetchConversationMessagePage(userId: string, params: MessagePageParams, force = false) {
  assertCurrentMessageSession(userId, params.currentUserId);
  const options = conversationMessagePageOptions(userId, params);
  const requestSessionId = sessionStorage.getCachedSession()?.sessionId;
  return queryClient.fetchQuery({ ...options, staleTime: force ? 0 : undefined }).then((page) => {
    if (!isCurrentMessageSession(userId, params.currentUserId, requestSessionId)) {
      void queryClient.removeQueries({ queryKey: options.queryKey, exact: true });
      throw new Error('Conversation message result belongs to a stale session.');
    }
    return page;
  });
}

function messagePagePrefix(userId: string, conversationId: string) {
  return [...sessionQueryKeys.root(userId), 'conversations', conversationId, 'messages'] as const;
}

export function patchConversationMessagePages(
  userId: string,
  conversationId: string,
  update: (message: Message) => Message
): void {
  if (!userId || !conversationId) return;
  for (const [key, page] of queryClient.getQueriesData<ConversationMessagePage>({ queryKey: messagePagePrefix(userId, conversationId) })) {
    if (!page) continue;
    queryClient.setQueryData<ConversationMessagePage>(key, {
      ...page,
      items: page.items.map(update),
    });
  }
}

export function removeMessageFromPages(userId: string, conversationId: string, messageId: string): void {
  if (!userId || !conversationId) return;
  for (const [key, page] of queryClient.getQueriesData<ConversationMessagePage>({ queryKey: messagePagePrefix(userId, conversationId) })) {
    if (!page?.items.some((item) => item.id === messageId)) continue;
    queryClient.setQueryData<ConversationMessagePage>(key, {
      ...page,
      items: page.items.filter((item) => item.id !== messageId),
    });
  }
}

export function cacheSentMessage(userId: string, message: Message): boolean {
  if (!userId || !message.conversationId) return false;
  const prefix = messagePagePrefix(userId, message.conversationId);
  const firstPage = queryClient.getQueriesData<ConversationMessagePage>({ queryKey: prefix })
    .find(([key]) => {
      const params = key.at(-1);
      return typeof params === 'object' && params !== null && 'cursor' in params &&
        (params as { cursor?: string | null }).cursor == null;
    });
  if (!firstPage?.[1]) return false;
  const [key, page] = firstPage;
  queryClient.setQueryData<ConversationMessagePage>(key, {
    ...page,
    items: [...page.items.filter((item) => item.id !== message.id), message],
  });
  return true;
}

export type CachedMessageEntry = {
  key: readonly unknown[];
  index: number;
  message: Message;
};

export function captureCachedMessage(userId: string, conversationId: string, messageId: string): CachedMessageEntry[] {
  if (!userId || !conversationId) return [];
  const entries: CachedMessageEntry[] = [];
  for (const [key, page] of queryClient.getQueriesData<ConversationMessagePage>({ queryKey: messagePagePrefix(userId, conversationId) })) {
    const index = page?.items.findIndex((message) => message.id === messageId) ?? -1;
    if (page && index >= 0) entries.push({ key, index, message: page.items[index] });
  }
  return entries;
}

export function restoreCachedMessage(entries: CachedMessageEntry[], messageId: string): void {
  for (const entry of entries) {
    queryClient.setQueryData<ConversationMessagePage>(entry.key, (page) => {
      if (!page) return page;
      const items = [...page.items];
      const index = items.findIndex((message) => message.id === messageId);
      if (index >= 0) items[index] = entry.message;
      else items.splice(Math.min(entry.index, items.length), 0, entry.message);
      return { ...page, items };
    });
  }
}

const messageMutationLocks = new Set<string>();
const conversationSendQueues = new Map<string, Promise<void>>();

export function serializeConversationSend(userId: string, conversationId: string, send: () => Promise<void>): Promise<void> {
  const queueKey = `${userId}:${conversationId}`;
  const previous = conversationSendQueues.get(queueKey) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(send);
  conversationSendQueues.set(queueKey, current);
  const cleanup = () => {
    if (conversationSendQueues.get(queueKey) === current) conversationSendQueues.delete(queueKey);
  };
  void current.then(cleanup, cleanup);
  return current;
}

export function acquireMessageMutationLock(key: string): boolean {
  if (messageMutationLocks.has(key)) return false;
  messageMutationLocks.add(key);
  return true;
}
export function releaseMessageMutationLock(key: string): void {
  messageMutationLocks.delete(key);
}

export async function setConversationThemeCached(
  userId: string,
  conversationId: string,
  themeAssetId: string | null
): Promise<boolean> {
  const session = sessionStorage.getCachedSession();
  if (!userId || session?.userId !== userId || !session.sessionId) return false;
  const requestSessionId = session.sessionId;
  const key = `${userId}:${conversationId}:theme`;
  if (!acquireMessageMutationLock(key)) return false;
  try {
    const success = await messagingService.setConversationTheme({ conversationId, themeAssetId });
    const currentSession = sessionStorage.getCachedSession();
    if (!success || currentSession?.userId !== userId || currentSession.sessionId !== requestSessionId) return false;
    const prefix = [...queryKeys.conversations.all(userId), 'list'] as const;
    let ekipId: string | null = null;
    const summaryKey = [...queryKeys.conversations.all(userId), 'summary', conversationId] as const;
    const summary = queryClient.getQueryData<Conversation>(summaryKey);
    ekipId = summary?.group_id ?? null;
    for (const [queryKey, page] of queryClient.getQueriesData<{ items: { id: string; theme_asset_id: string | null; group_id?: string | null }[] }>({ queryKey: prefix })) {
      if (!page) continue;
      const target = page.items.find((item) => item.id === conversationId);
      ekipId ??= target?.group_id ?? null;
      queryClient.setQueryData(queryKey, {
        ...page,
        items: page.items.map((item) => item.id === conversationId ? { ...item, theme_asset_id: themeAssetId } : item),
      });
    }
    if (!ekipId) {
      const ekipCached = queryClient.getQueriesData<{ id: string; ekipId: string | null }>({
        queryKey: [...sessionQueryKeys.root(userId), 'conversations', 'ekip'],
      }).find(([, conversation]) => conversation?.id === conversationId)?.[1];
      ekipId = ekipCached?.ekipId ?? null;
    }
    queryClient.setQueryData<{ theme_asset_id: string | null }>(summaryKey, (summary) => summary ? { ...summary, theme_asset_id: themeAssetId } : summary);
    if (ekipId) {
      const ekipKey = queryKeys.conversations.ekip(userId, ekipId);
      queryClient.setQueryData<{ themeAssetId: string | null; id: string; ekipId: string | null }>(ekipKey, (conversation) =>
        conversation ? { ...conversation, themeAssetId } : conversation
      );
    }
    return true;
  } finally {
    releaseMessageMutationLock(key);
  }
}
