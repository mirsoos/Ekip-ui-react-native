import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityScreen, ActivityHeader } from '@/src/features/activity';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { useAuthStore } from '@/src/store/authStore';
import { useEkipStore } from '@/src/store/ekipStore';
import { useNotificationStore } from '@/src/store/notificationStore';
import { useUnreadNotificationCount } from '@/src/features/notifications/services/notificationQueries';

export default function ActivityRoute() {
  const router = useRouter();
  const me = useAuthStore((s) => s.me);
  const upsertGroup = useEkipStore((s) => s.upsertGroup);
  const unreadCount = useUnreadNotificationCount(me.id).data ?? 0;
  const openNotifications = useNotificationStore((s) => s.openSheet);
  const [tab, setTab] = useState('created');

  return (
    <ScreenLayout
      sharedBackground
      header={
        <ActivityHeader
          user={me}
          unreadCount={unreadCount}
          tab={tab}
          onChangeTab={setTab}
          onOpenNotifications={openNotifications}
          onOpenOwnProfile={() => router.navigate('/(tabs)/profile')}
        />
      }
    >
      <ActivityScreen
        tab={tab}
        onChangeTab={setTab}
        onOpenGroup={(g) => {
          upsertGroup(g);
          router.push({ pathname: '/group/[id]', params: { id: g.id } });
        }}
        onOpenProfile={(uid) => router.push({ pathname: '/profile/[id]', params: { id: uid } })}
        onOpenNotifications={openNotifications}
      />
    </ScreenLayout>
  );
}
