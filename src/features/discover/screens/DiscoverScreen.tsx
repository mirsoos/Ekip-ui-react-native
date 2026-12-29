// --- START OF FILE DiscoverScreen.tsx ---

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Platform,
  type ListRenderItem,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EkipCard } from '@/src/features/ekip/components/EkipCard';
import { ekipService } from '@/src/features/ekip/services/ekipService';
import { GlassEmpty, GlassButton } from '@/src/components/glass';
import { AIAssistantBanner } from '../components/AIAssistantBanner';
import { CommunityMembersRow } from '../components/CommunityMembersRow';
import { DiscoverFilterSheet, type DiscoverCityOption } from '../components/DiscoverFilterSheet';
import { DiscoverTrendsRow } from '../components/DiscoverTrendsRow';
import { trendService } from '../services/trendService';
import { profileService, ViewerRelationStatusGrpc } from '@/src/features/profile/services/profileService';
import { EkipCardSkeleton, CommunityMembersRowSkeleton } from '@/src/components/common';
import { useTheme, spacing, sharedStyles } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { getMultiRowContentPaddingTop } from '@/src/lib/headerLayout';
import { parseGrpcError } from '@/src/services/grpc';
import { locationService } from '@/src/services/location/locationService';
import { useAuthStore } from '@/src/store/authStore';
import { useUserStore } from '@/src/store/userStore';
import type { Group, Profile } from '@/src/types/database';
import type { CitySearchItemGrpcDto } from '@/src/services/grpc/generated/location_pb';

export interface DiscoverScreenHandle {
  openFilters: () => void;
}

const keyExtractor = (group: Group) => group.id;

function GroupCardSeparator() {
  return <View style={styles.groupCardSeparator} />;
}

// کامپوننت Memoized برای جلوگیری ۱۰۰٪ از ساختن تابع ناشناس () => onOpenGroup(item) در هر رندر
const DiscoverGroupRow = React.memo(function DiscoverGroupRow({
  item,
  onOpenGroup,
}: {
  item: Group;
  onOpenGroup: (group: Group) => void;
}) {
  const handlePress = useCallback(() => {
    onOpenGroup(item);
  }, [item, onOpenGroup]);

  return (
    <View style={styles.groupCardWrap}>
      <EkipCard group={item} onPress={handlePress} />
    </View>
  );
});

