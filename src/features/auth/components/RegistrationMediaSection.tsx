import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { GlassButton, GlassCard } from '@/src/components/glass';
import { Icon } from '@/src/lib/icons';
import { radii, spacing, useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import type { LocalMediaFile } from '../services/authService';
import { FormSection } from '@/src/components/common/FormLayout';

export function RegistrationMediaSection({
  avatar,
  banner,
  onPickAvatar,
  onPickBanner,
  onRemoveAvatar,
  onRemoveBanner,
}: {
  avatar: LocalMediaFile | null;
  banner: LocalMediaFile | null;
  onPickAvatar: () => void;
  onPickBanner: () => void;
  onRemoveAvatar: () => void;
  onRemoveBanner: () => void;
}) {
  const { colors } = useTheme();
  const { t, textAlign, rowDir } = useI18n();

  return (
    <FormSection title={t('edit.mediaSection')} subtitle={t('edit.mediaHint')} colors={colors} textAlign={textAlign}>
      <MediaItem
        title={t('edit.avatarTitle')}
        uri={avatar?.uri}
        kind="avatar"
        actionLabel={avatar ? t('edit.replacePhoto') : t('edit.choosePhoto')}
        removeLabel={t('edit.removePhoto')}
        emptyHint={t('auth.mediaOptional')}
        onPick={onPickAvatar}
        onRemove={onRemoveAvatar}
        colors={colors}
        rowDir={rowDir}
        textAlign={textAlign}
      />
      <MediaItem
        title={t('edit.bannerTitle')}
        uri={banner?.uri}
        kind="banner"
        actionLabel={banner ? t('edit.replacePhoto') : t('edit.choosePhoto')}
        removeLabel={t('edit.removePhoto')}
        emptyHint={t('auth.mediaOptional')}
        onPick={onPickBanner}
        onRemove={onRemoveBanner}
        colors={colors}
        rowDir={rowDir}
        textAlign={textAlign}
      />
    </FormSection>
  );
}

function MediaItem({
  title,
  uri,
  kind,
  actionLabel,
  removeLabel,
  emptyHint,
  onPick,
  onRemove,
  colors,
  rowDir,
  textAlign,
}: {
  title: string;
  uri?: string;
  kind: 'avatar' | 'banner';
  actionLabel: string;
  removeLabel: string;
  emptyHint: string;
  onPick: () => void;
  onRemove: () => void;
  colors: ReturnType<typeof useTheme>['colors'];
  rowDir: 'row' | 'row-reverse';
  textAlign: 'left' | 'right';
}) {
  const isAvatar = kind === 'avatar';
  return (
    <GlassCard variant="thin" style={styles.item}>
      <View style={[styles.itemHeader, { flexDirection: rowDir }]}>
        <View style={[styles.preview, isAvatar ? styles.avatar : styles.banner, { backgroundColor: colors.glassThinBg, borderColor: colors.glassBorderStrong }]}>
          {uri ? <Image source={{ uri }} style={styles.image} resizeMode="cover" /> : <Icon name={isAvatar ? 'User' : 'Image'} size={24} color={colors.textTertiary} />}
        </View>
        <View style={[styles.copy, { alignItems: textAlign === 'right' ? 'flex-end' : 'flex-start' }]}>
          <Text style={[styles.title, { color: colors.textPrimary, textAlign }]}>{title}</Text>
          <Text style={[styles.hint, { color: colors.textSecondary, textAlign }]}>
            {uri ? actionLabel : emptyHint}
          </Text>
        </View>
      </View>
      <View style={[styles.actions, { flexDirection: rowDir }]}>
        <GlassButton size="sm" variant="secondary" style={styles.actionButton} onPress={onPick}>
          {actionLabel}
        </GlassButton>
        {uri ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={removeLabel} activeOpacity={0.75} onPress={onRemove} style={[styles.removeButton, { borderColor: colors.glassBorder, backgroundColor: colors.glassThinBg }]}>
            <Icon name="Trash" size={17} color={colors.danger} />
          </TouchableOpacity>
        ) : null}
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  item: { padding: spacing.md, gap: spacing.md, borderRadius: radii.lg },
  itemHeader: { alignItems: 'center', gap: spacing.md },
  preview: { borderWidth: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 64, height: 64, borderRadius: radii.full },
  banner: { width: 88, height: 64, borderRadius: radii.md },
  image: { width: '100%', height: '100%' },
  copy: { flex: 1, gap: spacing.xxs },
  title: { fontSize: 14, fontWeight: '700' },
  hint: { fontSize: 12, lineHeight: 18 },
  actions: { alignItems: 'center', gap: spacing.sm },
  actionButton: { flex: 1 },
  removeButton: { width: 40, height: 40, borderWidth: 1, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
});
