import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useI18n } from '@/src/lib/i18n';
import { spacing, useTheme } from '@/src/lib/theme';

export function DiscoverTrendsRow({
  terms,
  onSelect,
}: {
  terms: string[];
  onSelect: (term: string) => void;
}) {
  const { colors } = useTheme();
  const { isRTL } = useI18n();
  if (terms.length === 0) return null;

  return (
    <View style={styles.container}>
      <Text style={[styles.title, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
        {isRTL ? 'جست‌وجوهای پرطرفدار' : 'Trending searches'}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.terms, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}
      >
        {terms.map((term) => (
          <TouchableOpacity
            key={term}
            activeOpacity={0.75}
            onPress={() => onSelect(term)}
            style={[styles.chip, { backgroundColor: colors.glassThinBg, borderColor: colors.glassBorder }]}
          >
            <Text numberOfLines={1} style={[styles.chipText, { color: colors.textPrimary }]}>{term}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: spacing.md, paddingHorizontal: spacing.screenPadding },
  title: { fontSize: 12, fontWeight: '700', marginBottom: spacing.xs },
  terms: { gap: spacing.xs },
  chip: { maxWidth: 200, borderWidth: 1, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 7 },
  chipText: { fontSize: 12, fontWeight: '600' },
});
