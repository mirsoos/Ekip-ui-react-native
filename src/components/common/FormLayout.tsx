import React from 'react';
import { Text, View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { GlassCard } from '@/src/components/glass';
import { spacing, useTheme } from '@/src/lib/theme';

type Palette = ReturnType<typeof useTheme>['colors'];

export function FormSection({
  title,
  subtitle,
  colors,
  textAlign,
  children,
}: {
  title: string;
  subtitle?: string;
  colors: Palette;
  textAlign: 'left' | 'right';
  children: React.ReactNode;
}) {
  return (
    <GlassCard style={styles.sectionCard}>
      <View style={styles.sectionHeading}>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary, textAlign }]}>{title}</Text>
        {subtitle ? <Text style={[styles.sectionSubtitle, { color: colors.textSecondary, textAlign }]}>{subtitle}</Text> : null}
      </View>
      <View style={styles.sectionFields}>{children}</View>
    </GlassCard>
  );
}

export function FormField({
  label,
  hint,
  colors,
  textAlign,
  style,
  children,
}: {
  label: string;
  hint?: string;
  colors: Palette;
  textAlign: 'left' | 'right';
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.formField, style]}>
      <Text style={[styles.fieldLabel, { color: colors.textSecondary, textAlign }]}>{label}</Text>
      {children}
      {hint ? <Text style={[styles.fieldHint, { color: colors.textTertiary, textAlign }]}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionCard: { padding: spacing.lg, gap: spacing.md },
  sectionHeading: { gap: spacing.xxs },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  sectionSubtitle: { fontSize: 12, lineHeight: 18 },
  sectionFields: { gap: spacing.md },
  formField: { gap: spacing.xs },
  fieldLabel: { fontSize: 13, fontWeight: '600' },
  fieldHint: { fontSize: 11, lineHeight: 16 },
});
