import { useQueries, useQuery } from '@tanstack/react-query';
import { queryClient, queryKeys } from '@/src/services/queryClient';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import { notificationService } from './notificationService';
import type { Notification } from '@/src/types/database';

export const NOTIFICATION_PAGE_SIZE = 20;

export type NotificationPage = Awaited<ReturnType<typeof notificationService.getNotifications>>;
export type NotificationPageParams = {
  unreadOnly?: boolean;
  cursor?: string;
  pageSize?: number;
};

async function forActiveSession<T>(userId: string, operation: () => Promise<T>): Promise<T> {
  const session = sessionStorage.getCachedSession();
  if (!userId || session?.userId !== userId || !session.sessionId) {
    throw new Error('Notification query requires the active user session.');
  }
  const sessionId = session.sessionId;
  const result = await operation();
  const current = sessionStorage.getCachedSession();
  if (current?.userId !== userId || current.sessionId !== sessionId) {
    throw new Error('Notification response belongs to a stale session.');
  }
  return result;
}

export function notificationPageOptions(userId: string, params: NotificationPageParams = {}, enabled = true) {
  const normalized = {
    unreadOnly: params.unreadOnly ?? false,
    cursor: params.cursor,
    pageSize: params.pageSize ?? NOTIFICATION_PAGE_SIZE,
  };
  const queryKey = userId
    ? queryKeys.notifications.list(userId, normalized)
    : ['disabled', 'notifications', 'list', normalized] as const;
  return {
    queryKey,
    queryFn: () => forActiveSession(userId, () => notificationService.getNotifications(normalized)),
    enabled: Boolean(userId) && enabled,
  } as const;
}

export function notificationUnreadCountOptions(userId: string) {
  return {
    queryKey: userId ? queryKeys.notifications.unreadCount(userId) : ['disabled', 'notifications', 'unreadCount'] as const,
    queryFn: () => forActiveSession(userId, () => notificationService.getUnreadCount()),
    enabled: Boolean(userId),
  } as const;
}

export function useNotificationPages(userId: string, cursors: (string | undefined)[], enabled = true) {
  return useQueries({
    queries: cursors.map((cursor) => notificationPageOptions(userId, { cursor }, enabled)),
  });
}

export function useUnreadNotificationCount(userId: string) {
  return useQuery(notificationUnreadCountOptions(userId));
}

export function insertRealtimeNotification(userId: string, notification: Notification): boolean {
  if (!userId) return false;
  const realtimeKey = `${userId}:${notification.id}`;
  if (recentRealtimeIds.has(realtimeKey)) return false;
  const listPrefix = [...queryKeys.notifications.all(userId), 'list'] as const;
  const cachedPages = queryClient.getQueriesData<NotificationPage>({ queryKey: listPrefix });
  if (cachedPages.some(([, page]) => page?.items.some((item) => item.id === notification.id))) return false;
  recentRealtimeIds.add(realtimeKey);
  if (recentRealtimeIds.size > 500) {
    const oldest = recentRealtimeIds.values().next().value;
    if (oldest) recentRealtimeIds.delete(oldest);
  }

  let insertedIntoFirstPage = false;
  for (const [key, page] of cachedPages) {
    if (!page) continue;
    const params = key.at(-1);
    const isFirstPage = typeof params === 'object' && params !== null && 'cursor' in params &&
      (params as { cursor?: string | null }).cursor == null;
    if (!isFirstPage) continue;
    insertedIntoFirstPage = true;
    queryClient.setQueryData<NotificationPage>(key, {
      ...page,
      items: [notification, ...page.items.filter((item) => item.id !== notification.id)].slice(0, page.items.length || NOTIFICATION_PAGE_SIZE),
    });
  }

  const countKey = queryKeys.notifications.unreadCount(userId);
  const count = queryClient.getQueryData<number>(countKey);
  if (count === undefined) {
    void queryClient.invalidateQueries({ queryKey: countKey, exact: true });
  } else {
    queryClient.setQueryData(countKey, count + 1);
  }

  if (!insertedIntoFirstPage) {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.notifications.list(userId, { pageSize: NOTIFICATION_PAGE_SIZE }),
      exact: true,
      refetchType: 'active',
    });
  }
  return true;
}

export function addLocalNotification(userId: string, input: Omit<Notification, 'id' | 'user_id' | 'created_at' | 'is_read'>): void {
  if (!userId) return;
  const key = queryKeys.notifications.list(userId, { pageSize: NOTIFICATION_PAGE_SIZE });
  const existing = queryClient.getQueryData<NotificationPage>(key);
  const notification: Notification = {
    ...input,
    id: `local-${Date.now()}`,
    user_id: userId,
    is_read: false,
    created_at: new Date().toISOString(),
  };
  queryClient.setQueryData<NotificationPage>(key, {
    ...(existing ?? { nextCursor: undefined, hasMore: false }),
    items: [notification, ...(existing?.items ?? [])].slice(0, existing?.items.length || NOTIFICATION_PAGE_SIZE),
  });
  const countKey = queryKeys.notifications.unreadCount(userId);
  const count = queryClient.getQueryData<number>(countKey);
  if (count !== undefined) queryClient.setQueryData(countKey, count + 1);
  else void queryClient.invalidateQueries({ queryKey: countKey, exact: true });
}

const recentRealtimeIds = new Set<string>();
