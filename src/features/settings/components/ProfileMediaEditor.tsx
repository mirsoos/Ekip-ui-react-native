import React from 'react';
import { View, Image } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { GlassButton } from '@/src/components/glass';
import { useI18n } from '@/src/lib/i18n';
import { spacing } from '@/src/lib/theme';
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
  const { t, language } = useI18n();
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
  return <View style={{ gap: spacing.sm }}>
    {(['avatar', 'banner'] as const).map(key => {
      const uri = edits[key] === undefined ? (key === 'avatar' ? avatar : banner) : edits[key]?.uri;
      return <View key={key} style={{ gap: spacing.sm }}>
        {uri && <Image source={{ uri }} style={{ height: 96, width: key === 'avatar' ? 96 : '100%' }} />}
        <GlassButton onPress={() => pick(key)}>{t(key === 'avatar' ? 'edit.avatar' : 'edit.banner')}</GlassButton>
        {uri && <GlassButton onPress={() => onChange({ ...edits, [key]: null })}>{t('edit.remove')}</GlassButton>}
      </View>;
    })}
  </View>;
}
