import React from 'react';
import { ChatThemeScreen, SettingsHeader } from '@/src/features/settings';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { useI18n } from '@/src/lib/i18n';
import { useRouteBack } from '@/src/lib/useRouteBack';

export default function ChatThemeRoute() {
  const goBack = useRouteBack();
  const { t } = useI18n();

  return (
    <ScreenLayout header={<SettingsHeader onBack={goBack} title={t('settings.headerChatTheme')} />}>
      <ChatThemeScreen onBack={goBack} />
    </ScreenLayout>
  );
}
