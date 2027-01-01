import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FloatingGlassHeader } from '@/src/components/common/FloatingGlassHeader';
import { LanguageSwitcherPill } from '@/src/components/common/LanguageSwitcherPill';
import { FormField } from '@/src/components/common/FormLayout';
import { GlassButton } from '@/src/components/glass';
import { getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { useI18n } from '@/src/lib/i18n';
import { radii, spacing, typography, useTheme } from '@/src/lib/theme';

export function AuthStep({ title, onBack, children }: React.PropsWithChildren<{
  title: string;
  onBack: () => void;
}>) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      <FloatingGlassHeader animated title={title} onBack={onBack} trailing={<LanguageSwitcherPill />} />
      <KeyboardAwareScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag" bottomOffset={spacing.xxl}
        contentContainerStyle={[styles.content, {
          paddingTop: getSinglePillContentPaddingTop(insets.top),
          paddingBottom: spacing.xxl + insets.bottom,
        }]}>
        {children}
      </KeyboardAwareScrollView>
    </View>
  );
}

function normalizeCode(raw: string) {
  return raw.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15))
    .replace(/\D/g, '').slice(0, 6);
}

export function CodeEntry({ value, onChange, identifier, busy, seconds, onSubmit, submitLabel, onResend }: {
  value: string;
  onChange: (code: string) => void;
  identifier?: string;
  busy: boolean;
  seconds: number;
  onSubmit: () => void;
  submitLabel: string;
  onResend?: () => void;
}) {
  const { colors } = useTheme();
  const { t, textAlign, language } = useI18n();
  const [focused, setFocused] = React.useState(false);
  const label = t('auth.codeLabel');
  const disabled = busy || value.length !== 6;

  return (
    <View style={styles.fields}>
      <FormField colors={colors} textAlign={textAlign} label={label}>
        {identifier && <Text style={[styles.destination, { color: colors.textSecondary, textAlign }]}>{identifier}</Text>}
        <TextInput accessibilityLabel={label} value={value} editable={!busy}
          onChangeText={raw => onChange(normalizeCode(raw))}
          keyboardType="number-pad" autoComplete="one-time-code"
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          onSubmitEditing={() => { if (!disabled) onSubmit(); }}
          placeholder="------" placeholderTextColor={colors.textTertiary}
          style={[styles.input, { color: colors.textPrimary, backgroundColor: colors.glassInputBg,
            borderColor: focused ? colors.glassBorderActive : colors.glassBorder }]} />
      </FormField>
      <GlassButton fullWidth size="lg" disabled={disabled} onPress={onSubmit}>
        {busy ? t('common.loading') : submitLabel}
      </GlassButton>
      {onResend && (
        <GlassButton variant="ghost" fullWidth disabled={busy || seconds > 0} onPress={onResend}>
          {seconds > 0 ? t('auth.resendIn', { seconds: seconds.toLocaleString(language) }) : t('auth.resendCode')}
        </GlassButton>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: spacing.screenPadding },
  fields: { gap: spacing.md },
  destination: { ...typography.body, writingDirection: 'ltr', marginBottom: spacing.sm },
  input: {
    ...typography.h2, textAlign: 'center', writingDirection: 'ltr', letterSpacing: spacing.sm,
    minHeight: spacing.headerBarHeight, borderWidth: 1, borderRadius: radii.lg,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.sm,
  },
});
