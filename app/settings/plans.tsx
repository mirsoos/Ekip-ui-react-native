import React from 'react';
import { PlansScreen, SettingsHeader } from '@/src/features/settings';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { useI18n } from '@/src/lib/i18n';
import { useRouteBack } from '@/src/lib/useRouteBack';

export default function PlansRoute() {
  const goBack = useRouteBack();
  const { t } = useI18n();

  return (
    <ScreenLayout header={<SettingsHeader onBack={goBack} title={t('settings.headerPlans')} />}>
      <PlansScreen onBack={goBack} />
    </ScreenLayout>
  );
}
