import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { GlassSheet } from '@/src/components/common/Overlays';
import { GlassInput } from '@/src/components/glass';
import { Icons } from '@/src/lib/icons';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { parseGrpcError } from '@/src/services/grpc';
import {
  locationService,
  type CitySearchItemGrpcDto,
  type CountryGrpcDto,
} from '@/src/services/location/locationService';

export interface SelectedCity {
  id: string;
  label: string;
}

export function CityPickerSheet({
  open,
  selectedCityId,
  onSelect,
  onClose,
}: {
  open: boolean;
  selectedCityId: string | null;
  onSelect: (city: SelectedCity) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const { isRTL, language } = useI18n();
  const languageRef = useRef(language);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  const [countries, setCountries] = useState<CountryGrpcDto[]>([]);
  const [activeCountryId, setActiveCountryId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [cities, setCities] = useState<CitySearchItemGrpcDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadCountries = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const list = await locationService.getActiveCountries();
      setCountries(list);
      if (list.length > 0 && !activeCountryId) {
        const preferred = list.find((c) => c.isoCode.toUpperCase() === 'IR') ?? list[0];
        setActiveCountryId(preferred.id);
      }
    } catch (err) {
      setErrorMsg(parseGrpcError(err, languageRef.current).message);
    } finally {
      setIsLoading(false);
    }
  }, [activeCountryId]);

  const loadCities = useCallback(
    async (countryId: string, query: string, cursor?: string) => {
      if (cursor) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
        setErrorMsg(null);
      }
      try {
        const res = await locationService.searchCities({
          countryId,
          searchTerm: query,
          cursor,
          pageSize: 30,
        });
        setCities((prev) => (cursor ? [...prev, ...res.items] : res.items));
        setNextCursor(res.nextCursor);
        setHasMore(res.hasMore);
      } catch (err) {
        setErrorMsg(parseGrpcError(err, languageRef.current).message);
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open || countries.length > 0) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) {
        void loadCountries();
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, countries.length, loadCountries]);

  useEffect(() => {
    if (!open || !activeCountryId) return;
    const timer = setTimeout(() => {
      void loadCities(activeCountryId, searchTerm);
    }, 220);
    return () => clearTimeout(timer);
  }, [open, activeCountryId, searchTerm, loadCities]);

  const headerContent = (
    <View style={styles.headerControls}>
      {countries.length > 1 && (
        <View style={[styles.countriesRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          {countries.map((country) => {
            const active = country.id === activeCountryId;
            const name = isRTL
              ? country.nativeName || country.englishName
              : country.englishName || country.nativeName;
            return (
              <TouchableOpacity
                key={country.id}
                activeOpacity={0.8}
                onPress={() => setActiveCountryId(country.id)}
                style={[
                  styles.countryChip,
                  {
                    backgroundColor: active ? 'rgba(236, 72, 153, 0.18)' : colors.glassThinBg,
                    borderColor: active ? '#ec4899' : colors.glassBorder,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? '#f472b6' : colors.textSecondary,
                    fontSize: 12,
                    fontWeight: active ? '700' : '500',
                  }}
                >
                  {name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
      <GlassInput
        icon="Search"
        placeholder={isRTL ? 'جستجوی شهر...' : 'Search city...'}
        value={searchTerm}
        onChangeText={setSearchTerm}
      />
    </View>
  );

  return (
    <GlassSheet
      open={open}
      onClose={onClose}
      title={isRTL ? 'انتخاب شهر' : 'Select City'}
      fullHeight
      headerContent={headerContent}
    >
      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color="#ec4899" />
        </View>
      ) : errorMsg ? (
        <View style={styles.centerBox}>
          <Text style={[styles.emptyText, { color: '#ef4444' }]}>{errorMsg}</Text>
          <TouchableOpacity
            onPress={() =>
              activeCountryId ? loadCities(activeCountryId, searchTerm) : loadCountries()
            }
            style={styles.retryBtn}
          >
            <Text style={styles.retryText}>{isRTL ? 'تلاش مجدد' : 'Retry'}</Text>
          </TouchableOpacity>
        </View>
      ) : cities.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            {isRTL ? 'شهری یافت نشد.' : 'No cities found.'}
          </Text>
        </View>
      ) : (
        <View style={styles.listWrap}>
          {cities.map((item) => {
            const cityLabel = isRTL
              ? item.nativeName || item.englishName
              : item.englishName || item.nativeName;
            const provinceLabel = isRTL
              ? item.provinceNativeName || item.provinceEnglishName
              : item.provinceEnglishName || item.provinceNativeName;
            const isSelected = item.id === selectedCityId;

            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.75}
                onPress={() => {
                  onSelect({ id: item.id, label: cityLabel });
                  onClose();
                }}
                style={[
                  styles.cityRow,
                  {
                    flexDirection: isRTL ? 'row-reverse' : 'row',
                    borderColor: isSelected ? '#ec4899' : colors.glassBorder,
                    backgroundColor: isSelected ? 'rgba(236, 72, 153, 0.14)' : colors.glassThinBg,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.cityName,
                      { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' },
                    ]}
                  >
                    {cityLabel}
                  </Text>
                  <Text
                    style={[
                      styles.provinceName,
                      { color: colors.textTertiary, textAlign: isRTL ? 'right' : 'left' },
                    ]}
                  >
                    {provinceLabel}
                  </Text>
                </View>
                {isSelected && <Icons.Check size={16} color="#ec4899" strokeWidth={2.8} />}
              </TouchableOpacity>
            );
          })}

          {hasMore && nextCursor && activeCountryId && (
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={isLoadingMore}
              onPress={() => loadCities(activeCountryId, searchTerm, nextCursor)}
              style={styles.loadMoreBtn}
            >
              {isLoadingMore ? (
                <ActivityIndicator size="small" color="#ec4899" />
              ) : (
                <Text style={styles.loadMoreText}>
                  {isRTL ? 'نمایش شهرهای بیشتر' : 'Load more cities'}
                </Text>
              )}
            </TouchableOpacity>
          )}
        </View>
      )}
    </GlassSheet>
  );
}

const styles = StyleSheet.create({
  headerControls: {
    gap: 10,
  },
  countriesRow: {
    flexWrap: 'wrap',
    gap: 8,
  },
  countryChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
  },
  listWrap: {
    gap: 8,
    paddingBottom: 16,
  },
  cityRow: {
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  cityName: {
    fontSize: 14,
    fontWeight: '700',
  },
  provinceName: {
    fontSize: 11,
    marginTop: 2,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    gap: 10,
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
  },
  retryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(236, 72, 153, 0.16)',
  },
  retryText: {
    color: '#ec4899',
    fontSize: 12,
    fontWeight: '700',
  },
  loadMoreBtn: {
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(236, 72, 153, 0.14)',
    marginTop: 4,
  },
  loadMoreText: {
    color: '#ec4899',
    fontSize: 12,
    fontWeight: '700',
  },
});
