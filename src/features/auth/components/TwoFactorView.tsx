import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FrostedGlass } from '@/src/components/glass';
import { LanguageSwitcherPill } from '@/src/components/common/LanguageSwitcherPill';
import { FloatingGlassHeader } from '@/src/components/common/FloatingGlassHeader';
import { Icons } from '@/src/lib/icons';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { parseGrpcError } from '@/src/services/grpc';
import { useAuthStore } from '@/src/store/authStore';
import { authService, OtpChannel, OtpPurpose } from '../services/authService';
import type { OtpChallengeState } from '../screens/AuthScreen';

export function TwoFactorView({
  challenge,
  otp,
  setOtp,
  onBack,
  onComplete,
}: {
  challenge: OtpChallengeState;
  otp: string;
  setOtp: (val: string) => void;
  onBack: () => void;
  onComplete: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { t, isRTL, language } = useI18n();
  const { showToast } = useToast();
  const completeAuth = useAuthStore((s) => s.completeAuth);

  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendTimer, setResendTimer] = useState(challenge.retryAfterSeconds || 60);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const interval = setInterval(() => {
      setResendTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendTimer]);

  const handleVerify = async () => {
    if (otp.length < 6 || isVerifying) return;
    setIsVerifying(true);
    try {
      const { profile } = challenge.challengeToken
        ? await authService.completeTwoFactorLogin(challenge.challengeToken, otp)
        : await authService.loginWithOtp({
            channel: challenge.channel,
            identifier: challenge.identifier!,
            code: otp,
          });
      await completeAuth(profile, { isNewUser: false });
      onComplete();
    } catch (err) {
      const parsed = parseGrpcError(err, language);
      showToast(parsed.message, 'error');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async () => {
    if (resendTimer > 0 || isResending || !challenge.identifier) return;
    setIsResending(true);
    try {
      const res = await authService.requestOtp({
        purpose: OtpPurpose.LOGIN,
        channel: challenge.channel,
        identifier: challenge.identifier,
      });
      setResendTimer(res.retryAfterSeconds || 60);
      showToast(isRTL ? 'کد تایید مجدداً ارسال شد.' : 'Verification code resent.', 'success');
    } catch (err) {
      const parsed = parseGrpcError(err, language);
      showToast(parsed.message, 'error');
    } finally {
      setIsResending(false);
    }
  };

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: getSinglePillContentPaddingTop(insets.top),
        },
      ]}
      className="animate-raise"
    >
      <FloatingGlassHeader
        animated
        onBack={onBack}
        title={isRTL ? 'تایید کد ورود' : 'Verify Login Code'}
        trailing={<LanguageSwitcherPill />}
      />

      <View
        style={[
          styles.iconCircle,
          { backgroundColor: colors.glassThickBg, borderColor: colors.glassBorder },
        ]}
      >
        <Icons.ShieldCheck size={38} color="#22c55e" strokeWidth={1.8} />
      </View>

      <Text style={[styles.title, { color: colors.textPrimary, textAlign: 'center' }]}>
        {t('auth.2faTitle')}
      </Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary, textAlign: 'center' }]}>
        {challenge.challengeToken
              ? t(challenge.channel === OtpChannel.SMS ? 'auth.smsChallenge' : 'auth.emailChallenge')
              : `${t('auth.2faSubtitle')} (${challenge.identifier})`}
      </Text>

      <View style={styles.inputWrap}>
        <TextInput
          value={otp}
          onChangeText={(v) => setOtp(v.replace(/\D/g, '').slice(0, 6))}
          placeholder="000000"
          placeholderTextColor={colors.textTertiary}
          keyboardType="numeric"
          maxLength={6}
          style={[styles.otpInput, { color: colors.textPrimary }]}
          autoFocus
        />

        <View style={styles.dotsRow}>
          {Array.from({ length: 6 }).map((_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                {
                  backgroundColor:
                    otp.length > i ? '#f472b6' : 'rgba(255, 255, 255, 0.2)',
                },
              ]}
            />
          ))}
        </View>
      </View>

      <View style={styles.btnWrap}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handleVerify}
          disabled={otp.length < 6 || isVerifying}
          style={[
            styles.verifyButton,
            {
              borderColor: colors.glassBorderStrong,
              opacity: otp.length < 6 || isVerifying ? 0.45 : 1,
            },
          ]}
        >
          <FrostedGlass
            borderRadius={36}
            marginWidth={16}
            scale={36}
            blurDeviation={2.0}
            overlayOpacity={isDark ? 0.08 : 0.15}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.buttonContent}>
            {isVerifying ? (
              <ActivityIndicator size="small" color={colors.textPrimary} />
            ) : (
              <Text style={[styles.verifyText, { color: colors.textPrimary }]}>
                {t('auth.verify')}
              </Text>
            )}
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.7}
          disabled={resendTimer > 0 || isResending}
          onPress={challenge.challengeToken ? onBack : handleResend}
          style={styles.resendBtn}
        >
          <Text
            style={[
              styles.resendText,
              { color: resendTimer > 0 ? colors.textTertiary : colors.textPrimary },
            ]}
          >
            {resendTimer > 0
              ? `${t('auth.resendCode')} (${resendTimer}s)`
              : t(challenge.challengeToken ? 'auth.restartLogin' : 'auth.resendCode')}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 280,
    lineHeight: 18,
  },
  inputWrap: {
    alignItems: 'center',
    marginTop: 32,
    width: '100%',
  },
  otpInput: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: 14,
    textAlign: 'center',
    width: '100%',
    padding: 0,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  btnWrap: {
    width: '100%',
    maxWidth: 340,
    marginTop: 40,
  },
  verifyButton: {
    position: 'relative',
    height: 52,
    borderRadius: 36,
    borderWidth: 1,
    overflow: 'visible',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.35,
    shadowRadius: 28,
    elevation: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  verifyText: {
    fontSize: 16,
    fontWeight: '700',
  },
  resendBtn: {
    alignSelf: 'center',
    marginTop: 16,
    paddingVertical: 6,
  },
  resendText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
