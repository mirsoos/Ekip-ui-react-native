import React, { useCallback, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { PersonalInfoScreen, SettingsHeader } from '@/src/features/settings';
import { ScreenLayout } from '@/src/components/common/ScreenLayout';
import { useI18n } from '@/src/lib/i18n';
import { GlassButton } from '@/src/components/glass';
import { useRouteBack } from '@/src/lib/useRouteBack';

export default function PersonalInfoRoute() {
  const router = useRouter();
  const goBack = useRouteBack();
  const { t } = useI18n();
  const saveHandler = useRef<() => void>(() => {});
  const [isSaving, setIsSaving] = useState(false);
  const registerSaveAction = useCallback((handler: () => void, saving: boolean) => {
    saveHandler.current = handler;
    setIsSaving(saving);
  }, []);

  return (
    <ScreenLayout header={
      <SettingsHeader
        onBack={goBack}
        title={t('settings.headerPersonalInfo')}
        trailing={(
          <GlassButton
            size="sm"
            variant="secondary"
            icon="Check"
            disabled={isSaving}
            onPress={() => saveHandler.current()}
          >
            {t(isSaving ? 'edit.saving' : 'edit.saveShort')}
          </GlassButton>
        )}
      />
    }>
      <PersonalInfoScreen
        onBack={goBack}
        onOpenVerification={() => router.push('/settings/verification')}
        onSaveStateChange={registerSaveAction}
      />
    </ScreenLayout>
  );
}
