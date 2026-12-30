import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { GlassSheet } from '@/src/components/common/Overlays';
import { GlassButton, GlassInput } from '@/src/components/glass';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { parseGrpcError } from '@/src/services/grpc';
import { useAuthStore } from '@/src/store/authStore';
import { useProfileActivityMutations } from '../services/profileActivityQueries';
import {
  ReportReasonCategory,
  ReportTargetType,
  type ReportReasonCategoryValue,
} from '../services/profileService';

const REPORT_REASONS: { value: ReportReasonCategoryValue; fa: string; en: string }[] = [
  { value: ReportReasonCategory.FAKE_PROFILE, fa: 'پروفایل جعلی', en: 'Fake Profile' },
  { value: ReportReasonCategory.HARASSMENT, fa: 'مزاحمت و آزار', en: 'Harassment' },
  { value: ReportReasonCategory.SCAM, fa: 'کلاهبرداری', en: 'Scam' },
  { value: ReportReasonCategory.SPAM, fa: 'اسپم و تبلیغات', en: 'Spam' },
  { value: ReportReasonCategory.INAPPROPRIATE_CONTENT, fa: 'محتوای نامناسب', en: 'Inappropriate Content' },
  { value: ReportReasonCategory.INSULT, fa: 'توهین و بی‌احترامی', en: 'Insult' },
  { value: ReportReasonCategory.SEXUAL_CONTENT, fa: 'محتوای غیراخلاقی', en: 'Sexual Content' },
];

export function AbuseReportSheet({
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
  const viewerId = useAuthStore((state) => state.me.id);
  const { submitAbuseReport } = useProfileActivityMutations(viewerId);

  const [reason, setReason] = useState<ReportReasonCategoryValue>(ReportReasonCategory.HARASSMENT);
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!targetUserId || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await submitAbuseReport.mutateAsync({
        targetId: targetUserId,
        targetType: ReportTargetType.USER_PROFILE,
        reason,
        description,
      });
      showToast(isRTL ? 'گزارش تخلف با موفقیت ثبت شد.' : 'Abuse report submitted.', 'success');
      setDescription('');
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
      title={isRTL ? 'گزارش تخلف کاربر' : 'Report User'}
    >
      <View style={styles.content}>
        <Text style={[styles.label, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
          {isRTL ? 'دلیل گزارش:' : 'Reason:'}
        </Text>

        <View style={[styles.chipsWrap, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          {REPORT_REASONS.map((item) => {
            const active = reason === item.value;
            return (
              <TouchableOpacity
                key={item.value}
                activeOpacity={0.8}
                onPress={() => setReason(item.value)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? 'rgba(239, 68, 68, 0.18)' : colors.glassThinBg,
                    borderColor: active ? '#ef4444' : colors.glassBorder,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? '#ef4444' : colors.textSecondary,
                    fontSize: 12,
                    fontWeight: active ? '700' : '500',
                  }}
                >
                  {item[language]}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <GlassInput
          placeholder={isRTL ? 'توضیحات تکمیلی (اختیاری)...' : 'Additional details (optional)...'}
          value={description}
          onChangeText={setDescription}
          multiline
          numberOfLines={3}
        />

        <GlassButton
          variant="danger"
          fullWidth
          disabled={isSubmitting}
          onPress={handleSubmit}
        >
          {isSubmitting ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : isRTL ? (
            'ارسال گزارش'
          ) : (
            'Submit Report'
          )}
        </GlassButton>
      </View>
    </GlassSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 14,
    paddingBottom: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  chipsWrap: {
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
  },
});
