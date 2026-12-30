import React, { useRef } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { EkipDetail, EkipDetailHeader, type EkipDetailHandle } from '@/src/features/ekip';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { useEkipStore } from '@/src/store/ekipStore';
import { useAuthStore } from '@/src/store/authStore';
import { ekipQueryKeys, useEkipDetails } from '@/src/features/ekip/services/ekipQueries';
import { queryClient } from '@/src/services/queryClient';

export default function GroupDetailRoute() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = typeof id === 'string' ? id : id?.[0];
  const userId = useAuthStore((s) => s.me.id);
  const cachedGroup = useEkipStore((s) => s.groups.find((g) => g.id === groupId));
  const detailRef = useRef<EkipDetailHandle>(null);
  const detailQuery = useEkipDetails(userId, groupId ?? '');
  const group = detailQuery.data ?? cachedGroup;

  useFocusEffect(React.useCallback(() => {
    if (!userId || !groupId) return;
    void queryClient.refetchQueries({ queryKey: ekipQueryKeys.details(userId, groupId), exact: true, type: 'active' });
  }, [groupId, userId]));

  const loading = !group && detailQuery.isPending;

  if (!group && !loading) return <Redirect href="/(tabs)/discover" />;

  if (!group) {
    return (
      <ScreenLayout header={<EkipDetailHeader group={undefined as any} onBack={() => router.back()} />}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator />
        </View>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout
      header={<EkipDetailHeader group={group} onBack={() => router.back()} onShare={() => detailRef.current?.openShare()} />}
    >
      <EkipDetail
        ref={detailRef}
        group={group}
        onBack={() => router.back()}
        onOpenProfile={(uid) => router.push({ pathname: '/profile/[id]', params: { id: uid } })}
        onOpenChat={(cid) => router.push({ pathname: '/chat/[id]', params: { id: cid } })}
      />
    </ScreenLayout>
  );
}
