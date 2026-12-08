import { create } from 'zustand';
import { authService } from '../features/auth/services/authService';
import { parseGrpcError, sessionStorage, setAuthLifecycleHandlers } from '../services/grpc';
import { storageService } from '../services/storage/storageService';
import type { Profile } from '../types/database';

const ONBOARDED_KEY = 'ekip.auth.onboarded';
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

        if (!session) {
          set({
            me: EMPTY_PROFILE,
            isAuthenticated: false,
            isOnboarded: false,
            isHydrated: true,
          });
          return;
        }

        const isOnboarded = onboardedRaw !== '0';

        try {
          const profile = await authService.fetchProfile(session.userId);
          await storageService.setSecureJSON(PROFILE_CACHE_KEY, profile);
          set({
            me: profile,
            isAuthenticated: true,
            isOnboarded,
            isHydrated: true,
          });
        } catch (err) {
          const parsed = parseGrpcError(err);
          if (!parsed.isUnauthenticated && parsed.isNetworkError && cachedProfile?.id === session.userId) {
            set({
              me: cachedProfile,
              isAuthenticated: true,
              isOnboarded,
              isHydrated: true,
            });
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
    const isNewUser = options?.isNewUser ?? false;
    const isOnboarded = !isNewUser;

    await Promise.all([
      storageService.setSecureJSON(PROFILE_CACHE_KEY, profile),
      storageService.setSecureItem(ONBOARDED_KEY, isOnboarded ? '1' : '0'),
    ]);

    set({
      me: profile,
      isAuthenticated: true,
      isOnboarded,
      isHydrated: true,
    });
  },

  completeOnboarding: async () => {
    await storageService.setSecureItem(ONBOARDED_KEY, '1');
    set({ isOnboarded: true });
  },

  logout: async () => {
    await authService.logout();
    await Promise.all([
      storageService.removeSecureItem(PROFILE_CACHE_KEY),
      storageService.removeSecureItem(ONBOARDED_KEY),
    ]);
    set({
      me: EMPTY_PROFILE,
      isAuthenticated: false,
      isOnboarded: false,
    });
  },

  forceLogout: async () => {
    await Promise.all([
      sessionStorage.clearSession(),
      storageService.removeSecureItem(PROFILE_CACHE_KEY),
      storageService.removeSecureItem(ONBOARDED_KEY),
    ]);
    set({
      me: EMPTY_PROFILE,
      isAuthenticated: false,
      isOnboarded: false,
    });
  },
}));
