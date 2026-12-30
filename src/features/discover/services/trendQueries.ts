import { useQueries } from '@tanstack/react-query';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import { trendQueryKeys, trendService } from './trendService';

export const DISCOVER_TREND_LIMIT = 6;

async function forActiveSession<T>(userId: string, operation: () => Promise<T>): Promise<T> {
  const session = sessionStorage.getCachedSession();
  if (!userId || !session?.sessionId || session.userId !== userId) {
    throw new Error('The active session changed before city trends loaded.');
  }
  const stamp = { userId: session.userId, sessionId: session.sessionId };
  const result = await operation();
  const current = sessionStorage.getCachedSession();
  if (current?.userId !== stamp.userId || current.sessionId !== stamp.sessionId) {
    throw new Error('The active session changed before city trends loaded.');
  }
  return result;
}

export function cityTrendOptions(userId: string, cityId: string, limit = DISCOVER_TREND_LIMIT) {
  return {
    queryKey: userId
      ? trendQueryKeys.cityTrends(userId, cityId, limit)
      : ['disabled', 'TrendGrpc', 'GetCityTrends', { cityId, limit }] as const,
    queryFn: () => forActiveSession(userId, () => trendService.getCityTrends(cityId, limit)),
    enabled: Boolean(userId && cityId),
  } as const;
}

export function popularSearchQueryOptions(userId: string, cityId: string, limit = DISCOVER_TREND_LIMIT) {
  return {
    queryKey: userId
      ? trendQueryKeys.popularSearchQueries(userId, cityId, limit)
      : ['disabled', 'TrendGrpc', 'GetPopularSearchQueries', { cityId, limit }] as const,
    queryFn: () => forActiveSession(userId, () => trendService.getPopularSearchQueries(cityId, limit)),
    enabled: Boolean(userId && cityId),
  } as const;
}

export function useCityTrendQueries(userId: string, cityId: string) {
  return useQueries({
    queries: [
      cityTrendOptions(userId, cityId),
      popularSearchQueryOptions(userId, cityId),
    ],
  });
}
