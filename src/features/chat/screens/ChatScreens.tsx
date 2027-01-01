// --- START OF FILE ChatScreens.tsx ---

import React, { useEffect, useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  View,
  FlatList,
  StyleSheet,
  Platform,
  BackHandler,
  Keyboard,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '@/src/store/authStore';
import {
  getConversationListGeneration,
  invalidateConversationList,
  subscribeConversationListGeneration,
  useConversationPages,
  useConversationSummary,
} from '../services/conversationQueries';
import { ChatContainer } from '../components/ChatContainer';
import { GlassEmpty } from '@/src/components/glass';
import { ChatListItem } from '../components/ChatListItem';
import { ChatListItemSkeleton } from '@/src/components/common';
import { useI18n } from '@/src/lib/i18n';
import { spacing, sharedStyles } from '@/src/lib/theme';
import { getMultiRowContentPaddingTop } from '@/src/lib/headerLayout';
import { usePullToRefresh } from '@/src/lib/usePullToRefresh';
import { useAnimatedRef } from 'react-native-reanimated';
import { PullRefreshFrame } from '@/src/components/common/PullRefreshIndicator';
import type { Conversation } from '@/src/types/database';

const extractConversationKey = (conversation: Conversation) => conversation.id;

export function ChatListScreenComponent({
  onOpenConversation,
  onOpenNotifications,
  search = '',
  isLoading = false,
  initialScrollOffset = 0,
  onScrollOffsetChange,
}: {
  onOpenConversation: (id: string) => void;
  onOpenNotifications: () => void;
  search?: string;
  isLoading?: boolean;
  initialScrollOffset?: number;
  onScrollOffsetChange?: (offset: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((s) => s.me.id);
  const [cursors, setCursors] = React.useState<(string | undefined)[]>([undefined]);
  const generation = useSyncExternalStore(
    useCallback((listener) => subscribeConversationListGeneration(userId, listener), [userId]),
    useCallback(() => getConversationListGeneration(userId), [userId]),
    useCallback(() => 0, [])
  );
  const [cursorGeneration, setCursorGeneration] = React.useState(generation);
  const activeCursors = cursorGeneration === generation ? cursors : [undefined];
  const pageQueries = useConversationPages(userId, activeCursors);
  const refresh = usePullToRefresh(userId, useCallback(() => invalidateConversationList(userId), [userId]));
  const conversations = useMemo(() => {
    const seen = new Set<string>();
    return pageQueries.flatMap((query) => query.data?.items ?? []).filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [pageQueries]);
  const lastPage = pageQueries.at(-1)?.data;
  const storeHasMore = Boolean(lastPage?.hasMore && lastPage.nextCursor);
  const queryIsLoading = Boolean(pageQueries[0]?.isLoading || (pageQueries.length > 1 && pageQueries.at(-1)?.isLoading));
  const listIsLoading = isLoading || Boolean(pageQueries[0]?.isLoading);
  const { t } = useI18n();

  const flatListRef = useAnimatedRef<FlatList<Conversation>>();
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

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return conversations;
    return conversations.filter((conversation) =>
      conversation.title.toLowerCase().includes(query)
    );
  }, [conversations, search]);

  const onSelectConversation = useCallback(
    (conversationId: string) => onOpenConversation(conversationId),
    [onOpenConversation]
  );

  const renderItem = useCallback(
    ({ item }: { item: Conversation }) => (
      <ChatListItem
        conversation={item}
        conversationId={item.id}
        onSelectConversation={onSelectConversation}
      />
    ),
    [onSelectConversation]
  );

  const handleEndReached = useCallback(() => {
    const nextCursor = lastPage?.nextCursor;
    if (!refresh.refreshing && storeHasMore && !queryIsLoading && nextCursor) {
      setCursorGeneration(generation);
      setCursors((current) => {
        const base = cursorGeneration === generation ? current : [undefined];
        return base.includes(nextCursor) ? base : [...base, nextCursor];
      });
    }
  }, [lastPage?.nextCursor, queryIsLoading, storeHasMore, generation, cursorGeneration, refresh.refreshing]);

  const contentContainerStyle = useMemo(
    () => [
      styles.listContent,
      {
        paddingTop: getMultiRowContentPaddingTop(insets.top),
        paddingBottom: spacing.bottomNavClearance + insets.bottom,
      },
    ],
    [insets.top, insets.bottom]
  );

  const emptyComponent = useMemo(() => {
    if (listIsLoading) {
      return (
        <View>
          <ChatListItemSkeleton />
          <ChatListItemSkeleton />
          <ChatListItemSkeleton />
          <ChatListItemSkeleton />
        </View>
      );
    }
    if (filtered.length === 0) {
      return (
        <GlassEmpty
          icon="MessageCircle"
          title={t('chat.noCommsLogs')}
          subtitle={t('chat.noCommsLogsSub')}
        />
      );
    }
    return undefined;
  }, [filtered.length, listIsLoading, t]);

  return (
    <View style={styles.container}>
      <PullRefreshFrame listRef={flatListRef} {...refresh}>
        <FlatList
          ref={flatListRef}
          contentOffset={initialOffset}
          scrollEventThrottle={100}
          bounces={false}
          overScrollMode="never"
          contentInsetAdjustmentBehavior="never"
          onScroll={handleScroll}
          data={listIsLoading ? [] : filtered}
          keyExtractor={extractConversationKey}
          renderItem={renderItem}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={contentContainerStyle}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          updateCellsBatchingPeriod={50}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          ListEmptyComponent={emptyComponent}
          onEndReached={handleEndReached}
          onEndReachedThreshold={0.4}
        />
      </PullRefreshFrame>
    </View>
  );
}

export const ChatListScreen = React.memo(ChatListScreenComponent);

export function ConversationScreenComponent({
  conversationId,
  onBack,
}: {
  conversationId: string;
  onBack: () => void;
}) {
  const me = useAuthStore((s) => s.me);
  const conv = useConversationSummary(me.id, conversationId).data;

  useEffect(() => {
    Keyboard.dismiss();
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => {
      Keyboard.dismiss();
      sub.remove();
    };
  }, [onBack]);

  if (!conv) return null;

  return (
    <View style={styles.container}>
      <ChatContainer
        conversationId={conversationId}
        isGroupChat={conv.type === 'group'}
        currentUserId={me.id || 'me'}
        onBack={onBack}
      />
    </View>
  );
}

export const ConversationScreen = React.memo(ConversationScreenComponent);

const styles = StyleSheet.create({
  container: {
    ...sharedStyles.screenContainer,
  },
  listContent: {
    paddingHorizontal: spacing.screenPadding,
    paddingBottom: spacing.bottomNavClearance,
    gap: spacing.sm,
  },
});
