import React, { type ReactNode } from 'react';
import { FloatingGlassHeader } from '@/src/components/common/FloatingGlassHeader';
import { useI18n } from '@/src/lib/i18n';

export const SettingsHeader = React.memo(function SettingsHeader({
  onBack,
  title,
  trailing,
}: {
  onBack: () => void;
  title?: string;
  trailing?: ReactNode;
}) {
  const { t } = useI18n();
  const displayTitle = title ?? t('settings.title');

  return (
    <FloatingGlassHeader
      onBack={onBack}
      title={displayTitle}
      trailing={trailing}
    />
  );
});