export const DiscoverScreen = React.memo(
  React.forwardRef<
    DiscoverScreenHandle,
    {
      search?: string;
      onChangeSearch?: (val: string) => void;
      onOpenGroup: (group: Group) => void;
      onOpenProfile: (userId: string) => void;
      onOpenOwnProfile: () => void;
      onOpenAI: () => void;
      onOpenNotifications: () => void;
      isLoading?: boolean;
      initialScrollOffset?: number;
      onScrollOffsetChange?: (offset: number) => void;
    }
  >(function DiscoverScreen(
    {
      search = '',
      onChangeSearch,
      onOpenGroup,
      onOpenProfile,
      onOpenAI,
      isLoading = false,
      initialScrollOffset = 0,
      onScrollOffsetChange,
    },
    ref
  ) {
    const profiles = useUserStore((s) => s.profiles);
    const relationStatusById = useUserStore((s) => s.relationStatusById);
    const meCityId = useAuthStore((s) => s.me.city_id ?? null);
    const insets = useSafeAreaInsets();
    const { colors } = useTheme();
    const { t, isRTL, language } = useI18n();
    const { showToast } = useToast();
    const languageRef = useRef(language);
    useEffect(() => {
      languageRef.current = language;
    }, [language]);

    const [feedGroups, setFeedGroups] = useState<Group[]>([]);
    const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
    const [hasMore, setHasMore] = useState(false);
    const [isLoadingFeed, setIsLoadingFeed] = useState(false);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [isInitialized, setIsInitialized] = useState(false);
    const [isCityResolved, setIsCityResolved] = useState(Boolean(meCityId));
    const [cityItems, setCityItems] = useState<CitySearchItemGrpcDto[]>([]);
    const cityOptions = useMemo<DiscoverCityOption[]>(() => cityItems
      .map((item) => ({
        id: item.id,
        label: (isRTL ? item.nativeName || item.englishName : item.englishName || item.nativeName) || '',
      }))
      .filter((option) => Boolean(option.label)), [cityItems, isRTL]);
    const [trendingTerms, setTrendingTerms] = useState<string[]>([]);
    const [userResults, setUserResults] = useState<Profile[]>([]);
    const [userResultsQuery, setUserResultsQuery] = useState('');
    const [isSearchingUsers, setIsSearchingUsers] = useState(false);
    const [selectedCityId, setSelectedCityId] = useState<string | null>(meCityId ?? null);

    const flatListRef = useRef<FlatList<Group>>(null);
    const initialOffset = useMemo(
      () => (initialScrollOffset > 0 ? { x: 0, y: initialScrollOffset } : undefined),
      [initialScrollOffset]
    );

    const handleScroll = useCallback(
      (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        onScrollOffsetChange?.(e.nativeEvent.contentOffset.y);
      },
      [onScrollOffsetChange]
    );

    useEffect(() => {
      if (initialScrollOffset > 0) {
        const timer = setTimeout(() => {
          flatListRef.current?.scrollToOffset({ offset: initialScrollOffset, animated: false });
        }, 20);
        return () => clearTimeout(timer);
      }
    }, [initialScrollOffset]);

    const [showFilters, setShowFilters] = useState(false);
    const [categoryFilter, setCategoryFilter] = useState<'all' | 'work' | 'entertainment'>('all');
    const [cityFilter, setCityFilter] = useState('all');
    const [premiumOnly, setPremiumOnly] = useState(false);

    React.useImperativeHandle(
      ref,
      () => ({
        openFilters: () => setShowFilters(true),
      }),
      []
    );

    const handleCloseFilters = useCallback(() => {
      setShowFilters(false);
    }, []);

    // Resolve the initial city id from the profile; if missing, fall back to the
    // first country's city list so the feed can still be loaded.
    useEffect(() => {
      let cancelled = false;
      const ensureCity = async () => {
        setIsCityResolved(Boolean(meCityId));
        try {
          if (meCityId) return;
          const countries = await locationService.getActiveCountries();
          const preferred = countries.find((c) => c.isoCode.toUpperCase() === 'IR') ?? countries[0];
          if (!preferred) return;
          const res = await locationService.searchCities({
            countryId: preferred.id,
            pageSize: 20,
          });
          if (!cancelled && res.items.length > 0) {
            const first = res.items[0];
            setSelectedCityId(first.id);
          }
        } catch {
          // Feed will show a friendly empty/error state.
        } finally {
          if (!cancelled) setIsCityResolved(true);
        }
      };
      void ensureCity();
      return () => {
        cancelled = true;
      };
    }, [meCityId]);

    // Populate the city filter options from the active country.
    useEffect(() => {
      let cancelled = false;
      const loadCityOptions = async () => {
        try {
          const countries = await locationService.getActiveCountries();
          const preferred = countries.find((c) => c.isoCode.toUpperCase() === 'IR') ?? countries[0];
          if (!preferred) return;
          const res = await locationService.searchCities({
            countryId: preferred.id,
            pageSize: 25,
          });
          if (!cancelled) {
          setCityItems(res.items);
          }
        } catch {
          // Filter chips simply stay empty if location lookup fails.
        }
      };
      void loadCityOptions();
      return () => {
        cancelled = true;
      };
    }, []);

    const effectiveCityId = cityFilter !== 'all' ? cityFilter : selectedCityId;

    useEffect(() => {
      if (!effectiveCityId) return;
      let cancelled = false;
      void Promise.all([
        trendService.getCityTrends(effectiveCityId, 6),
        trendService.getPopularSearchQueries(effectiveCityId, 6),
      ]).then(([trends, popular]) => {
        if (cancelled) return;
        const terms = [...trends.map((item) => item.keyword), ...popular];
        setTrendingTerms([...new Set(terms.filter(Boolean))].slice(0, 8));
      }).catch(() => {
        if (!cancelled) setTrendingTerms([]);
      });
      return () => {
        cancelled = true;
      };
    }, [effectiveCityId]);

    const feedRequest = useRef<symbol | null>(null);
    const pendingFeed = useRef(false);
    const fetchFeedPage = useCallback(
      async (opts: { cursor?: string; reset?: boolean }) => {
        const targetCityId = effectiveCityId;
        if (!targetCityId || (!opts.reset && pendingFeed.current)) return;
        const request = Symbol();
        feedRequest.current = request;
        pendingFeed.current = true;
        if (opts.reset) {
          setIsLoadingFeed(true);
        } else {
          setIsLoadingMore(true);
        }
        try {
          const res = await ekipService.getEkipFeed({
            cityId: targetCityId,
            category: categoryFilter,
            cursor: opts.cursor,
            pageSize: 20,
          });
          if (request !== feedRequest.current) return;
          setFeedGroups((prev) => {
            const items = res.items.map((entry) => entry.group);
            if (opts.reset) return items;
            const existing = new Set(prev.map((g) => g.id));
            return [...prev, ...items.filter((g) => !existing.has(g.id))];
          });
          setNextCursor(res.nextCursor);
          setHasMore(res.hasMore);
        } catch (err) {
          if (request !== feedRequest.current) return;
          showToast(parseGrpcError(err, languageRef.current).message, 'error');
          if (opts.reset) {
            setFeedGroups([]);
            setHasMore(false);
          }
        } finally {
          if (request === feedRequest.current) {
            pendingFeed.current = false;
            setIsLoadingFeed(false);
            setIsLoadingMore(false);
            setIsInitialized(true);
          }
        }
      },
      [effectiveCityId, categoryFilter, showToast]
    );

    useEffect(() => {
      if (!effectiveCityId) return;
      const timer = setTimeout(() => {
        void fetchFeedPage({ reset: true });
      }, 0);
      return () => {
        clearTimeout(timer);
        feedRequest.current = null;
        pendingFeed.current = false;
      };
    }, [effectiveCityId, categoryFilter, fetchFeedPage]);

    const handleLoadMore = useCallback(() => {
      if (!nextCursor || !hasMore || isLoadingMore || isLoadingFeed) return;
      void fetchFeedPage({ cursor: nextCursor });
    }, [nextCursor, hasMore, isLoadingMore, isLoadingFeed, fetchFeedPage]);

    const handleScrollInternal = useCallback(
      (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        handleScroll(e);
        const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
        if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 200) {
          handleLoadMore();
        }
      },
      [handleScroll, handleLoadMore]
    );

    const filtered = useMemo(() => {
      let result = effectiveCityId ? feedGroups : [];
      if (premiumOnly) {
        result = result.filter((g) => g.premium_only);
      }
      if (search) {
        const q = search.trim().toLowerCase();
        if (q) {
          result = result.filter(
            (g) =>
              g.title.toLowerCase().includes(q) ||
              g.description.toLowerCase().includes(q) ||
              g.tags?.some((tag) => tag.toLowerCase().includes(q)) ||
              g.city.toLowerCase().includes(q)
          );
        }
      }
      return result;
    }, [effectiveCityId, feedGroups, search, premiumOnly]);

    const isReadyWithoutCity = isCityResolved && !effectiveCityId;
    const showLoading = isLoading || (!isReadyWithoutCity && (isLoadingFeed || !isInitialized)) || !isCityResolved;

    useEffect(() => {
      const query = search.trim();
      if (!query || !effectiveCityId || !isInitialized) return;
      const timer = setTimeout(() => {
        void trendService.logSearchQuery(effectiveCityId, query, filtered.length).catch(() => {});
      }, 700);
      return () => clearTimeout(timer);
    }, [search, effectiveCityId, isInitialized, filtered.length]);

    const handleSelectTrend = useCallback((term: string) => {
      onChangeSearch?.(term);
    }, [onChangeSearch]);

    // Search users by username through the backend (min 3 chars).
    useEffect(() => {
      const query = search.trim();
      if (query.length < 3) {
        return;
      }
      let cancelled = false;
      const timer = setTimeout(() => {
        setIsSearchingUsers(true);
        profileService
          .searchUsers({ query, pageSize: 6 })
          .then((res) => {
            if (cancelled) return;
            const mapped: Profile[] = res.items.map((item) => ({
              id: item.id,
              username: item.username,
              first_name: item.first_name,
              last_name: item.last_name,
              email: null,
              phone: null,
              gender: null,
              age: null,
              city: null,
              job: null,
              bio: null,
              avatar_url: item.avatar_url,
              banner_url: null,
              interests: null,
              personality_type: null,
              social_links: null,
              is_premium: false,
              is_verified: item.is_verified,
              is_identity_verified: item.is_identity_verified,
              level: item.level,
              xp: 0,
              xp_to_next: 100,
              honor_score: 0,
              reputation_level: `Level ${item.level}`,
              mood: null,
              created_at: '',
            }));
            setUserResults(mapped);
            setUserResultsQuery(query);
            setIsSearchingUsers(false);
          })
          .catch(() => {
            if (!cancelled) {
              setUserResults([]);
              setIsSearchingUsers(false);
            }
          });
      }, 350);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }, [search]);

    const visibleUserResults = useMemo(
      () => userResultsQuery === search.trim()
        ? userResults.filter((profile) => relationStatusById[profile.id] !== ViewerRelationStatusGrpc.BLOCKED_BY_ME)
        : [],
      [relationStatusById, search, userResults, userResultsQuery]
    );

    const featured = filtered[0];
    const remaining = useMemo(() => (filtered.length > 1 ? filtered.slice(1) : []), [filtered]);
    const otherProfiles = useMemo(
      () => profiles.filter((p) => p.id !== 'me').slice(0, 6),
      [profiles]
    );

    const hasActiveFilters = categoryFilter !== 'all' || cityFilter !== 'all' || premiumOnly;

    const handleResetFilters = useCallback(() => {
      setCategoryFilter('all');
      setCityFilter('all');
      setSelectedCityId(meCityId ?? null);
      setPremiumOnly(false);
      onChangeSearch?.('');
      setShowFilters(false);
    }, [onChangeSearch, meCityId]);

    const handleOpenFeatured = useCallback(() => {
      if (featured) {
        onOpenGroup(featured);
      }
    }, [featured, onOpenGroup]);

    const renderGroup: ListRenderItem<Group> = useCallback(
      ({ item }) => <DiscoverGroupRow item={item} onOpenGroup={onOpenGroup} />,
      [onOpenGroup]
    );

    const listHeader = useMemo(
      () => (
        <View>
          <AIAssistantBanner onPress={onOpenAI} />
          <DiscoverTrendsRow terms={trendingTerms} onSelect={handleSelectTrend} />

          {showLoading ? (
            <View style={styles.sectionWrap}>
              <View style={[styles.sectionHeader, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                <Text
                  style={[
                    styles.sectionTitle,
                    { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' },
                  ]}
                >
                  {t('ekip.featured')}
                </Text>
              </View>
              <EkipCardSkeleton variant="featured" />
            </View>
          ) : featured ? (
            <View style={styles.sectionWrap}>
              <View style={[styles.sectionHeader, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                <Text
                  style={[
                    styles.sectionTitle,
                    { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' },
                  ]}
                >
                  {t('ekip.featured')}
                </Text>
                <Text style={[styles.sectionBadge, { color: colors.brandPink }]}>
                  {t('ekip.priority')}
                </Text>
              </View>
              <EkipCard
                group={featured}
                variant="featured"
                onPress={handleOpenFeatured}
              />
            </View>
          ) : null}

          {search.trim().length >= 3 && visibleUserResults.length > 0 && (
            <CommunityMembersRow
              profiles={visibleUserResults}
              onOpenProfile={onOpenProfile}
              isRTL={isRTL}
            />
          )}
          {search.trim().length >= 3 && isSearchingUsers && visibleUserResults.length === 0 && (
            <View style={styles.sectionWrap}>
              <Text style={[styles.sectionBadge, { color: colors.textTertiary }]}>
                {isRTL ? 'در حال جست‌وجوی کاربران...' : 'Searching users...'}
              </Text>
            </View>
          )}
          {showLoading ? (
            <CommunityMembersRowSkeleton />
          ) : (
            <CommunityMembersRow
              profiles={otherProfiles}
              onOpenProfile={onOpenProfile}
              isRTL={isRTL}
            />
          )}

          <View style={styles.sectionWrap}>
            <Text
              style={[
                styles.sectionTitle,
                {
                  color: colors.textPrimary,
                  marginBottom: spacing.md,
                  textAlign: isRTL ? 'right' : 'left',
                },
              ]}
            >
              {t('discover.allSquads')} {showLoading ? '' : `(${filtered.length})`}
            </Text>
          </View>
        </View>
      ),
      [
        colors.brandPink,
        colors.textPrimary,
        featured,
        filtered.length,
        handleOpenFeatured,
        showLoading,
        isRTL,
        onOpenAI,
        onOpenProfile,
        otherProfiles,
        trendingTerms,
        handleSelectTrend,
        visibleUserResults,
        isSearchingUsers,
        search,
        colors.textTertiary,
        t,
      ]
    );

    const listEmptyComponent = useMemo(() => {
      if (showLoading) {
        return (
          <View style={styles.sectionWrap}>
            <EkipCardSkeleton />
            <EkipCardSkeleton />
          </View>
        );
      }

      if (filtered.length === 0) {
        return (
          <View style={styles.sectionWrap}>
            <GlassEmpty
              icon="Search"
              title={t(effectiveCityId ? 'discover.emptyTitle' : 'discover.noCityTitle')}
              subtitle={t(effectiveCityId ? 'discover.emptyDesc' : 'discover.noCityDesc')}
              action={
                hasActiveFilters ? (
                  <GlassButton variant="secondary" onPress={handleResetFilters}>
                    {t('discover.filterReset')}
                  </GlassButton>
                ) : undefined
              }
            />
          </View>
        );
      }

      return undefined;
    }, [effectiveCityId, filtered.length, handleResetFilters, hasActiveFilters, showLoading, t]);

    const contentContainerStyle = useMemo(
      () => [
        styles.scrollContent,
        {
          paddingTop: getMultiRowContentPaddingTop(insets.top),
          paddingBottom: spacing.bottomNavClearance + insets.bottom,
        },
      ],
      [insets.top, insets.bottom]
    );

    return (
      <View style={styles.container}>
        <FlatList<Group>
          ref={flatListRef}
          contentOffset={initialOffset}
          onScroll={handleScrollInternal}
          scrollEventThrottle={100}
          data={showLoading ? [] : remaining}
          renderItem={renderGroup}
          ItemSeparatorComponent={GroupCardSeparator}
          keyExtractor={keyExtractor}
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          updateCellsBatchingPeriod={50}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={contentContainerStyle}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={listEmptyComponent}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
        />

        <DiscoverFilterSheet
          open={showFilters}
          onClose={handleCloseFilters}
          categoryFilter={categoryFilter}
          onChangeCategory={setCategoryFilter}
          cityFilter={cityFilter}
          onChangeCity={setCityFilter}
          premiumOnly={premiumOnly}
          onChangePremiumOnly={setPremiumOnly}
          cities={cityOptions}
          onReset={handleResetFilters}
        />
      </View>
    );
  })
);

const styles = StyleSheet.create({
  container: {
    ...sharedStyles.screenContainer,
  },
  scrollContent: {
    paddingBottom: spacing.bottomNavClearance,
  },
  sectionWrap: {
    paddingHorizontal: spacing.screenPadding,
    marginTop: spacing.lg,
  },
  groupCardWrap: {
    paddingHorizontal: spacing.screenPadding,
  },
  groupCardSeparator: {
    height: spacing.md,
  },
  sectionHeader: {
    ...sharedStyles.rowBetween,
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  sectionBadge: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  categoryWrap: {
    paddingHorizontal: spacing.screenPadding,
    marginTop: spacing.lg,
  },
});
