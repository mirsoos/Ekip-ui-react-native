// --- START OF FILE NotificationsScreen.tsx ---

import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  View,
  FlatList,
  StyleSheet,
  BackHandler,
  Platform,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NotificationFilterTabs } from '../components/NotificationFilterTabs';
import { NotificationItem } from '../components/NotificationItem';
import { GlassEmpty } from '@/src/components/glass';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { spacing, sharedStyles } from '@/src/lib/theme';
import { getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { parseGrpcError } from '@/src/services/grpc';
import { useAuthStore } from '@/src/store/authStore';
import { useNotificationMutations } from '../services/notificationMutations';
import { useNotificationPages, useUnreadNotificationCount } from '../services/notificationQueries';

export function NotificationsScreenComponent({
  onBack,
  onOpenConversation,
  initialScrollOffset = 0,
  onScrollOffsetChange,
}: {
  onBack: () => void;
  onOpenConversation?: (id: string) => void;
  initialScrollOffset?: number;
  onScrollOffsetChange?: (offset: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((s) => s.me.id);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const pageQueries = useNotificationPages(userId, cursors);
  const firstError = pageQueries[0]?.error;
  const notifications = useMemo(() => {
    const seen = new Set<string>();
    return pageQueries.flatMap((query) => query.data?.items ?? []).filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [pageQueries]);
  const lastPage = pageQueries.at(-1)?.data;
  const hasMore = Boolean(lastPage?.hasMore && lastPage.nextCursor);
  const isLoading = Boolean(pageQueries[0]?.isLoading || (pageQueries.length > 1 && pageQueries.at(-1)?.isLoading));
  const unreadCount = useUnreadNotificationCount(userId).data ?? 0;
  const { markAsRead: markNotificationRead, markAllAsRead: markAllNotificationsRead } = useNotificationMutations(userId);
  const { isRTL, language } = useI18n();
  const { showToast } = useToast();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  useEffect(() => {
    if (firstError) showToast(parseGrpcError(firstError, language).message, 'error');
  }, [firstError, language, showToast]);

  const scrollRef = useRef<any>(null);
  const initialOffset = useMemo(
    () => (initialScrollOffset > 0 ? { x: 0, y: initialScrollOffset } : undefined),
    [initialScrollOffset]
  );

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      onScrollOffsetChange?.(e.nativeEvent.contentOffset.y);
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      const atBottom = contentOffset.y + layoutMeasurement.height >= contentSize.height - 120;
      const nextCursor = lastPage?.nextCursor;
      if (atBottom && hasMore && !isLoading && nextCursor && !cursors.includes(nextCursor)) {
        setCursors((current) => current.includes(nextCursor) ? current : [...current, nextCursor]);
      }
    },
    [onScrollOffsetChange, hasMore, isLoading, lastPage?.nextCursor, cursors]
  );

  useEffect(() => {
    if (initialScrollOffset > 0) {
      const timer = setTimeout(() => {
        scrollRef.current?.scrollToOffset({ offset: initialScrollOffset, animated: false });
      }, 20);
      return () => clearTimeout(timer);
    }
  }, [initialScrollOffset]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const filtered = useMemo(
    () => notifications.filter((n) => (filter === 'unread' ? !n.is_read : true)),
    [notifications, filter]
  );

  const handleItemPress = useCallback(
    (n: (typeof notifications)[0]) => {
      void markNotificationRead(n.id).catch(() => {});
      if (n.type === 'chat' && onOpenConversation && n.id) {
        onOpenConversation(n.id);
      }
    },
    [markNotificationRead, onOpenConversation]
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={filtered}
        keyExtractor={notificationKey}
        initialNumToRender={6}
        maxToRenderPerBatch={5}
        windowSize={5}
        ItemSeparatorComponent={NotificationGap}
        renderItem={({ item }) => (
          <NotificationItem notification={item} onPress={() => handleItemPress(item)} />
        )}
        ref={scrollRef}
        contentOffset={initialOffset}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: getSinglePillContentPaddingTop(insets.top),
            paddingBottom: spacing.bottomNavClearance + insets.bottom,
          },
        ]}
        ListHeaderComponent={
        <NotificationFilterTabs
          filter={filter}
          onChangeFilter={setFilter}
          unreadCount={unreadCount}
          onMarkAllRead={() => { void markAllNotificationsRead().catch(() => {}); }}
        />

        }
        ListEmptyComponent={
            <GlassEmpty
              icon="Bell"
              title={isRTL ? 'هیچ اعلانی وجود ندارد' : 'All clear'}
              subtitle={
                isRTL
                  ? 'در حال حاضر هیچ اعلان یا پیام جدیدی در این بخش ندارید.'
                  : 'No alerts or transmissions pending in this channel.'
              }
            />
        }
      />
    </View>
  );
}

export const NotificationsScreen = React.memo(NotificationsScreenComponent);

const notificationKey = (item: { id: string }) => item.id;
const NotificationGap = () => <View style={styles.gap} />;

const styles = StyleSheet.create({
  gap: { height: spacing.sm },
  container: {
    ...sharedStyles.screenContainer,
  },
  scrollContent: {
    paddingHorizontal: spacing.screenPadding,
    paddingBottom: spacing.huge,
  },
});
