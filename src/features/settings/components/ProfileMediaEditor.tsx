import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { GlassButton, GlassCard } from '@/src/components/glass';
import { Icon } from '@/src/lib/icons';
import { useI18n } from '@/src/lib/i18n';
import { radii, spacing, useTheme } from '@/src/lib/theme';
import { useToast } from '@/src/lib/ToastContext';
import { parseGrpcError } from '@/src/services/grpc';
import type { LocalMediaFile } from '@/src/features/auth/services/authService';
import { mediaService, MediaUsageContext } from '@/src/services/media/mediaService';
import { profileService } from '@/src/features/profile/services/profileService';

export type MediaEdits = Partial<Record<'avatar' | 'banner', LocalMediaFile | null>>;

export async function saveProfileMedia(
  edits: MediaEdits,
  persist?: (input: Parameters<typeof profileService.updateProfileMedia>[0]) => Promise<unknown>
) {
  if (!Object.keys(edits).length) return;
  const upload = async (file: LocalMediaFile | null | undefined, usageContext: typeof MediaUsageContext.USER_AVATAR | typeof MediaUsageContext.USER_BANNER) =>
    file ? (await mediaService.uploadMedia({ ...file, usageContext })).asset.id : undefined;
  const avatarAssetId = await upload(edits.avatar, MediaUsageContext.USER_AVATAR);
  const bannerAssetId = await upload(edits.banner, MediaUsageContext.USER_BANNER);
  const input = {
    avatarAssetId, bannerAssetId,
    clearAvatar: edits.avatar === null, clearBanner: edits.banner === null,
  };
  const saved = persist ? await persist(input) : await profileService.updateProfileMedia(input);
  if (!persist && !saved) throw new Error('Profile media was not saved');
}

export function ProfileMediaEditor({ avatar, banner, edits, onChange }: {
  avatar: string | null;
  banner: string | null;
  edits: MediaEdits;
  onChange: (edits: MediaEdits) => void;
}) {
  const { t, language, isRTL } = useI18n();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const pick = async (key: 'avatar' | 'banner') => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsEditing: true, aspect: key === 'avatar' ? [1, 1] : [16, 9],
      });
      if (!result.canceled) onChange({ ...edits, [key]: result.assets[0] });
    } catch (error) {
      showToast(parseGrpcError(error, language).message, 'error');
    }
  };
  const rowDir = isRTL ? 'row-reverse' : 'row';
  const getUri = (key: 'avatar' | 'banner') =>
    edits[key] === undefined ? (key === 'avatar' ? avatar : banner) : edits[key]?.uri;
  const undoRemoval = (key: 'avatar' | 'banner') => {
    const next = { ...edits };
    delete next[key];
    onChange(next);
  };

  return (
    <GlassCard style={styles.section}>
      <View style={styles.heading}>
        <Text style={[styles.title, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]}>
          {t('edit.mediaSection')}
        </Text>
        <Text style={[styles.hint, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
          {t('edit.mediaHint')}
        </Text>
      </View>
      {(['avatar', 'banner'] as const).map(key => {
        const uri = getUri(key);
        const isPendingRemoval = edits[key] === null;
        const title = t(key === 'avatar' ? 'edit.avatarTitle' : 'edit.bannerTitle');
        const previewStyle = key === 'avatar' ? styles.avatarPreview : styles.bannerPreview;
        return (
          <View key={key} style={[styles.mediaItem, { borderColor: colors.glassBorder }]}>
            <View style={[styles.preview, previewStyle, { backgroundColor: colors.glassThinBg, borderColor: colors.glassBorderStrong }]}>
              {uri ? (
                <Image source={{ uri }} style={styles.image} resizeMode="cover" />
              ) : (
                <View style={styles.emptyPreview}>
                  <Icon name={key === 'avatar' ? 'User' : 'Image'} size={key === 'avatar' ? 26 : 30} color={colors.textTertiary} />
                </View>
              )}
            </View>
            <View style={[styles.mediaInfo, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}>
              <Text style={[styles.mediaTitle, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]}>{title}</Text>
              <Text style={[styles.mediaStatus, { color: isPendingRemoval ? colors.danger : colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
                {isPendingRemoval ? t('edit.photoWillRemove') : uri ? t('edit.replacePhoto') : t('edit.photoMissing')}
              </Text>
            </View>
            <View style={[styles.actions, { flexDirection: rowDir }]}>
              <GlassButton size="sm" variant="secondary" style={styles.actionButton} onPress={() => pick(key)}>
                {uri && !isPendingRemoval ? t('edit.replacePhoto') : t('edit.choosePhoto')}
              </GlassButton>
              {uri && !isPendingRemoval ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={t('edit.removePhoto')}
                  activeOpacity={0.75}
                  onPress={() => onChange({ ...edits, [key]: null })}
                  style={[styles.removeButton, { borderColor: colors.glassBorder, backgroundColor: colors.glassThinBg }]}
                >
                  <Icon name="Trash" size={17} color={colors.danger} />
                </TouchableOpacity>
              ) : isPendingRemoval ? (
                <GlassButton size="sm" variant="ghost" onPress={() => undoRemoval(key)}>
                  {t('edit.restorePhoto')}
                </GlassButton>
              ) : null}
            </View>
          </View>
        );
      })}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  section: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  heading: {
    gap: spacing.xs,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  hint: {
    fontSize: 12,
    lineHeight: 18,
  },
  mediaItem: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  preview: {
    borderWidth: 1,
    overflow: 'hidden',
    alignSelf: 'center',
  },
  avatarPreview: {
    width: 92,
    height: 92,
    borderRadius: radii.full,
  },
  bannerPreview: {
    width: '100%',
    height: 132,
    borderRadius: radii.md,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  emptyPreview: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaInfo: {
    gap: spacing.xxs,
  },
  mediaTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  mediaStatus: {
    fontSize: 12,
    lineHeight: 18,
  },
  actions: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  actionButton: {
    flex: 1,
  },
  removeButton: {
    width: 42,
    height: 42,
    borderWidth: 1,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
