import { Code } from '@connectrpc/connect';
import { create } from 'zustand';
import { authService } from '../features/auth/services/authService';
import { grpcClients, parseGrpcError, sessionStorage, setAuthLifecycleHandlers } from '../services/grpc';
import { storageService } from '../services/storage/storageService';
import { pushTokenService } from '../services/pushTokenService';
import { useNotificationStore } from './notificationStore';
import { useUserStore } from './userStore';
import { useEkipStore } from './ekipStore';
import { useChatStore } from '../features/chat/store/chatStore';
import { clearSessionQueryCache } from '../services/queryClient';
import { stopEkipRealtime } from '../services/ekipRealtime';
import type { Profile } from '../types/database';

const ONBOARDED_KEY = 'ekip.auth.onboarded';
const onboardingKey = (userId: string) => `${ONBOARDED_KEY}.${userId}`;
const PROFILE_CACHE_KEY = 'ekip.auth.profile_cache';

export const EMPTY_PROFILE: Profile = {
  id: '',
  username: '',
  first_name: '',
  last_name: '',
  email: null,
  phone: null,
  gender: null,
  age: null,
  city: null,
  city_id: null,
  job: null,
  bio: null,
  avatar_url: null,
  banner_url: null,
  interests: null,
  personality_type: null,
  social_links: null,
  is_premium: false,
  is_verified: false,
  is_identity_verified: false,
  level: 1,
  xp: 0,
  xp_to_next: 100,
  honor_score: 0,
  reputation_level: 'Level 1',
  mood: null,
  created_at: '',
};

interface AuthState {
  me: Profile;
  isAuthenticated: boolean;
  isOnboarded: boolean;
  isHydrated: boolean;
  updateMe: (updates: Partial<Profile>) => void;
  setAuthenticated: (status: boolean) => void;
  setOnboarded: (status: boolean) => void;
  bootstrapSession: () => Promise<void>;
  completeAuth: (profile: Profile, options?: { isNewUser?: boolean }) => Promise<void>;
  completeOnboarding: () => Promise<void>;
  logout: () => Promise<void>;
  forceLogout: () => Promise<void>;
}

