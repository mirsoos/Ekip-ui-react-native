import { useCallback, useRef, useState } from 'react';
import { spacing } from './theme/spacing';
import { queryClient, queryKeys } from '../services/queryClient';
import { useAuthStore } from '../store/authStore';

export const pullThreshold = spacing.huge + spacing.lg;

export function usePullToRefresh(scope: string, reload: () => Promise<unknown>) {
  const userId = useAuthStore(s => s.me.id);
  const pending = useRef(new Set<string>());
  const [refreshingScope, setRefreshingScope] = useState<string | null>(null);

  const onRefresh = useCallback(async () => {
    if (pending.current.has(scope)) return;
    pending.current.add(scope);
    setRefreshingScope(scope);
    try {
      await Promise.allSettled([
        reload(),
        userId && queryClient.refetchQueries({
          queryKey: queryKeys.notifications.unreadCount(userId),
          exact: true,
          type: 'active',
        }),
      ]);
    } finally {
      pending.current.delete(scope);
      setRefreshingScope(current => current === scope ? null : current);
    }
  }, [reload, scope, userId]);

  return { refreshing: refreshingScope === scope, onRefresh };
}
