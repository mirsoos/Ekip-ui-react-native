import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

const userSessionKey = (userId: string) => {
  if (!userId.trim()) throw new Error('A non-empty userId is required for session query keys.');
  return ['session', userId] as const;
};

export function sessionRpcKey(
  userId: string,
  service: string,
  rpc: string,
  params?: Record<string, unknown>,
) {
  return [...userSessionKey(userId), service, rpc, params ?? {}] as const;
}

export const sessionQueryKeys = {
  root: (userId?: string) => userId ? userSessionKey(userId) : ['session'] as const,
};

export const queryKeys = {
  notifications: {
    all: (userId: string) => [...userSessionKey(userId), 'notifications'] as const,
    list: (userId: string, params: { unreadOnly?: boolean; cursor?: string; pageSize?: number }) =>
      [...userSessionKey(userId), 'notifications', 'list', {
        unreadOnly: params.unreadOnly ?? false,
        cursor: params.cursor ?? null,
        pageSize: params.pageSize ?? 20,
      }] as const,
    unreadCount: (userId: string) =>
      [...userSessionKey(userId), 'notifications', 'unreadCount'] as const,
  },
  conversations: {
    all: (userId: string) => [...userSessionKey(userId), 'conversations'] as const,
    list: (userId: string, params: { cursor?: string; pageSize?: number }) =>
      [...userSessionKey(userId), 'conversations', 'list', {
        cursor: params.cursor ?? null,
        pageSize: params.pageSize ?? 25,
      }] as const,
    messages: (userId: string, params: { conversationId: string; cursor?: string; pageSize?: number }) =>
      [...userSessionKey(userId), 'conversations', params.conversationId, 'messages', {
        cursor: params.cursor ?? null,
        pageSize: params.pageSize ?? 30,
      }] as const,
    ekip: (userId: string, ekipId: string) =>
      [...userSessionKey(userId), 'conversations', 'ekip', ekipId] as const,
  },
};

export async function clearSessionQueryCache(userId?: string): Promise<void> {
  const queryKey = sessionQueryKeys.root(userId);
  await queryClient.cancelQueries({ queryKey });
  queryClient.removeQueries({ queryKey });
}
