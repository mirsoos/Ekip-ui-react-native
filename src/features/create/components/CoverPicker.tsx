import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { GlassButton } from '@/src/components/glass';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';

export function CoverPicker({
  selectedUrl,
  onUpload,
  isUploading,
}: {
  selectedUrl: string | null;
  onUpload: () => void;
  isUploading: boolean;
}) {
  const { colors } = useTheme();
  const { t, isRTL } = useI18n();
  return (
    <View style={{ gap: 8 }}>
      <Text style={[styles.label, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
        {t('create.coverImage')}
      </Text>

      <GlassButton
        variant="secondary"
        size="sm"
        icon="Image"
        onPress={onUpload}
        disabled={isUploading}
      >
        {t(isUploading ? 'common.loading' : 'create.uploadCover')}
      </GlassButton>

      {selectedUrl ? (
        <View style={styles.coverBox}>
          <Image source={{ uri: selectedUrl }} style={styles.image} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 2,
  },
  coverBox: {
    width: 90,
    height: 60,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
