import React, { useCallback } from 'react';
import { useRouter } from 'expo-router';
import { SettingsScreen, SettingsHeader } from '@/src/features/settings';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { useI18n } from '@/src/lib/i18n';
import { useAuthStore } from '@/src/store/authStore';
import { useNotificationStore } from '@/src/store/notificationStore';
import { useRouteBack } from '@/src/lib/useRouteBack';

export default function SettingsIndexRoute() {
  const router = useRouter();
  const goBack = useRouteBack();
  const { t } = useI18n();
  const logout = useAuthStore((s) => s.logout);
  const openNotifications = useNotificationStore((s) => s.openSheet);

  const handleSignOut = useCallback(async () => {
    await logout();
    router.replace('/auth');
  }, [logout, router]);

  return (
    <ScreenLayout header={<SettingsHeader onBack={goBack} title={t('settings.headerSettings')} />}>
      <SettingsScreen
        onBack={goBack}
        onOpenPlans={() => router.push('/settings/plans')}
        onOpenPersonalInfo={() => router.push('/settings/personal-info')}
        onOpenVerification={() => router.push('/settings/verification')}
        onOpenPrivacy={() => router.push('/settings/privacy')}
        onOpenSecurity={() => router.push('/settings/security')}
        onOpenNotifications={openNotifications}
        onOpenLocation={() => router.push('/settings/location')}
        onOpenChatTheme={() => router.push('/settings/chat-theme')}
        onOpenOnboarding={() => router.push('/onboarding')}
        onSignOut={handleSignOut}
      />
    </ScreenLayout>
  );
}
