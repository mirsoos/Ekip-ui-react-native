import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { GlassSheet } from '@/src/components/common/Overlays';
import { GlassButton, GlassInput } from '@/src/components/glass';
import { Icons } from '@/src/lib/icons';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { parseGrpcError } from '@/src/services/grpc';
import { profileService } from '../services/profileService';

export function ProfileReviewSheet({
  open,
  targetUserId,
  onClose,
}: {
  open: boolean;
  targetUserId: string;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const { isRTL, language } = useI18n();
  const { showToast } = useToast();

  const [score, setScore] = useState(5);
  const [ekipId, setEkipId] = useState('');
  const [commentText, setCommentText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!targetUserId || !ekipId.trim() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await profileService.submitProfileReview({
        ekipId: ekipId.trim(),
        targetUserId,
        score,
        commentText,
      });
      showToast(isRTL ? 'امتیاز و نظر شما ثبت شد.' : 'Review submitted.', 'success');
      setCommentText('');
      onClose();
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <GlassSheet
      open={open}
      onClose={onClose}
      title={isRTL ? 'ثبت امتیاز و نظر' : 'Rate & Review User'}
    >
      <View style={styles.content}>
        <Text style={[styles.label, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
          {isRTL ? 'امتیاز (۱ تا ۵):' : 'Rating (1 to 5):'}
        </Text>

        <View style={[styles.starsRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          {[1, 2, 3, 4, 5].map((value) => {
            const active = value <= score;
            return (
              <TouchableOpacity
                key={value}
                activeOpacity={0.8}
                onPress={() => setScore(value)}
                style={[
                  styles.starBtn,
                  {
                    backgroundColor: active ? 'rgba(245, 158, 11, 0.18)' : colors.glassThinBg,
                    borderColor: active ? '#f59e0b' : colors.glassBorder,
                  },
                ]}
              >
                <Icons.Star
                  size={20}
                  color={active ? '#f59e0b' : colors.textTertiary}
                  fill={active ? '#f59e0b' : 'transparent'}
                />
              </TouchableOpacity>
            );
          })}
        </View>

        <GlassInput
          icon="Layers"
          placeholder={isRTL ? 'شناسه اکیپ مشترک (UUID)' : 'Shared Ekip ID (UUID)'}
          value={ekipId}
          onChangeText={setEkipId}
          autoCapitalize="none"
        />

        <GlassInput
          placeholder={isRTL ? 'نظر شما (اختیاری)...' : 'Comment (optional)...'}
          value={commentText}
          onChangeText={setCommentText}
          multiline
          numberOfLines={3}
        />

        <GlassButton
          variant="primary"
          fullWidth
          disabled={!ekipId.trim() || isSubmitting}
          onPress={handleSubmit}
        >
          {isSubmitting ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : isRTL ? (
            'ثبت امتیاز'
          ) : (
            'Submit Review'
          )}
        </GlassButton>
      </View>
    </GlassSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 12,
    paddingBottom: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  starsRow: {
    gap: 8,
    justifyContent: 'center',
  },
  starBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
