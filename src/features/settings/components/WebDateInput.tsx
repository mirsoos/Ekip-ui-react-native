import React from 'react';
import { radii, spacing, useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';

export function WebDateInput({
  value,
  onChangeText,
  label,
  minimumDate,
  maximumDate,
}: {
  value: string;
  onChangeText: (value: string) => void;
  label: string;
  minimumDate: string;
  maximumDate: string;
}) {
  const { colors, isDark } = useTheme();
  const { isRTL, language } = useI18n();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const wrapperStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: isRTL ? 'row-reverse' : 'row',
    minHeight: 48,
    alignItems: 'center',
    gap: spacing.sm,
    padding: `${spacing.xs}px ${spacing.md}px`,
    backgroundColor: colors.glassInputBg,
    border: `1px solid ${colors.glassBorder}`,
    borderRadius: radii.lg,
    cursor: 'pointer',
  };
  const inputStyle: React.CSSProperties = {
    flex: 1,
    minWidth: 0,
    height: 36,
    border: 'none',
    backgroundColor: 'transparent',
    color: colors.textPrimary,
    colorScheme: isDark ? 'dark' : 'light',
    fontSize: 14,
    fontFamily: 'inherit',
  };
  const openPickerFromSurface = (event: React.MouseEvent<HTMLDivElement>) => {
    const input = inputRef.current;
    if (!input || event.target === input) return;
    try {
      if (typeof input.showPicker === 'function') input.showPicker();
      else {
        input.focus();
        input.click();
      }
    } catch {
      input.focus();
      input.click();
    }
  };
  const openPickerFromInput = (event: React.MouseEvent<HTMLInputElement>) => {
    event.stopPropagation();
    const input = inputRef.current;
    if (!input || typeof input.showPicker !== 'function') return;
    try {
      input.showPicker();
    } catch {
      input.focus();
    }
  };

  return (
    <div role="group" style={wrapperStyle} onClick={openPickerFromSurface}>
      <input
        ref={inputRef}
        aria-label={label}
        type="date"
        value={value}
        min={minimumDate}
        max={maximumDate}
        lang={language === 'fa' ? 'fa-IR' : 'en-US'}
        dir={isRTL ? 'rtl' : 'ltr'}
        onChange={event => onChangeText(event.currentTarget.value)}
        onClick={openPickerFromInput}
        style={inputStyle}
      />
    </div>
  );
}
