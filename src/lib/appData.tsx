import React, { createContext, useContext, useState, useCallback, useMemo, type ReactNode } from 'react';
import type {
  Profile, Group, GroupMember, GroupRequest, Message,
  Notification, Badge, Mission, Friendship,
} from '../types/database';
import { useAuthStore } from '../store/authStore';
import { useEkipStore } from '../store/ekipStore';
import { useUserStore } from '../store/userStore';
import { useNotificationMutations } from '../features/notifications/services/notificationMutations';
import { addLocalNotification } from '../features/notifications/services/notificationQueries';

interface AppData {
  me: Profile;
  profiles: Profile[];
  groups: Group[];
  members: GroupMember[];
  requests: GroupRequest[];
  messages: Record<string, Message[]>;
  badges: Badge[];
  missions: Mission[];
  friends: Friendship[];

  addGroup: (g: Group) => void;
  addRequest: (r: GroupRequest) => void;
  updateRequest: (id: string, status: GroupRequest['status']) => void;
  addMessage: (convId: string, body: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  addFriend: (friendId: string) => void;
  updateFriend: (id: string, status: Friendship['status']) => void;
  addNotification: (n: Omit<Notification, 'id' | 'user_id' | 'created_at' | 'is_read'>) => void;
  updateMe: (updates: Partial<Profile>) => void;
}

const AppDataContext = createContext<AppData | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  // Zustand Store integrations
  const me = useAuthStore((s) => s.me);
  const updateMe = useAuthStore((s) => s.updateMe);
  const { markAsRead, markAllAsRead } = useNotificationMutations(me.id);

  const groups = useEkipStore((s) => s.groups);
  const requests = useEkipStore((s) => s.requests);
  const addGroup = useEkipStore((s) => s.addGroup);
  const addRequest = useEkipStore((s) => s.addRequest);
  const updateRequest = useEkipStore((s) => s.updateRequest);

  const markNotificationRead = useCallback((id: string) => { void markAsRead(id).catch(() => {}); }, [markAsRead]);
  const markAllNotificationsRead = useCallback(() => { void markAllAsRead().catch(() => {}); }, [markAllAsRead]);
  const addNotification = useCallback((notification: Omit<Notification, 'id' | 'user_id' | 'created_at' | 'is_read'>) => {
    addLocalNotification(me.id, notification);
  }, [me.id]);

  const profiles = useUserStore((s) => s.profiles);
  const badges = useUserStore((s) => s.badges);
  const missions = useUserStore((s) => s.missions);
  const friends = useUserStore((s) => s.friends);
  const addFriend = useUserStore((s) => s.addFriend);
  const updateFriend = useUserStore((s) => s.updateFriend);

  const [messages] = useState<Record<string, Message[]>>({});
  const members = useMemo<GroupMember[]>(() => [], []);

  const addMessage = useCallback(
    (_convId: string, _body: string) => {
      // Messages are sent through the chat store / messaging gRPC service.
    },
    []
  );

  const value = useMemo(
    () => ({
      me,
      profiles,
      groups,
      members,
      requests,
      messages,
      badges,
      missions,
      friends,
      addGroup,
      addRequest,
      updateRequest,
      addMessage,
      markNotificationRead,
      markAllNotificationsRead,
      addFriend,
      updateFriend,
      addNotification,
      updateMe,
    }),
    [
      me,
      profiles,
      groups,
      members,
      requests,
      messages,
      badges,
      missions,
      friends,
      addGroup,
      addRequest,
      updateRequest,
      addMessage,
      markNotificationRead,
      markAllNotificationsRead,
      addFriend,
      updateFriend,
      addNotification,
      updateMe,
    ]
  );

  return (
    <AppDataContext.Provider value={value}>
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used within AppDataProvider');
  return ctx;
}
