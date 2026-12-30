import React from 'react';
import { LocationScreen, SettingsHeader } from '@/src/features/settings';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { useI18n } from '@/src/lib/i18n';
import { useRouteBack } from '@/src/lib/useRouteBack';

export default function LocationRoute() {
  const goBack = useRouteBack();
  const { t } = useI18n();

  return (
    <ScreenLayout header={<SettingsHeader onBack={goBack} title={t('settings.headerLocation')} />}>
      <LocationScreen onBack={goBack} />
    </ScreenLayout>
  );
}
