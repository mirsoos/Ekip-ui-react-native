import { create } from 'zustand';
import {
  profileService,
  ViewerRelationStatusGrpc,
} from '../features/profile/services/profileService';
import type { Profile, Badge, Mission, Friendship } from '../types/database';

interface UserState {
  profiles: Profile[];
  profilesById: Record<string, Profile>;
  relationStatusById: Record<string, ViewerRelationStatusGrpc>;
  loadingProfileIds: Record<string, boolean>;
  badges: Badge[];
  missions: Mission[];
  friends: Friendship[];
  fetchProfile: (userId: string, force?: boolean) => Promise<Profile | null>;
  setRelationStatus: (userId: string, status: ViewerRelationStatusGrpc) => void;
  addFriend: (friendId: string) => void;
  updateFriend: (id: string, status: Friendship['status']) => void;
  resetUser: () => void;
}

let userSessionVersion = 0;

export const useUserStore = create<UserState>((set, get) => ({
  profiles: [],
  profilesById: {},
  relationStatusById: {},
  loadingProfileIds: {},
  badges: [],
  missions: [],
  friends: [],

  fetchProfile: async (userId, force = false) => {
    const requestVersion = userSessionVersion;
    if (!userId) return null;
    if (!force && get().profilesById[userId]) {
      return get().profilesById[userId];
    }

    set((state) => ({
      loadingProfileIds: { ...state.loadingProfileIds, [userId]: true },
    }));

    try {
      const { profile, viewerRelationStatus } = await profileService.getUserProfile(userId);
      if (requestVersion !== userSessionVersion) return null;
      set((state) => ({
        profilesById: { ...state.profilesById, [userId]: profile },
        relationStatusById: { ...state.relationStatusById, [userId]: viewerRelationStatus },
        loadingProfileIds: { ...state.loadingProfileIds, [userId]: false },
      }));
      return profile;
    } catch (err) {
      if (requestVersion !== userSessionVersion) return null;
      set((state) => ({
        loadingProfileIds: { ...state.loadingProfileIds, [userId]: false },
      }));
      throw err;
    }
  },

  setRelationStatus: (userId, status) =>
    set((state) => ({
      relationStatusById: { ...state.relationStatusById, [userId]: status },
    })),

  addFriend: (friendId) => {
    const existing = get().profilesById[friendId] ?? get().profiles.find((p) => p.id === friendId);
    if (!existing) return;
    const newFriend: Friendship = {
      id: `f-${Date.now()}`,
      user_id: 'me',
      friend_id: friendId,
      status: 'pending',
      created_at: new Date().toISOString(),
      profile: existing,
    };
    set((state) => ({
      friends: [newFriend, ...state.friends],
    }));
  },

  updateFriend: (id, status) =>
    set((state) => ({
      friends: state.friends.map((f) => (f.id === id ? { ...f, status } : f)),
    })),

  resetUser: () => {
    userSessionVersion++;
    set({
      profiles: [],
      profilesById: {},
      relationStatusById: {},
      loadingProfileIds: {},
      badges: [],
      missions: [],
      friends: [],
    });
  },
}));
