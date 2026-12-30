import { useCallback } from 'react';
import { useMutation } from '@tanstack/react-query';
import { queryClient, queryKeys } from '@/src/services/queryClient';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import { notificationService } from './notificationService';
import type { NotificationPage } from './notificationQueries';

type ReadSnapshot = {
  pages: [readonly unknown[], NotificationPage | undefined][];
  decrementedUnread: boolean;
};

const operationQueues = new Map<string, Promise<unknown>>();
const readTasks = new Map<string, Promise<void>>();
const markAllTasks = new Map<string, Promise<number>>();

function serializeForUser<T>(userId: string, operation: () => Promise<T>): Promise<T> {
  const previous = operationQueues.get(userId) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(operation);
  operationQueues.set(userId, current);
  const cleanup = () => {
    if (operationQueues.get(userId) === current) operationQueues.delete(userId);
  };
  void current.then(cleanup, cleanup);
  return current;
}

function notificationListPrefix(userId: string) {
  return [...queryKeys.notifications.all(userId), 'list'] as const;
}

export function useNotificationMutations(userId: string) {
  const sessionId = sessionStorage.getCachedSession()?.userId === userId
    ? sessionStorage.getCachedSession()?.sessionId
    : undefined;
  const isCurrentSession = useCallback((expectedSessionId = sessionId) => {
    const current = sessionStorage.getCachedSession();
    return Boolean(userId && expectedSessionId && current?.userId === userId && current.sessionId === expectedSessionId);
  }, [sessionId, userId]);
  const mutationRootKey = userId ? queryKeys.notifications.all(userId) : ['disabled', 'notifications'] as const;
  const markOneMutation = useMutation({
    mutationKey: [...mutationRootKey, 'mark-read'],
    mutationFn: async (input: { notificationId: string; sessionId?: string }) => {
      if (!isCurrentSession(input.sessionId)) throw new Error('Notification action belongs to a stale session.');
      const requestSessionId = input.sessionId;
      const success = await notificationService.markAsRead(input.notificationId);
      if (!isCurrentSession(requestSessionId)) throw new Error('Notification response belongs to a stale session.');
      if (!success) throw new Error('Notification read action was not accepted.');
      return requestSessionId;
    },
    onMutate: async ({ notificationId, sessionId: requestSessionId }): Promise<ReadSnapshot> => {
      if (!isCurrentSession(requestSessionId)) throw new Error('Notification action belongs to a stale session.');
      await queryClient.cancelQueries({ queryKey: queryKeys.notifications.all(userId) });
      if (!isCurrentSession(requestSessionId)) throw new Error('Notification action belongs to a stale session.');
      const pages = queryClient.getQueriesData<NotificationPage>({ queryKey: notificationListPrefix(userId) });
      let decrementedUnread = false;
      for (const [key, page] of pages) {
        if (!page?.items.some((item) => item.id === notificationId && !item.is_read)) continue;
        decrementedUnread = true;
        queryClient.setQueryData<NotificationPage>(key, {
          ...page,
          items: page.items.map((item) => item.id === notificationId ? { ...item, is_read: true } : item),
        });
      }
      if (decrementedUnread) {
        const countKey = queryKeys.notifications.unreadCount(userId);
        queryClient.setQueryData<number>(countKey, (count) => count === undefined ? count : Math.max(0, count - 1));
      }
      return { pages, decrementedUnread };
    },
    onError: (_error, input, snapshot) => {
      if (!isCurrentSession(input.sessionId)) return;
      const { notificationId } = input;
      if (!snapshot) return;
      for (const [key, page] of snapshot.pages) {
        const wasUnread = page?.items.some((item) => item.id === notificationId && !item.is_read);
        if (!page || !wasUnread) continue;
        queryClient.setQueryData<NotificationPage>(key, {
          ...(queryClient.getQueryData<NotificationPage>(key) ?? page),
          items: (queryClient.getQueryData<NotificationPage>(key)?.items ?? page.items).map((item) =>
            item.id === notificationId ? { ...item, is_read: false } : item
          ),
        });
      }
      if (snapshot.decrementedUnread) {
        const countKey = queryKeys.notifications.unreadCount(userId);
        queryClient.setQueryData<number>(countKey, (count) => count === undefined ? count : count + 1);
      }
    },
    onSettled: async (_data, _error, input) => {
      if (!isCurrentSession(input.sessionId)) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: notificationListPrefix(userId), refetchType: 'active' }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications.unreadCount(userId), exact: true }),
      ]);
    },
  });

  const markAllMutation = useMutation({
    mutationKey: [...mutationRootKey, 'mark-all-read'],
    mutationFn: async (input: { sessionId?: string }) => {
      if (!isCurrentSession(input.sessionId)) throw new Error('Notification action belongs to a stale session.');
      const markedCount = await notificationService.markAllAsRead();
      if (!isCurrentSession(input.sessionId)) throw new Error('Notification response belongs to a stale session.');
      return { markedCount, sessionId: input.sessionId };
    },
    onSuccess: ({ markedCount, sessionId: requestSessionId }) => {
      if (!isCurrentSession(requestSessionId)) return;
      const countKey = queryKeys.notifications.unreadCount(userId);
      queryClient.setQueryData<number>(countKey, (count) => count === undefined ? count : Math.max(0, count - markedCount));
    },
    onSettled: async (_data, _error, input) => {
      if (!isCurrentSession(input.sessionId)) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: notificationListPrefix(userId), refetchType: 'active' }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications.unreadCount(userId), exact: true }),
      ]);
    },
  });

  const markAsRead = useCallback((notificationId: string): Promise<void> => {
    if (!userId || !notificationId || !isCurrentSession()) return Promise.resolve();
    const requestSessionId = sessionId;
    const taskKey = `${userId}:${notificationId}`;
    const existing = readTasks.get(taskKey);
    if (existing) return existing;
    const task = serializeForUser(userId, async () => {
      if (!isCurrentSession(requestSessionId)) return;
      const pages = queryClient.getQueriesData<NotificationPage>({ queryKey: notificationListPrefix(userId) });
      if (!pages.some(([, page]) => page?.items.some((item) => item.id === notificationId && !item.is_read))) return;
      await markOneMutation.mutateAsync({ notificationId, sessionId: requestSessionId });
    });
    readTasks.set(taskKey, task);
    const cleanup = () => { if (readTasks.get(taskKey) === task) readTasks.delete(taskKey); };
    void task.then(cleanup, cleanup);
    return task;
  }, [isCurrentSession, markOneMutation, userId, sessionId]);

  const markAllAsRead = useCallback(() => {
    if (!userId || !isCurrentSession()) return Promise.resolve(0);
    const requestSessionId = sessionId;
    const existing = markAllTasks.get(userId);
    if (existing) return existing;
    const task = serializeForUser(userId, () => isCurrentSession(requestSessionId)
      ? markAllMutation.mutateAsync({ sessionId: requestSessionId }).then((result) => result.markedCount)
      : Promise.resolve(0));
    markAllTasks.set(userId, task);
    const cleanup = () => { if (markAllTasks.get(userId) === task) markAllTasks.delete(userId); };
    void task.then(cleanup, cleanup);
    return task;
  }, [isCurrentSession, markAllMutation, userId, sessionId]);

  return { markAsRead, markAllAsRead, isMarkingRead: markOneMutation.isPending || markAllMutation.isPending };
}
