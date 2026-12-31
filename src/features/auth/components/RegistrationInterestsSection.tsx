import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FormSection } from '@/src/components/common/FormLayout';
import { GlassInput } from '@/src/components/glass';
import { InterestChoice } from '@/src/components/common/InterestChoice';
import { allInterests } from '@/src/lib/demoData';
import { interestIcons } from '@/src/lib/interestIcons';
import { spacing, useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';

export function RegistrationInterestsSection({
  selected,
  onToggle,
}: {
  selected: string[];
  onToggle: (interest: string) => void;
}) {
  const { colors } = useTheme();
  const { t, language, textAlign, rowDir } = useI18n();
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase(language);
    return normalized
      ? allInterests.filter((interest) => interest.toLocaleLowerCase(language).includes(normalized))
      : allInterests;
  }, [language, query]);

  return (
    <FormSection title={t('auth.interestsSection')} subtitle={t('auth.interestsHint')} colors={colors} textAlign={textAlign}>
      <View style={[styles.countRow, { flexDirection: rowDir }]}>
        <Text style={[styles.count, { color: colors.textSecondary }]}>
          {t('edit.interestCount', { count: selected.length, total: allInterests.length })}
        </Text>
      </View>
      <GlassInput icon="Search" value={query} onChangeText={setQuery} placeholder={t('edit.searchInterests')} autoCapitalize="none" />
      {filtered.length ? (
        <View style={[styles.options, { flexDirection: rowDir }]}>
          {filtered.map((interest) => (
            <InterestChoice
              key={interest}
              label={interest}
              icon={interestIcons[interest] ?? 'Sparkles'}
              selected={selected.includes(interest)}
              style={styles.option}
              onPress={() => onToggle(interest)}
            />
          ))}
        </View>
      ) : (
        <Text style={[styles.notFound, { color: colors.textSecondary, textAlign }]}>{t('edit.interestsNotFound')}</Text>
      )}
    </FormSection>
  );
}

const styles = StyleSheet.create({
  countRow: { alignItems: 'center' },
  count: { fontSize: 12, fontWeight: '600' },
  options: { flexWrap: 'wrap', gap: spacing.sm },
  option: { width: '48%' },
  notFound: { fontSize: 12, lineHeight: 18 },
});
