import React, { useEffect, useState } from 'react';
import { Animated } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ProfileScreen, ProfileHeader } from '@/src/features/profile';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { EMPTY_PROFILE, useAuthStore } from '@/src/store/authStore';
import { useUserStore } from '@/src/store/userStore';

export default function UserProfileRoute() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useAuthStore((s) => s.me);
  const profileId = typeof id === 'string' ? id : id?.[0] || me.id;
  const isOwn = !profileId || profileId === 'me' || (Boolean(me.id) && profileId === me.id);

  const remoteProfile = useUserStore((s) => s.profilesById[profileId]);
  const isFetching = useUserStore((s) => Boolean(s.loadingProfileIds[profileId]));
  const fetchProfile = useUserStore((s) => s.fetchProfile);

  useEffect(() => {
    if (isOwn || !profileId) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) {
        void fetchProfile(profileId).catch(() => {});
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOwn, profileId, fetchProfile]);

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
        isLoading={!isOwn && isFetching && !remoteProfile}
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
