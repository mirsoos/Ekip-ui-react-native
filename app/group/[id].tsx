import React, { useEffect, useRef, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter, Redirect } from 'expo-router';
import { EkipDetail, EkipDetailHeader, type EkipDetailHandle } from '@/src/features/ekip';
import { ekipService } from '@/src/features/ekip/services/ekipService';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { useEkipStore } from '@/src/store/ekipStore';

export default function GroupDetailRoute() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = typeof id === 'string' ? id : id?.[0];
  const group = useEkipStore((s) => s.groups.find((g) => g.id === groupId));
  const upsertGroup = useEkipStore((s) => s.upsertGroup);
  const detailRef = useRef<EkipDetailHandle>(null);
  const [loading, setLoading] = useState(!group);
  const requestedIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!groupId || requestedIdRef.current === groupId) return;
    requestedIdRef.current = groupId;
    let cancelled = false;
    (async () => {
      try {
        const fresh = await ekipService.getEkipDetails(groupId);
        if (!cancelled) upsertGroup(fresh);
      } catch {
        // Keep the cached group (if any) when detail lookup fails.
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [groupId, upsertGroup]);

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
