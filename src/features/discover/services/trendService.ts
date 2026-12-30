import { grpcClients } from '@/src/services/grpc';
import { sessionRpcKey } from '@/src/services/queryClient';
import type { CityTrendItemGrpcDto } from '@/src/services/grpc/generated/trend_pb';

export const trendQueryKeys = {
  cityTrends: (userId: string, cityId: string, limit = 8) =>
    sessionRpcKey(userId, 'TrendGrpc', 'GetCityTrends', { cityId, limit }),
  popularSearchQueries: (userId: string, cityId: string, limit = 8) =>
    sessionRpcKey(userId, 'TrendGrpc', 'GetPopularSearchQueries', { cityId, limit }),
};

export const trendService = {
  async getCityTrends(cityId: string, limit = 8): Promise<CityTrendItemGrpcDto[]> {
    const res = await grpcClients.trend.getCityTrends({ cityId, limit });
    return res.items;
  },

  async getPopularSearchQueries(cityId: string, limit = 8): Promise<string[]> {
    const res = await grpcClients.trend.getPopularSearchQueries({ cityId, limit });
    return res.items.map((item) => item.query).filter(Boolean);
  },

  async logSearchQuery(cityId: string, query: string, resultsCount: number): Promise<void> {
    const normalized = query.trim();
    if (!normalized) return;
    await grpcClients.trend.logSearchQuery({
      cityId,
      query: normalized,
      resultsCount: Math.max(0, resultsCount),
    });
  },
};
