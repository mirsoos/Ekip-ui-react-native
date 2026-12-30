import React, { useState } from 'react';
import { Animated } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ProfileScreen, ProfileHeader } from '@/src/features/profile';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { EMPTY_PROFILE, useAuthStore } from '@/src/store/authStore';
import { profileQueries } from '@/src/features/profile/services/profileQueries';

export default function UserProfileRoute() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useAuthStore((s) => s.me);
  const profileId = typeof id === 'string' ? id : id?.[0] || me.id;
  const isOwn = !profileId || profileId === 'me' || (Boolean(me.id) && profileId === me.id);

  const profileQuery = useQuery({
    ...profileQueries.userProfile(me.id || 'unavailable', profileId || 'unavailable'),
    enabled: Boolean(me.id && profileId && !isOwn),
  });
  const remoteProfile = profileQuery.data?.profile;
  const profile = isOwn ? me : (remoteProfile ?? EMPTY_PROFILE);
  const [scrollY] = useState(() => new Animated.Value(0));

  return (
    <ScreenLayout
      header={
        <ProfileHeader
          profile={profile}
          isOwnProfile={isOwn}
          onBack={() => router.back()}
          onOpenSettings={() => router.push('/settings')}
          scrollY={scrollY}
        />
      }
    >
      <ProfileScreen
        userId={profileId}
        isOwnProfile={isOwn}
        isLoading={!isOwn && profileQuery.isLoading && !remoteProfile}
        onBack={() => router.back()}
        onOpenGroup={(g) => router.push({ pathname: '/group/[id]', params: { id: g.id } })}
        onOpenProfile={(uid) => router.push({ pathname: '/profile/[id]', params: { id: uid } })}
        onOpenSettings={() => router.push('/settings')}
        onOpenPersonalInfo={() => router.push('/settings/personal-info')}
        onOpenVerification={() => router.push('/settings/verification')}
        scrollY={scrollY}
      />
    </ScreenLayout>
  );
}
