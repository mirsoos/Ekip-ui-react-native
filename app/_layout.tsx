import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AppState, View, StyleSheet, Platform, I18nManager } from 'react-native';
import { Stack, usePathname, useRouter, useSegments } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { useFonts } from 'expo-font';
import { QueryClientProvider } from '@tanstack/react-query';

import { ThemeProvider, useTheme, layout } from '@/src/lib/theme';
import { I18nProvider } from '@/src/lib/i18n';
import { AppDataProvider } from '@/src/lib/appData';
import { ToastProvider, useToast } from '@/src/lib/ToastContext';
import { ErrorBoundary as ReactErrorBoundary, DedicatedErrorSheet } from '@/src/components/common/ErrorBoundary';
import { AppChrome } from '@/src/components/common/AppChrome';
import { AuroraBackground } from '@/src/components/AuroraBackground';
import { NotificationsSheet } from '@/src/features/notifications';
import { Loading } from '@/src/features/auth';
import { useAuthStore } from '@/src/store/authStore';
import { useNotificationStore } from '@/src/store/notificationStore';
import { useChatStore } from '@/src/features/chat/store/chatStore';
import { invalidateConversationList, receiveRealtimeConversationMessage } from '@/src/features/chat/services/conversationQueries';
import { mapRealtimeNotification } from '@/src/features/notifications/services/notificationService';
import { refreshMembershipQueries } from '@/src/features/ekip/services/ekipQueries';
import { refreshFriendshipQueries } from '@/src/features/profile/services/profileQueries';
import { startEkipRealtime, stopEkipRealtime, type RealtimeChatMessagePayload } from '@/src/services/ekipRealtime';
import * as Notifications from 'expo-notifications';
import { pushTokenService } from '@/src/services/pushTokenService';
import { queryClient, queryKeys } from '@/src/services/queryClient';

if (Platform.OS !== 'web') {
  try {
    I18nManager.allowRTL(false);
    I18nManager.forceRTL(false);
  } catch {}
}

function NavigationGuard({ isLoading }: { isLoading: boolean }) {
  const segments = useSegments();
  const router = useRouter();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isOnboarded = useAuthStore((s) => s.isOnboarded);

  useEffect(() => {
    if (isLoading) return;

    const firstSegment = segments[0];
    const inAuth = firstSegment === 'auth';
    const inOnboarding = firstSegment === 'onboarding';

    if (!isAuthenticated) {
      if (!inAuth) {
        router.replace('/auth');
      }
    } else if (!isOnboarded) {
      if (!inOnboarding) {
        router.replace('/onboarding');
      }
    } else {
      if (inAuth || inOnboarding) {
        router.replace('/(tabs)/discover');
      }
    }
  }, [isAuthenticated, isOnboarded, segments, isLoading, router]);

  return <AppStack />;
}

const AppStack = React.memo(function AppStack() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: 'transparent' },
        animation: 'none',
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="index" />
      <Stack.Screen name="auth" />
      <Stack.Screen name="onboarding" />
      <Stack.Screen name="group/[id]" />
      <Stack.Screen name="chat/[id]" />
      <Stack.Screen name="profile/[id]" />
      <Stack.Screen name="settings/index" />
      <Stack.Screen name="settings/personal-info" />
      <Stack.Screen name="settings/verification" />
      <Stack.Screen name="settings/security" />
      <Stack.Screen name="settings/privacy" />
      <Stack.Screen name="settings/location" />
      <Stack.Screen name="settings/chat-theme" />
      <Stack.Screen name="settings/plans" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="ai" />
    </Stack>
  );
});

function MainLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);
  const { showToast } = useToast();
  const { isDark } = useTheme();
  const isSheetOpen = useNotificationStore((s) => s.isSheetOpen);
  const closeSheet = useNotificationStore((s) => s.closeSheet);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const bootstrapSession = useAuthStore((s) => s.bootstrapSession);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const currentUserId = useAuthStore((s) => s.me.id);
  const [fontsLoaded] = useFonts({
    IranianSans: require('../assets/fonts/IranianSans.ttf'),
    'Iranian Sans': require('../assets/fonts/IranianSans.ttf'),
    IRANSans: require('../assets/fonts/IRANSans.ttf'),
  });

  useEffect(() => {
    void bootstrapSession();
  }, [bootstrapSession]);

  const syncRealtimeState = useCallback(async () => {
    if (!currentUserId) return;
    refreshMembershipQueries(currentUserId);
    refreshFriendshipQueries(currentUserId);
    await useNotificationStore.getState().fetchUnreadCount().catch(() => {});
    if (currentUserId && (pathnameRef.current === '/notifications' || useNotificationStore.getState().isSheetOpen)) {
      await queryClient.invalidateQueries({
        queryKey: [...queryKeys.notifications.all(currentUserId), 'list'],
        refetchType: 'active',
      }).catch(() => {});
    }
    const activeConversationId = useChatStore.getState().activeConversationId;
    if (activeConversationId && currentUserId && pathnameRef.current === `/chat/${activeConversationId}`) {
      await useChatStore.getState().refreshConversationMessages(activeConversationId, currentUserId).catch(() => {});
    }
    if (pathnameRef.current === '/(tabs)/chat' || pathnameRef.current === '/chat') {
      await invalidateConversationList(currentUserId).catch(() => {});
    }
  }, [currentUserId]);

  const handleRealtimeChatMessage = useCallback((payload: RealtimeChatMessagePayload) => {
    if (!currentUserId) return;
    const active = useChatStore.getState().activeConversationId === payload.conversationId &&
      pathnameRef.current === `/chat/${payload.conversationId}`;
    const accepted = receiveRealtimeConversationMessage({
      ...payload,
      currentUserId,
      isActive: active,
    });
    if (accepted && active) {
      void useChatStore.getState()
        .refreshConversationMessages(payload.conversationId, currentUserId)
        .catch(() => {});
    }
  }, [currentUserId]);

  useEffect(() => {
    if (!isAuthenticated || !currentUserId) {
      void stopEkipRealtime();
      return;
    }

    const isSafeDeepLink = (path?: string | null) => {
      if (!path || !path.startsWith('/') || path.startsWith('//') || path.includes('\\') ||
        path.split(/[/?#]/).includes('..') || /^[a-z][a-z\d+.-]*:/i.test(path)) return false;
      const route = path.split(/[?#]/)[0];
      return /^\/(?:chat|group|profile)\/[^/]+$/.test(route) ||
        /^\/(?:notifications|ai|settings(?:\/[a-z-]+)?|(?:\(tabs\)\/)?(?:discover|activity|chat|profile))$/.test(route);
    };

    const handlers = {
      onNotification: (payload: Parameters<typeof mapRealtimeNotification>[0]) => {
        if (!payload?.id || !Number.isFinite(payload.type)) return;
        const notification = mapRealtimeNotification(payload, currentUserId);
        if (notification.type === 'group_request') refreshMembershipQueries(currentUserId);
        if (notification.type === 'friend_request') refreshFriendshipQueries(currentUserId);
        const inserted = useNotificationStore.getState().receiveRealtimeNotification(notification);
        if (!inserted) return;
        const message = [payload.title, payload.body].filter(Boolean).join(' — ');
        showToast(message || 'اعلان جدید', {
          type: 'info',
          icon: 'Bell',
          duration: 4200,
          onPress: () => {
            if (isSafeDeepLink(payload.deepLink)) router.push(payload.deepLink as never);
          },
        });
      },
      onChatMessage: handleRealtimeChatMessage,
      onReconnected: () => { void syncRealtimeState(); },
    };

    void startEkipRealtime(handlers);
    // Two visible browser windows can exchange focus without an AppState change.
    const onWindowFocus = () => {
      refreshFriendshipQueries(currentUserId);
      refreshMembershipQueries(currentUserId);
    };
    if (Platform.OS === 'web') window.addEventListener('focus', onWindowFocus);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void startEkipRealtime(handlers);
        void syncRealtimeState();
      }
    });
    return () => {
      subscription.remove();
      if (Platform.OS === 'web') window.removeEventListener('focus', onWindowFocus);
      void stopEkipRealtime();
    };
  }, [currentUserId, handleRealtimeChatMessage, isAuthenticated, router, showToast, syncRealtimeState]);

  useEffect(() => {
    if (!isAuthenticated || Platform.OS === 'web') return;
    void pushTokenService.syncCurrentDeviceToken();
    const subscription = Notifications.addPushTokenListener((token) => {
      void pushTokenService.updateToken(token.data);
    });
    return () => subscription.remove();
  }, [isAuthenticated]);

  const [isLoading, setIsLoading] = useState(true);
  const finishLoading = useCallback(() => setIsLoading(false), []);

  return (
    <AppChrome>
      <View
        nativeID="phone-container"
        style={[
          styles.phoneContainer,
          Platform.OS === 'web' && {
            boxShadow: isDark
              ? '0 0 60px rgba(0, 0, 0, 0.95), 0 0 0 1px rgba(255, 255, 255, 0.08)'
              : '0 0 40px rgba(0, 0, 0, 0.12), 0 0 0 1px rgba(0, 0, 0, 0.06)',
          },
        ]}
      >
        <AuroraBackground isDark={isDark} />
        <NavigationGuard isLoading={isLoading} />
        <NotificationsSheet
          open={isSheetOpen}
          onClose={closeSheet}
          onOpenConversation={(cid) => router.push({ pathname: '/chat/[id]', params: { id: cid } })}
          onOpenGroup={(g) => router.push({ pathname: '/group/[id]', params: { id: g.id } })}
          onOpenSettings={() => router.push('/settings')}
        />
        {isLoading && (
          <Loading
            minDuration={2000}
            onFinish={finishLoading}
            canFinish={(fontsLoaded || Platform.OS === 'web') && isHydrated}
          />
        )}
      </View>
    </AppChrome>
  );
}

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  const router = useRouter();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <I18nProvider>
          <ThemeProvider>
            <DedicatedErrorSheet
              error={error}
              onRetry={retry}
              onGoHome={() => router.replace('/(tabs)/discover')}
            />
          </ThemeProvider>
        </I18nProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <I18nProvider>
          <ThemeProvider>
            <AppDataProvider>
              <ToastProvider>
                <BottomSheetModalProvider>
                  <KeyboardProvider preload={false}>
                    <ReactErrorBoundary>
                      <MainLayout />
                    </ReactErrorBoundary>
                  </KeyboardProvider>
                </BottomSheetModalProvider>
              </ToastProvider>
            </AppDataProvider>
          </ThemeProvider>
        </I18nProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  phoneContainer: {
    flex: 1,
    position: 'relative',
    maxWidth: Platform.OS === 'web' ? layout.webAppMaxWidth : undefined,
    width: '100%',
    alignSelf: 'center',
    overflow: 'hidden',
  },
});
