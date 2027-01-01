// --- START OF FILE DiscoverScreen.tsx ---

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  StyleSheet,
  Platform,
  type ListRenderItem,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EkipCard } from '@/src/features/ekip/components/EkipCard';
import { ekipFeedOptions, ekipQueryKeys, featuredEkipsOptions } from '@/src/features/ekip/services/ekipQueries';
import { GlassEmpty, GlassButton } from '@/src/components/glass';
import { AIAssistantBanner } from '../components/AIAssistantBanner';
import { CommunityMembersRow } from '../components/CommunityMembersRow';
import { DiscoverFilterSheet, type DiscoverCityOption } from '../components/DiscoverFilterSheet';
import { DiscoverTrendsRow } from '../components/DiscoverTrendsRow';
import { trendQueryKeys, trendService } from '../services/trendService';
import { useCityTrendQueries } from '../services/trendQueries';
import { profileQueries, profileQueryKeys } from '@/src/features/profile/services/profileQueries';
import { ViewerRelationStatusGrpc } from '@/src/features/profile/services/profileService';
import { EkipCardSkeleton, CommunityMembersRowSkeleton } from '@/src/components/common';
import { useTheme, spacing, sharedStyles } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { getMultiRowContentPaddingTop } from '@/src/lib/headerLayout';
import { locationService } from '@/src/services/location/locationService';
import { useAuthStore } from '@/src/store/authStore';
import { queryClient } from '@/src/services/queryClient';
import { usePullToRefresh } from '@/src/lib/usePullToRefresh';
import { useAnimatedRef } from 'react-native-reanimated';
import { PullRefreshFrame } from '@/src/components/common/PullRefreshIndicator';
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
    const meId = useAuthStore((s) => s.me.id);
    const meCityId = useAuthStore((s) => s.me.city_id ?? null);
    const insets = useSafeAreaInsets();
    const { colors } = useTheme();
    const { t, isRTL } = useI18n();
    const [feedPages, setFeedPages] = useState<{ identity: string; cursors: (string | undefined)[] }>({ identity: '', cursors: [undefined] });
    const [isCityResolved, setIsCityResolved] = useState(Boolean(meCityId));
    const [cityItems, setCityItems] = useState<CitySearchItemGrpcDto[]>([]);
    const cityOptions = useMemo<DiscoverCityOption[]>(() => cityItems
      .map((item) => ({
        id: item.id,
        label: (isRTL ? item.nativeName || item.englishName : item.englishName || item.nativeName) || '',
      }))
      .filter((option) => Boolean(option.label)), [cityItems, isRTL]);
    const [debouncedUserQuery, setDebouncedUserQuery] = useState('');
    const [selectedCityId, setSelectedCityId] = useState<string | null>(meCityId ?? null);

    const flatListRef = useAnimatedRef<FlatList<Group>>();
    const initialOffset = useMemo(
      () => (initialScrollOffset > 0 ? { x: 0, y: initialScrollOffset } : undefined),
      [initialScrollOffset]
    );

    const handleScroll = useCallback(
      (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        onScrollOffsetChange?.(Math.max(0, e.nativeEvent.contentOffset.y));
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
    }, [flatListRef, initialScrollOffset]);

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
    const { data: featuredEkips } = useQuery(featuredEkipsOptions(meId, effectiveCityId ?? ''));
    const feedIdentity = `${meId}:${effectiveCityId ?? ''}:${categoryFilter}`;
    const feedCursors = useMemo(
      () => feedPages.identity === feedIdentity ? feedPages.cursors : [undefined],
      [feedIdentity, feedPages]
    );
    const feedQueries = useQueries({ queries: feedCursors.map((cursor) => ekipFeedOptions(meId, {
      cityId: effectiveCityId ?? '',
      category: categoryFilter,
      cursor,
      pageSize: 20,
    })) });
    const feedPageData = feedQueries.map((query) => query.data).filter((page): page is NonNullable<typeof page> => Boolean(page));
    const feedGroups = useMemo(() => {
      const byId = new Map<string, Group>();
      for (const page of feedPageData) for (const entry of page.items) byId.set(entry.group.id, entry.group);
      return [...byId.values()];
    }, [feedPageData]);
    const lastFeedPage = feedPageData[feedPageData.length - 1];
    const nextCursor = lastFeedPage?.nextCursor;
    const hasMore = Boolean(lastFeedPage?.hasMore && nextCursor);
    const isLoadingFeed = Boolean(effectiveCityId && feedQueries[0]?.isPending);
    const isLoadingMore = Boolean(feedQueries.length > 1 && feedQueries[feedQueries.length - 1]?.isPending);
    const isInitialized = isCityResolved && (!effectiveCityId || Boolean(feedQueries[0]?.data || feedQueries[0]?.isError));
    const cityTrendQueries = useCityTrendQueries(meId, effectiveCityId ?? '');
    const cityTrendItems = cityTrendQueries[0].data;
    const cityTrendsError = cityTrendQueries[0].isError;
    const popularQueries = cityTrendQueries[1].data;
    const popularQueriesError = cityTrendQueries[1].isError;
    const trendingTerms = useMemo(() => {
      if (cityTrendsError || popularQueriesError) return [];
      const terms = [
        ...(cityTrendItems?.map((item) => item.keyword) ?? []),
        ...(popularQueries ?? []),
      ];
      return [...new Set(terms.filter(Boolean))].slice(0, 8);
    }, [cityTrendItems, cityTrendsError, popularQueries, popularQueriesError]);

    const reloadDiscover = useCallback(async () => {
      if (!meId || !effectiveCityId) return;
      setFeedPages({ identity: feedIdentity, cursors: [undefined] });
      const params = { cityId: effectiveCityId, category: categoryFilter, pageSize: 20 };
      // Later pages must be fetched again using the cursors from the new feed.
      await queryClient.invalidateQueries({
        queryKey: [...ekipQueryKeys.feedPrefix(meId), params],
        refetchType: 'none',
      });
      const keys = [
        ekipQueryKeys.feed(meId, params),
        ekipQueryKeys.featured(meId, effectiveCityId),
        trendQueryKeys.cityTrends(meId, effectiveCityId, 6),
        trendQueryKeys.popularSearchQueries(meId, effectiveCityId, 6),
      ];
      await Promise.all(keys.map(queryKey => queryClient.refetchQueries({ queryKey, exact: true, type: 'active' })));
    }, [categoryFilter, effectiveCityId, feedIdentity, meId]);

    const reloadSearch = useCallback(async () => {
      if (!meId || debouncedUserQuery.length < 3) return;
      await queryClient.refetchQueries({
        queryKey: profileQueryKeys.searchUsers(meId, { query: debouncedUserQuery, pageSize: 6 }),
        exact: true,
        type: 'active',
      });
    }, [debouncedUserQuery, meId]);

    useFocusEffect(useCallback(() => { void reloadDiscover(); }, [reloadDiscover]));
    useFocusEffect(useCallback(() => { void reloadSearch(); }, [reloadSearch]));
    const refresh = usePullToRefresh(feedIdentity, useCallback(
      () => Promise.all([reloadDiscover(), reloadSearch()]),
      [reloadDiscover, reloadSearch]
    ));

    const handleLoadMore = useCallback(() => {
      if (refresh.refreshing || !nextCursor || !hasMore || isLoadingMore || !effectiveCityId || feedCursors.includes(nextCursor)) return;
      setFeedPages({ identity: feedIdentity, cursors: [...feedCursors, nextCursor] });
    }, [refresh.refreshing, effectiveCityId, feedCursors, feedIdentity, hasMore, isLoadingMore, nextCursor]);

    const handleScrollInternal = useCallback(
      (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        handleScroll(e);
        const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
        if (contentOffset.y >= 0 && contentOffset.y + layoutMeasurement.height >= contentSize.height - 200) {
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

    // Keep the search cache keyed by the exact trimmed query and current viewer session.
    useEffect(() => {
      const query = search.trim();
      const timer = setTimeout(() => setDebouncedUserQuery(query.length >= 3 ? query : ''), 350);
      return () => {
        clearTimeout(timer);
      };
    }, [search]);

    const userSearchQuery = useQuery(profileQueries.searchUsers(meId, {
      query: debouncedUserQuery,
      cursor: undefined,
      pageSize: 6,
    }));

    const userResults = useMemo((): Profile[] => {
      if (search.trim().length < 3 || debouncedUserQuery !== search.trim() || !userSearchQuery.data) return [];
      return userSearchQuery.data.items.map((item) => ({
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
    }, [debouncedUserQuery, search, userSearchQuery.data]);

    const isSearchingUsers = search.trim().length >= 3 && (debouncedUserQuery !== search.trim() || userSearchQuery.isFetching);

    const visibleUserResults = useMemo(
      () => userResults.filter((profile) => relationStatusById[profile.id] !== ViewerRelationStatusGrpc.BLOCKED_BY_ME),
      [relationStatusById, userResults]
    );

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

    const renderGroup: ListRenderItem<Group> = useCallback(
      ({ item }) => <DiscoverGroupRow item={item} onOpenGroup={onOpenGroup} />,
      [onOpenGroup]
    );

    const listHeader = useMemo(
      () => (
        <View>
          <AIAssistantBanner onPress={onOpenAI} />
          <DiscoverTrendsRow terms={trendingTerms} onSelect={handleSelectTrend} />

          {featuredEkips?.length ? (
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
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.featuredList}>
                {featuredEkips.map((group) => (
                  <View key={group.id} style={styles.featuredItem}>
                    <EkipCard group={group} variant="featured" onPress={() => onOpenGroup(group)} />
                  </View>
                ))}
              </ScrollView>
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
        featuredEkips,
        filtered.length,
        onOpenGroup,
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
        <PullRefreshFrame listRef={flatListRef} {...refresh}>
          <FlatList<Group>
            ref={flatListRef}
            contentOffset={initialOffset}
            scrollEventThrottle={100}
            bounces={false}
            overScrollMode="never"
            contentInsetAdjustmentBehavior="never"
            onScroll={handleScrollInternal}
            data={showLoading ? [] : filtered}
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
        </PullRefreshFrame>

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
  featuredList: { gap: spacing.md },
  featuredItem: { width: 300 },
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
