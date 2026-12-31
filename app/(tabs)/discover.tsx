import React, { useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { DiscoverScreen, DiscoverHeader, type DiscoverScreenHandle } from '@/src/features/discover';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { useAuthStore } from '@/src/store/authStore';
import { useEkipStore } from '@/src/store/ekipStore';
import { useNotificationStore } from '@/src/store/notificationStore';
import { useUnreadNotificationCount } from '@/src/features/notifications/services/notificationQueries';

export default function DiscoverRoute() {
  const router = useRouter();
  const me = useAuthStore((s) => s.me);
  const unreadCount = useUnreadNotificationCount(me.id).data ?? 0;
  const openNotifications = useNotificationStore((s) => s.openSheet);
  const upsertGroup = useEkipStore((s) => s.upsertGroup);
  const [search, setSearch] = useState('');
  const discoverRef = useRef<DiscoverScreenHandle>(null);

  if (!me.id) return null;

  return (
    <ScreenLayout
      sharedBackground
      header={
        <DiscoverHeader
          user={me}
          unreadCount={unreadCount}
          search={search}
          onChangeSearch={setSearch}
          hasActiveFilters={false}
          onOpenFilters={() => discoverRef.current?.openFilters()}
          onOpenNotifications={openNotifications}
          onOpenOwnProfile={() => router.navigate('/(tabs)/profile')}
        />
      }
    >
      <DiscoverScreen
        ref={discoverRef}
        search={search}
        onChangeSearch={setSearch}
        onOpenGroup={(g) => {
          upsertGroup(g);
          router.push({ pathname: '/group/[id]', params: { id: g.id } });
        }}
        onOpenProfile={(uid) => uid === 'me' ? router.navigate('/(tabs)/profile') : router.push({ pathname: '/profile/[id]', params: { id: uid } })}
        onOpenOwnProfile={() => router.navigate('/(tabs)/profile')}
        onOpenAI={() => router.push('/ai')}
        onOpenNotifications={openNotifications}
      />
    </ScreenLayout>
  );
}
