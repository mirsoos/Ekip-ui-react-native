import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { GlassSheet } from '@/src/components/common/Overlays';
import { GlassButton } from '@/src/components/glass';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { parseGrpcError } from '@/src/services/grpc';
import { authService, OtpPurpose, type OtpChannelValue } from '../services/authService';

export interface VerifyContactSheetProps {
  open: boolean;
  channel: OtpChannelValue;
  identifier: string;
  onVerified: (result: { channel: OtpChannelValue; identifier: string; verificationToken: string; expiresAtMs: number }) => void;
  onClose: () => void;
}

export function VerifyContactSheet({
  open,
  channel,
  identifier,
  onVerified,
  onClose,
}: VerifyContactSheetProps) {
  const { colors } = useTheme();
  const { t, isRTL, language } = useI18n();
  const { showToast } = useToast();

  const [code, setCode] = useState('');
  const [resendTimer, setResendTimer] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const sendOtp = useCallback(async () => {
    if (!identifier.trim()) return;
    setIsSending(true);
    try {
      const res = await authService.requestOtp({
        purpose: OtpPurpose.REGISTER_VERIFICATION,
        channel,
        identifier,
      });
      setResendTimer(res.retryAfterSeconds || 60);
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
      onCloseRef.current();
    } finally {
      setIsSending(false);
    }
  }, [channel, identifier, language, showToast]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) {
        setCode('');
        void sendOtp();
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, sendOtp]);

  useEffect(() => {
    if (!open || resendTimer <= 0) return;
    const interval = setInterval(() => {
      setResendTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [open, resendTimer]);

  const handleVerify = async () => {
    if (code.length < 6 || isVerifying) return;
    setIsVerifying(true);
    try {
      const res = await authService.verifyRegisterOtp({
        channel,
        identifier,
        code,
      });
      showToast(isRTL ? 'تایید با موفقیت انجام شد.' : 'Verified successfully.', 'success');
      onVerified({ channel, identifier, verificationToken: res.verificationToken, expiresAtMs: res.expiresAtMs });
      onClose();
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <GlassSheet
      open={open}
      onClose={onClose}
      title={isRTL ? 'تایید ایمیل / موبایل' : 'Verify Contact'}
    >
      <View style={styles.content}>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {isRTL
            ? `کد ۶ رقمی ارسال‌شده به ${identifier} را وارد کنید:`
            : `Enter the 6-digit code sent to ${identifier}:`}
        </Text>

        <TextInput
          value={code}
          onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
          placeholder="000000"
          placeholderTextColor={colors.textTertiary}
          keyboardType="numeric"
          maxLength={6}
          style={[styles.otpInput, { color: colors.textPrimary, borderColor: colors.glassBorder }]}
        />

        <GlassButton
          variant="primary"
          fullWidth
          disabled={code.length < 6 || isVerifying || isSending}
          onPress={handleVerify}
        >
          {isVerifying ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            t('auth.verify')
          )}
        </GlassButton>

        <TouchableOpacity
          activeOpacity={0.7}
          disabled={resendTimer > 0 || isSending}
          onPress={sendOtp}
          style={styles.resendBtn}
        >
          <Text
            style={[
              styles.resendText,
              { color: resendTimer > 0 ? colors.textTertiary : colors.textPrimary },
            ]}
          >
            {isSending
              ? t('common.loading')
              : resendTimer > 0
                ? `${t('auth.resendCode')} (${resendTimer}s)`
                : t('auth.resendCode')}
          </Text>
        </TouchableOpacity>
      </View>
    </GlassSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 16,
    paddingBottom: 8,
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
  otpInput: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 12,
    textAlign: 'center',
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 12,
  },
  resendBtn: {
    alignSelf: 'center',
    paddingVertical: 6,
  },
  resendText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
