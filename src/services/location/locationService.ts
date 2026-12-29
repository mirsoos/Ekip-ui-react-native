import { grpcClients } from '@/src/services/grpc';
import type {
  CityGrpcDto,
  CitySearchItemGrpcDto,
  CountryGrpcDto,
  ProvinceGrpcDto,
  ResolvedLocationGrpcResponse,
} from '@/src/services/grpc/generated/location_pb';

export type { CityGrpcDto, CitySearchItemGrpcDto, CountryGrpcDto, ProvinceGrpcDto, ResolvedLocationGrpcResponse };

let cachedCountries: CountryGrpcDto[] | null = null;
let pendingCountries: Promise<CountryGrpcDto[]> | undefined;
const cityLabelCache = new Map<string, string>();

export const locationService = {
  async getActiveCountries(forceRefresh = false): Promise<CountryGrpcDto[]> {
    if (cachedCountries && !forceRefresh) {
      return cachedCountries;
    }
    if (pendingCountries && !forceRefresh) return pendingCountries;
    const request = grpcClients.location.getActiveCountries({}).then((res) => {
      const countries = [...res.items].sort((a, b) => a.displayOrder - b.displayOrder);
      if (pendingCountries === request) cachedCountries = countries;
      return countries;
    });
    pendingCountries = request;
    try {
      return await request;
    } finally {
      if (pendingCountries === request) pendingCountries = undefined;
    }
  },

  async getCountryByIsoCode(isoCode: string): Promise<CountryGrpcDto> {
    return grpcClients.location.getCountryByIsoCode({ isoCode });
  },

  async getProvincesByCountry(countryId: string): Promise<ProvinceGrpcDto[]> {
    const res = await grpcClients.location.getProvincesByCountry({ countryId });
    return [...res.items].sort((a, b) => a.displayOrder - b.displayOrder);
  },

  async getCitiesByProvince(provinceId: string): Promise<CityGrpcDto[]> {
    const res = await grpcClients.location.getCitiesByProvince({ provinceId });
    for (const city of res.items) {
      cityLabelCache.set(city.id, city.nativeName || city.englishName);
    }
    return [...res.items].sort((a, b) => a.displayOrder - b.displayOrder);
  },

  async searchCities(params: {
    countryId: string;
    searchTerm?: string;
    cursor?: string;
    pageSize?: number;
  }): Promise<{ items: CitySearchItemGrpcDto[]; nextCursor?: string; hasMore: boolean }> {
    const res = await grpcClients.location.searchCities({
      countryId: params.countryId,
      searchTerm: params.searchTerm?.trim() || undefined,
      cursor: params.cursor || undefined,
      pageSize: params.pageSize ?? 25,
    });

    for (const item of res.items) {
      const label = item.nativeName || item.englishName;
      cityLabelCache.set(item.id, label);
    }

    return {
      items: res.items,
      nextCursor: res.nextCursor,
      hasMore: res.hasMore,
    };
  },

  async findNearestCity(
    latitude: number,
    longitude: number,
    maxDistanceKm?: number
  ): Promise<ResolvedLocationGrpcResponse> {
    const res = await grpcClients.location.findNearestCity({
      latitude,
      longitude,
      maxDistanceKm,
    });
    if (res.city?.id) {
      cityLabelCache.set(res.city.id, res.city.nativeName || res.city.englishName);
    }
    return res;
  },

  getCachedCityLabel(cityId?: string | null): string | null {
    if (!cityId) return null;
    return cityLabelCache.get(cityId) ?? null;
  },

  rememberCityLabel(cityId: string, label: string): void {
    cityLabelCache.set(cityId, label);
  },
};
