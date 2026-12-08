import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassCard } from '@/src/components/glass';
import { Icons } from '@/src/lib/icons';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';

interface RegisterPreviewCardProps {
  username: string;
  firstName: string;
  lastName: string;
  cityLabel: string;
  job: string;
  birthDate: string;
  selectedAvatar: string | null;
  bannerUrl: string | null;
  selectedMood: string;
  selectedInterestsCount: number;
  onPickAvatar: () => void;
  onPickBanner: () => void;
}

export function RegisterPreviewCard({
  username,
  firstName,
  lastName,
  cityLabel,
  job,
  birthDate,
  selectedAvatar,
  bannerUrl,
  selectedMood,
  selectedInterestsCount,
  onPickAvatar,
  onPickBanner,
}: RegisterPreviewCardProps) {
  const { colors, isDark } = useTheme();
  const { isRTL } = useI18n();
  const fullName = `${firstName} ${lastName}`.trim();

  return (
    <View style={{ marginTop: 8 }}>
      <View style={[styles.previewSectionHeader, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
        <Text style={[styles.fieldLabel, { color: colors.textSecondary, marginBottom: 0 }]}>
          {isRTL ? 'پیش‌نمایش پروفایل شما' : 'Profile Preview'}
        </Text>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={onPickBanner}
          style={[
            styles.bannerActionBtn,
            {
              borderColor: colors.glassBorderStrong,
              backgroundColor: colors.glassThinBg,
              flexDirection: isRTL ? 'row-reverse' : 'row',
            },
          ]}
        >
          <Icons.Image size={14} color="#f472b6" style={{ marginHorizontal: 4 }} />
          <Text style={[styles.bannerActionText, { color: colors.textPrimary }]}>
            {bannerUrl
              ? isRTL
                ? 'تغییر بنر'
                : 'Change Banner'
              : isRTL
                ? 'انتخاب بنر از گالری'
                : 'Pick Banner'}
          </Text>
        </TouchableOpacity>
      </View>

      <GlassCard variant="thick" style={styles.previewCard}>
        <TouchableOpacity activeOpacity={0.85} onPress={onPickBanner} style={styles.previewBannerWrap}>
          {bannerUrl ? (
            <>
              <Image source={{ uri: bannerUrl }} style={styles.previewBannerImg} />
              <LinearGradient
                colors={['rgba(0,0,0,0.15)', 'transparent', 'rgba(0,0,0,0.65)']}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.bannerOverlayPill}>
                <Icons.Image size={12} color="#ffffff" />
                <Text style={styles.bannerOverlayPillText}>
                  {isRTL ? 'تغییر کاور' : 'Change Cover'}
                </Text>
              </View>
            </>
          ) : (
            <View
              style={[
                styles.previewBannerImg,
                styles.bannerEmptyWrap,
                { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)' },
              ]}
            >
              <Icons.Image size={20} color={colors.textTertiary} />
              <Text style={[styles.bannerEmptyText, { color: colors.textTertiary }]}>
                {isRTL ? 'انتخاب تصویر بنر از گالری (اختیاری)' : 'Add Banner from Gallery (Optional)'}
              </Text>
            </View>
          )}
        </TouchableOpacity>

        <View style={[styles.previewAvatarOverlap, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          <TouchableOpacity activeOpacity={0.85} onPress={onPickAvatar} style={styles.previewAvatarBtn}>
            {selectedAvatar ? (
              <Image source={{ uri: selectedAvatar }} style={styles.previewAvatar} />
            ) : (
              <View
                style={[
                  styles.previewAvatar,
                  styles.previewAvatarPlaceholder,
                  { backgroundColor: colors.glassThinBg },
                ]}
              >
                <Icons.User size={26} color={colors.textTertiary} strokeWidth={1.8} />
              </View>
            )}
            <View
              style={[
                styles.previewAvatarEditDot,
                { backgroundColor: '#ec4899', borderColor: colors.bgCanvas },
              ]}
            >
              <Icons.Camera size={11} color="#ffffff" strokeWidth={2.4} />
            </View>
          </TouchableOpacity>

          <View style={{ flex: 1, marginHorizontal: 12, justifyContent: 'flex-end', paddingBottom: 4 }}>
            <Text
              style={[
                styles.previewUsername,
                { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' },
              ]}
            >
              {fullName || `@${username || 'username'}`}
            </Text>
            <Text
              style={[
                styles.previewMeta,
                { color: colors.textTertiary, textAlign: isRTL ? 'right' : 'left' },
              ]}
            >
              @{username || 'username'}
              {cityLabel ? ` · ${cityLabel}` : ''}
              {job ? ` · ${job}` : ''}
              {birthDate ? ` · ${birthDate}` : ''}
            </Text>
          </View>
        </View>

        <View style={[styles.previewBadgeRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          <View style={[styles.previewBadgePill, { backgroundColor: 'rgba(236,72,153,0.18)' }]}>
            <Text style={{ fontSize: 14 }}>{selectedMood}</Text>
            <Text style={[styles.previewBadgeText, { color: '#ec4899', marginHorizontal: 4 }]}>
              {isRTL ? 'مود انتخابی' : 'Active Vibe'}
            </Text>
          </View>
          <View style={[styles.previewBadgePill, { backgroundColor: colors.glassThinBg }]}>
            <Text style={[styles.previewBadgeText, { color: colors.textSecondary }]}>
              {selectedInterestsCount} {isRTL ? 'علاقه انتخابی' : 'selected interests'}
            </Text>
          </View>
        </View>
      </GlassCard>
    </View>
  );
}

const styles = StyleSheet.create({
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  previewSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  bannerActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  bannerActionText: {
    fontSize: 11,
    fontWeight: '700',
  },
  previewCard: {
    borderRadius: 24,
    overflow: 'hidden',
    padding: 0,
  },
  previewBannerWrap: {
    position: 'relative',
    height: 100,
    width: '100%',
  },
  previewBannerImg: {
    width: '100%',
    height: '100%',
  },
  bannerEmptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    gap: 6,
  },
  bannerEmptyText: {
    fontSize: 11,
    fontWeight: '600',
  },
  bannerOverlayPill: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  bannerOverlayPillText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
  },
  previewAvatarOverlap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 14,
    marginTop: -30,
    zIndex: 10,
  },
  previewAvatarBtn: {
    position: 'relative',
  },
  previewAvatar: {
    width: 60,
    height: 60,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#ec4899',
  },
  previewAvatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewAvatarEditDot: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  previewUsername: {
    fontSize: 16,
    fontWeight: '800',
  },
  previewMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  previewBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.1)',
  },
  previewBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  previewBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
