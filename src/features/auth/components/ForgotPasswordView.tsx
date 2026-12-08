import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassInput, FrostedGlass } from '@/src/components/glass';
import { TactileSegmented } from '@/src/components/common/TactileSegmented';
import { LanguageSwitcherPill } from '@/src/components/common/LanguageSwitcherPill';
import { FloatingGlassHeader } from '@/src/components/common/FloatingGlassHeader';
import { Icons } from '@/src/lib/icons';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { HEADER_METRICS, getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { parseGrpcError } from '@/src/services/grpc';
import { authService, OtpChannel, OtpPurpose } from '../services/authService';

type ResetStep = 'request' | 'otp' | 'new-password' | 'success';
type ResetMethod = 'email' | 'phone';

export function ForgotPasswordView({
  onBack,
  onComplete,
  onStepChange,
}: {
  onBack: () => void;
  onComplete: () => void;
  onStepChange: (step: ResetStep) => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { t, isRTL, language } = useI18n();
  const { showToast } = useToast();

  const [step, setStep] = useState<ResetStep>('request');
  const [method, setMethod] = useState<ResetMethod>('phone');

  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resendTimer, setResendTimer] = useState(60);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (step === 'otp' && resendTimer > 0) {
      const interval = setInterval(() => {
        setResendTimer((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [step, resendTimer]);

  const activeChannel = method === 'email' ? OtpChannel.EMAIL : OtpChannel.SMS;
  const activeIdentifier = method === 'email' ? email.trim() : phone.trim();

  const canSubmitRequest = () => {
    if (method === 'email') return activeIdentifier.includes('@');
    return activeIdentifier.length >= 10;
  };

  const changeStep = (nextStep: ResetStep) => {
    setStep(nextStep);
    onStepChange(nextStep);
  };

  const handleSendCode = async () => {
    if (!canSubmitRequest() || isBusy) return;
    setIsBusy(true);
    try {
      const res = await authService.requestOtp({
        purpose: OtpPurpose.RESET_PASSWORD,
        channel: activeChannel,
        identifier: activeIdentifier,
      });
      setResendTimer(res.retryAfterSeconds || 60);
      changeStep('otp');
    } catch (err) {
      const parsed = parseGrpcError(err, language);
      showToast(parsed.message, 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleResend = async () => {
    if (resendTimer > 0 || isBusy) return;
    setIsBusy(true);
    try {
      const res = await authService.requestOtp({
        purpose: OtpPurpose.RESET_PASSWORD,
        channel: activeChannel,
        identifier: activeIdentifier,
      });
      setResendTimer(res.retryAfterSeconds || 60);
      showToast(isRTL ? 'کد بازیابی مجدداً ارسال شد.' : 'Recovery code resent.', 'success');
    } catch (err) {
      const parsed = parseGrpcError(err, language);
      showToast(parsed.message, 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleVerifyOtp = () => {
    if (otp.length === 6) {
      changeStep('new-password');
    }
  };

  const passwordsMatch = newPassword.length >= 8 && newPassword === confirmPassword;

  const handleResetPassword = async () => {
    if (!passwordsMatch || isBusy) return;
    setIsBusy(true);
    try {
      await authService.resetPasswordWithOtp({
        channel: activeChannel,
        identifier: activeIdentifier,
        code: otp,
        newPassword,
      });
      changeStep('success');
    } catch (err) {
      const parsed = parseGrpcError(err, language);
      showToast(parsed.message, 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleBackStep = () => {
    if (step === 'otp') changeStep('request');
    else if (step === 'new-password') changeStep('otp');
    else onBack();
  };

  return (
    <View style={styles.root}>
      <FloatingGlassHeader
        animated
        onBack={handleBackStep}
        title={t('auth.forgotTitle')}
        trailing={<LanguageSwitcherPill />}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        className="animate-raise"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={true}
        contentContainerStyle={[
          styles.container,
          {
            paddingTop: getSinglePillContentPaddingTop(insets.top),
            paddingHorizontal: HEADER_METRICS.buttonOffset,
            paddingBottom: 120 + insets.bottom,
          },
        ]}
      >
        {step === 'request' && (
          <View key="request" className="animate-raise">
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: colors.glassThickBg, borderColor: colors.glassBorder },
              ]}
            >
              <Icons.Lock size={32} color="#ec4899" strokeWidth={2} />
            </View>

            <Text style={[styles.heading, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]}>
              {t('auth.forgotTitle')}
            </Text>
            <Text style={[styles.subheading, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
              {t('auth.forgotSubtitle')}
            </Text>

            <View style={{ marginTop: 20 }}>
              <TactileSegmented
                options={[
                  { label: t('auth.tabPhone'), value: 'phone' },
                  { label: t('auth.tabEmail'), value: 'email' },
                ]}
                value={method}
                onChange={(v) => setMethod(v as ResetMethod)}
              />
            </View>

            <View style={{ gap: 12, marginTop: 18 }}>
              <View key={method} className="animate-raise">
                {method === 'email' ? (
                  <GlassInput
                    icon="Mail"
                    placeholder={t('auth.emailPlaceholder')}
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                ) : (
                  <GlassInput
                    icon="Phone"
                    placeholder={t('auth.phonePlaceholder')}
                    value={phone}
                    onChangeText={setPhone}
                    keyboardType="phone-pad"
                  />
                )}
              </View>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleSendCode}
                disabled={!canSubmitRequest() || isBusy}
                style={[
                  styles.actionButton,
                  {
                    borderColor: colors.glassBorderStrong,
                    opacity: canSubmitRequest() && !isBusy ? 1 : 0.45,
                    marginTop: 10,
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
                  {isBusy ? (
                    <ActivityIndicator size="small" color={colors.textPrimary} />
                  ) : (
                    <Text style={[styles.actionText, { color: colors.textPrimary }]}>
                      {t('auth.forgotSendCode')}
                    </Text>
                  )}
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={onBack}
                style={{ alignSelf: 'center', marginTop: 14 }}
              >
                <Text style={[styles.backToLoginText, { color: colors.textSecondary }]}>
                  {t('auth.backToLogin')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {step === 'otp' && (
          <View key="otp" className="animate-raise">
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: colors.glassThickBg, borderColor: colors.glassBorder },
              ]}
            >
              <Icons.ShieldCheck size={32} color="#22c55e" strokeWidth={2} />
            </View>

            <Text style={[styles.heading, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]}>
              {t('auth.forgotOtpTitle')}
            </Text>
            <Text style={[styles.subheading, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
              {t('auth.forgotOtpSubtitle')}
            </Text>

            <View style={styles.otpInputWrap}>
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

            <View style={{ gap: 12, marginTop: 24 }}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleVerifyOtp}
                disabled={otp.length < 6}
                style={[
                  styles.actionButton,
                  {
                    borderColor: colors.glassBorderStrong,
                    opacity: otp.length < 6 ? 0.45 : 1,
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
                  <Text style={[styles.actionText, { color: colors.textPrimary }]}>
                    {t('auth.forgotVerifyCode')}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.7}
                disabled={resendTimer > 0 || isBusy}
                onPress={handleResend}
                style={{ alignSelf: 'center', marginTop: 10 }}
              >
                <Text
                  style={[
                    styles.resendText,
                    { color: resendTimer > 0 ? colors.textTertiary : colors.textPrimary },
                  ]}
                >
                  {resendTimer > 0
                    ? `${t('auth.resendCode')} (${resendTimer}s)`
                    : t('auth.resendCode')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {step === 'new-password' && (
          <View key="new-password" className="animate-raise">
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: colors.glassThickBg, borderColor: colors.glassBorder },
              ]}
            >
              <Icons.Lock size={32} color="#ec4899" strokeWidth={2} />
            </View>

            <Text style={[styles.heading, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]}>
              {t('auth.forgotNewPassTitle')}
            </Text>
            <Text style={[styles.subheading, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
              {t('auth.forgotNewPassSubtitle')}
            </Text>

            <View style={{ gap: 12, marginTop: 20 }}>
              <GlassInput
                icon="Lock"
                placeholder={t('auth.newPassword')}
                value={newPassword}
                onChangeText={setNewPassword}
                secure
              />

              <GlassInput
                icon="Lock"
                placeholder={t('auth.confirmNewPassword')}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secure
              />

              {newPassword.length > 0 && newPassword.length < 8 && (
                <Text style={[styles.errorText, { textAlign: isRTL ? 'right' : 'left' }]}>
                  {isRTL ? 'رمز عبور باید حداقل ۸ کاراکتر باشد.' : 'Password must be at least 8 characters.'}
                </Text>
              )}

              {confirmPassword.length > 0 && newPassword !== confirmPassword && (
                <Text style={[styles.errorText, { textAlign: isRTL ? 'right' : 'left' }]}>
                  {t('auth.passwordsDoNotMatch')}
                </Text>
              )}

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleResetPassword}
                disabled={!passwordsMatch || isBusy}
                style={[
                  styles.actionButton,
                  {
                    borderColor: colors.glassBorderStrong,
                    opacity: passwordsMatch && !isBusy ? 1 : 0.45,
                    marginTop: 10,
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
                  {isBusy ? (
                    <ActivityIndicator size="small" color={colors.textPrimary} />
                  ) : (
                    <Text style={[styles.actionText, { color: colors.textPrimary }]}>
                      {t('auth.resetPasswordSubmit')}
                    </Text>
                  )}
                </View>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {step === 'success' && (
          <View key="success" className="animate-raise" style={{ alignItems: 'center', marginTop: 30 }}>
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: 'rgba(34, 197, 94, 0.15)', borderColor: '#22c55e', width: 72, height: 72 },
              ]}
            >
              <Icons.CheckCircle2 size={40} color="#22c55e" strokeWidth={2.2} />
            </View>

            <Text style={[styles.heading, { color: colors.textPrimary, textAlign: 'center', marginTop: 16 }]}>
              {t('auth.resetSuccessTitle')}
            </Text>
            <Text style={[styles.subheading, { color: colors.textSecondary, textAlign: 'center', marginTop: 8 }]}>
              {t('auth.resetSuccessSub')}
            </Text>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={onComplete}
              style={[
                styles.actionButton,
                {
                  borderColor: colors.glassBorderStrong,
                  width: '100%',
                  marginTop: 32,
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
                <Text style={[styles.actionText, { color: colors.textPrimary }]}>
                  {t('auth.loginSubmit')}
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 40,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  heading: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subheading: {
    fontSize: 14,
    marginTop: 6,
    lineHeight: 20,
  },
  actionButton: {
    position: 'relative',
    height: 52,
    borderRadius: 36,
    borderWidth: 1,
    overflow: 'visible',
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 16 },
          shadowOpacity: 0.35,
          shadowRadius: 28,
        }
      : Platform.OS === 'android'
      ? { elevation: 0 }
      : {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 16 },
          shadowOpacity: 0.35,
          shadowRadius: 28,
          elevation: 14,
        }),
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  actionText: {
    fontSize: 16,
    fontWeight: '700',
  },
  backToLoginText: {
    fontSize: 13,
    fontWeight: '600',
  },
  resendText: {
    fontSize: 13,
    fontWeight: '600',
  },
  errorText: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: '600',
    marginTop: -4,
  },
  otpInputWrap: {
    position: 'relative',
    alignItems: 'center',
    marginTop: 24,
  },
  otpInput: {
    width: 220,
    height: 52,
    fontSize: 28,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 16,
    backgroundColor: 'transparent',
    zIndex: 10,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 10,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
});