let bootstrapPromise: Promise<void> | null = null;
let activeSessionId: string | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  me: EMPTY_PROFILE,
  isAuthenticated: false,
  isOnboarded: false,
  isHydrated: false,

  updateMe: (updates) =>
    set((state) => {
      const next = { ...state.me, ...updates };
      if (state.isAuthenticated) {
        storageService.setSecureJSON(PROFILE_CACHE_KEY, next).catch(() => {});
      }
      return { me: next };
    }),

  setAuthenticated: (status) => set({ isAuthenticated: status }),
  setOnboarded: (status) => set({ isOnboarded: status }),

  bootstrapSession: async () => {
    if (get().isHydrated) return;
    if (bootstrapPromise) return bootstrapPromise;

    bootstrapPromise = (async () => {
      setAuthLifecycleHandlers({
        onUnauthorized: () => {
          void get().forceLogout();
        },
      });

      try {
        const [session, onboardedRaw, cachedProfile] = await Promise.all([
          sessionStorage.loadSession(),
          storageService.getSecureItem(ONBOARDED_KEY),
          storageService.getSecureJSON<Profile>(PROFILE_CACHE_KEY),
        ]);
        activeSessionId = session?.sessionId ?? null;

        if (!session) {
          set({
            me: EMPTY_PROFILE,
            isAuthenticated: false,
            isOnboarded: false,
            isHydrated: true,
          });
          return;
        }

        const saved = await storageService.getSecureItem(onboardingKey(session.userId));
        const isOnboarded = (saved ?? (cachedProfile?.id === session.userId ? onboardedRaw : null)) === '1';
        if (saved === null && isOnboarded) {
          await storageService.setSecureItem(onboardingKey(session.userId), '1');
        }

        try {
          const profile = await authService.fetchProfile(session.userId);
          await storageService.setSecureJSON(PROFILE_CACHE_KEY, profile);
          set({
            me: profile,
            isAuthenticated: true,
            isOnboarded: profile.has_completed_tour ?? isOnboarded,
            isHydrated: true,
          });
          useNotificationStore.getState().fetchUnreadCount().catch(() => {});
        } catch (err) {
          const parsed = parseGrpcError(err);
          const temporary = parsed.isNetworkError || parsed.code === Code.Internal ||
            parsed.code === Code.ResourceExhausted || parsed.code === Code.Canceled;
          if (temporary && cachedProfile?.id === session.userId && sessionStorage.getCachedSession()?.sessionId === session.sessionId) {
            set({
              me: cachedProfile,
              isAuthenticated: true,
              isOnboarded: cachedProfile.has_completed_tour ?? isOnboarded,
              isHydrated: true,
            });
            return;
          }

          if (temporary) {
            set({ me: EMPTY_PROFILE, isAuthenticated: false, isOnboarded: false, isHydrated: true });
            return;
          }

          await Promise.all([
            sessionStorage.clearSession(),
            storageService.removeSecureItem(PROFILE_CACHE_KEY),
          ]);
          set({
            me: EMPTY_PROFILE,
            isAuthenticated: false,
            isOnboarded: false,
            isHydrated: true,
          });
        }
      } finally {
        bootstrapPromise = null;
      }
    })();

    return bootstrapPromise;
  },

  completeAuth: async (profile, options) => {
    const previousUserId = get().me.id;
    const newSession = sessionStorage.getCachedSession();
    const userChanged = Boolean(previousUserId && previousUserId !== profile.id);
    const sessionChanged = Boolean(newSession?.userId === profile.id && activeSessionId && activeSessionId !== newSession.sessionId);
    if (userChanged || sessionChanged) {
      await stopEkipRealtime();
      await Promise.all([
        clearSessionQueryCache(previousUserId || undefined),
        clearSessionQueryCache(profile.id),
      ]);
      useNotificationStore.getState().resetNotifications();
      useUserStore.getState().resetUser();
      useEkipStore.getState().resetEkip();
      useChatStore.getState().resetChatSession();
    } else {
      await clearSessionQueryCache(profile.id);
    }
    activeSessionId = newSession?.userId === profile.id ? newSession.sessionId : null;
    const isNewUser = options?.isNewUser ?? false;
    const isOnboarded = profile.has_completed_tour ?? (!isNewUser && (await storageService.getSecureItem(onboardingKey(profile.id))) === '1');

    await Promise.all([
      storageService.setSecureJSON(PROFILE_CACHE_KEY, profile),
      storageService.setSecureItem(onboardingKey(profile.id), isOnboarded ? '1' : '0'),
    ]);

    set({
      me: profile,
      isAuthenticated: true,
      isOnboarded,
      isHydrated: true,
    });
    useNotificationStore.getState().fetchUnreadCount().catch(() => {});
  },

  completeOnboarding: async () => {
    await grpcClients.user.completeOnboardingTour({});
    get().updateMe({ has_completed_tour: true });
    await storageService.setSecureItem(onboardingKey(get().me.id), '1');
    set({ isOnboarded: true });
  },

  logout: async () => {
    await stopEkipRealtime();
    await pushTokenService.clearCurrentDeviceToken().catch(() => {});
    let logoutError: unknown;
    try {
      await authService.logout();
    } catch (error) {
      logoutError = error;
    } finally {
      activeSessionId = null;
      await clearSessionQueryCache(get().me.id).catch(() => {});
      await Promise.all([
        storageService.removeSecureItem(PROFILE_CACHE_KEY),
        storageService.removeSecureItem(ONBOARDED_KEY),
      ]).catch(() => {});
      useNotificationStore.getState().resetNotifications();
      useUserStore.getState().resetUser();
      useEkipStore.getState().resetEkip();
      useChatStore.getState().resetChatSession();
      set({ me: EMPTY_PROFILE, isAuthenticated: false, isOnboarded: false });
    }
    if (logoutError) throw logoutError;
  },

  forceLogout: async () => {
    await stopEkipRealtime();
    activeSessionId = null;
    await clearSessionQueryCache().catch(() => {});
    await Promise.all([
      sessionStorage.clearSession(),
      storageService.removeSecureItem(PROFILE_CACHE_KEY),
      storageService.removeSecureItem(ONBOARDED_KEY),
    ]).catch(() => {});
    useNotificationStore.getState().resetNotifications();
    useUserStore.getState().resetUser();
    useEkipStore.getState().resetEkip();
    useChatStore.getState().resetChatSession();
    set({
      me: EMPTY_PROFILE,
      isAuthenticated: false,
      isOnboarded: false,
    });
  },
}));
