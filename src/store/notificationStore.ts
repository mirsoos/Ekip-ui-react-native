import { create } from 'zustand';
import { notificationService } from '../features/notifications/services/notificationService';
import type { Notification } from '../types/database';

interface NotificationState {
  notifications: Notification[];
  unreadCount: number;
  isLoading: boolean;
  nextCursor?: string;
  hasMore: boolean;
  isSheetOpen: boolean;
  openSheet: () => void;
  closeSheet: () => void;
  fetchNotifications: (options?: { unreadOnly?: boolean }) => Promise<void>;
  fetchMoreNotifications: () => Promise<void>;
  fetchUnreadCount: () => Promise<void>;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  addNotification: (n: Omit<Notification, 'id' | 'user_id' | 'created_at' | 'is_read'>) => void;
  receiveRealtimeNotification: (notification: Notification) => boolean;
  resetNotifications: () => void;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  isLoading: false,
  nextCursor: undefined,
  hasMore: false,
  isSheetOpen: false,

  openSheet: () => set({ isSheetOpen: true }),
  closeSheet: () => set({ isSheetOpen: false }),

  fetchNotifications: async (options) => {
    set({ isLoading: true });
    try {
      const res = await notificationService.getNotifications({
        unreadOnly: options?.unreadOnly ?? false,
        pageSize: 20,
      });
      set({
        notifications: res.items,
        nextCursor: res.nextCursor,
        hasMore: res.hasMore,
        unreadCount: res.items.filter((n) => !n.is_read).length,
        isLoading: false,
      });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  fetchMoreNotifications: async () => {
    const { nextCursor, hasMore, isLoading, notifications } = get();
    if (!hasMore || isLoading || !nextCursor) return;
    set({ isLoading: true });
    try {
      const res = await notificationService.getNotifications({ cursor: nextCursor, pageSize: 20 });
      const existingIds = new Set(notifications.map((n) => n.id));
      const merged = [...notifications, ...res.items.filter((n) => !existingIds.has(n.id))];
      set({
        notifications: merged,
        nextCursor: res.nextCursor,
        hasMore: res.hasMore,
        unreadCount: merged.filter((n) => !n.is_read).length,
        isLoading: false,
      });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  fetchUnreadCount: async () => {
    const count = await notificationService.getUnreadCount();
    set({ unreadCount: count });
  },

  markNotificationRead: (id) => {
    const target = get().notifications.find((n) => n.id === id);
    if (!target || target.is_read) return;
    set((state) => ({
      notifications: state.notifications.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
      unreadCount: Math.max(0, state.unreadCount - 1),
    }));
    notificationService.markAsRead(id).catch(() => {
      // Revert optimistic update if the server call fails.
      set((state) => ({
        notifications: state.notifications.map((n) =>
          n.id === id ? { ...n, is_read: false } : n
        ),
        unreadCount: state.unreadCount + 1,
      }));
    });
  },

  markAllNotificationsRead: () => {
    const previous = get().notifications;
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, is_read: true })),
      unreadCount: 0,
    }));
    notificationService.markAllAsRead().catch(() => {
      set({ notifications: previous, unreadCount: previous.filter((n) => !n.is_read).length });
    });
  },

  addNotification: (n) => {
    const newNotif: Notification = {
      ...n,
      id: `n-${Date.now()}`,
      user_id: 'me',
      is_read: false,
      created_at: new Date().toISOString(),
    };
    set((state) => ({
      notifications: [newNotif, ...state.notifications],
      unreadCount: state.unreadCount + 1,
    }));
  },

  receiveRealtimeNotification: (notification) => {
    if (get().notifications.some((item) => item.id === notification.id)) return false;
    set((state) => ({
      notifications: [notification, ...state.notifications],
      unreadCount: state.unreadCount + 1,
    }));
    return true;
  },

  resetNotifications: () =>
    set({
      notifications: [],
      unreadCount: 0,
      nextCursor: undefined,
      hasMore: false,
      isLoading: false,
    }),
}));
