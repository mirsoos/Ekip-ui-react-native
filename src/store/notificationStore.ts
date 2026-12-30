import { create } from 'zustand';
import { queryClient } from '../services/queryClient';
import { sessionStorage } from '../services/grpc/sessionStorage';
import type { Notification } from '../types/database';
import { addLocalNotification, insertRealtimeNotification, notificationUnreadCountOptions } from '../features/notifications/services/notificationQueries';

interface NotificationState {
  isSheetOpen: boolean;
  openSheet: () => void;
  closeSheet: () => void;
  fetchUnreadCount: () => Promise<void>;
  addNotification: (n: Omit<Notification, 'id' | 'user_id' | 'created_at' | 'is_read'>) => void;
  receiveRealtimeNotification: (notification: Notification) => boolean;
  resetNotifications: () => void;
}

const currentUserId = () => sessionStorage.getCachedSession()?.userId ?? '';

export const useNotificationStore = create<NotificationState>((set) => ({
  isSheetOpen: false,
  openSheet: () => set({ isSheetOpen: true }),
  closeSheet: () => set({ isSheetOpen: false }),
  fetchUnreadCount: async () => {
    const userId = currentUserId();
    if (!userId) return;
    await queryClient.fetchQuery({ ...notificationUnreadCountOptions(userId), staleTime: 0 });
  },
  addNotification: (notification) => addLocalNotification(currentUserId(), notification),
  receiveRealtimeNotification: (notification) => insertRealtimeNotification(currentUserId(), notification),
  resetNotifications: () => {
    queryClient.removeQueries({
      predicate: (query) => query.queryKey.includes('notifications'),
    });
  },
}));
