import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassInput, FrostedGlass } from '@/src/components/glass';
import { TactileSegmented } from '@/src/components/common/TactileSegmented';
import { LanguageSwitcherPill } from '@/src/components/common/LanguageSwitcherPill';
import { FloatingGlassHeader } from '@/src/components/common/FloatingGlassHeader';
import { SocialAuthRow } from './SocialAuthRow';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { HEADER_METRICS, getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { parseGrpcError } from '@/src/services/grpc';
import { useAuthStore } from '@/src/store/authStore';
import {
  authService,
  LoginIdentifierType,
  OtpChannel,
  OtpPurpose,
  type LoginIdentifierTypeValue,
} from '../services/authService';
import type { OtpChallengeState } from '../screens/AuthScreen';

type LoginMethod = 'username' | 'email' | 'phone';

export function LoginForm({
  onBack,
  onSuccess,
  onRequestOtpLogin,
  onOAuth,
  onForgotPassword,
}: {
  onBack: () => void;
  onSuccess: () => void;
  onRequestOtpLogin: (challenge: OtpChallengeState) => void;
  onOAuth: () => void;
  onForgotPassword?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { t, isRTL, language } = useI18n();
  const { showToast } = useToast();
  const completeAuth = useAuthStore((s) => s.completeAuth);

  const [loginMethod, setLoginMethod] = useState<LoginMethod>('username');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeIdentifier =
    loginMethod === 'username'
      ? username.trim()
      : loginMethod === 'email'
        ? email.trim()
        : phone.trim();

  const canSubmitPassword = activeIdentifier.length > 0 && password.length > 0 && !isSubmitting && !isSendingOtp;
  const canRequestOtp = (loginMethod === 'email' || loginMethod === 'phone') && activeIdentifier.length > 0 && !isSubmitting && !isSendingOtp;

  const handlePasswordLogin = async () => {
    if (!canSubmitPassword) return;
    setErrorMessage(null);
    setIsSubmitting(true);

    const identifierType: LoginIdentifierTypeValue =
      loginMethod === 'username'
        ? LoginIdentifierType.USERNAME
        : loginMethod === 'email'
          ? LoginIdentifierType.EMAIL
          : LoginIdentifierType.PHONE_NUMBER;

    try {
      const result = await authService.loginWithPassword({
        identifierType,
        identifier: activeIdentifier,
        password,
      });
      if ('challengeToken' in result) {
        onRequestOtpLogin(result);
        return;
      }
      await completeAuth(result.profile, { isNewUser: false });
      onSuccess();
    } catch (err) {
      const parsed = parseGrpcError(err, language);
      setErrorMessage(parsed.message);
      showToast(parsed.message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOtpLogin = async () => {
    if (!canRequestOtp) return;
    setErrorMessage(null);
    setIsSendingOtp(true);

    const channel = loginMethod === 'email' ? OtpChannel.EMAIL : OtpChannel.SMS;
    try {
      const res = await authService.requestOtp({
        purpose: OtpPurpose.LOGIN,
        channel,
        identifier: activeIdentifier,
      });
      onRequestOtpLogin({
        channel,
        identifier: activeIdentifier,
        retryAfterSeconds: res.retryAfterSeconds || 60,
      });
    } catch (err) {
      const parsed = parseGrpcError(err, language);
      setErrorMessage(parsed.message);
      showToast(parsed.message, 'error');
    } finally {
      setIsSendingOtp(false);
    }
  };

  return (
    <View style={styles.root}>
      <FloatingGlassHeader
        animated
        onBack={onBack}
        title={t('auth.loginTitle')}
        trailing={<LanguageSwitcherPill />}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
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
        <Text style={[styles.heading, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]}>
          {t('auth.loginTitle')}
        </Text>
        <Text style={[styles.subheading, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
          {t('auth.loginSubtitle')}
        </Text>

        <View style={{ marginTop: 20 }}>
          <TactileSegmented
            options={[
              { label: t('auth.tabUsername'), value: 'username' },
              { label: t('auth.tabEmail'), value: 'email' },
              { label: t('auth.tabPhone'), value: 'phone' },
            ]}
            value={loginMethod}
            onChange={(v) => {
              setErrorMessage(null);
              setLoginMethod(v as LoginMethod);
            }}
          />
        </View>

        <View style={{ gap: 12, marginTop: 16 }}>
          <View key={loginMethod} className="animate-raise">
            {loginMethod === 'username' && (
              <GlassInput
                icon="User"
                placeholder={t('auth.usernamePlaceholder')}
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
              />
            )}
            {loginMethod === 'email' && (
              <GlassInput
                icon="Mail"
                placeholder={t('auth.emailPlaceholder')}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            )}
            {loginMethod === 'phone' && (
              <GlassInput
                icon="Phone"
                placeholder={t('auth.phonePlaceholder')}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
              />
            )}
          </View>

          <GlassInput
            icon="Lock"
            placeholder={t('auth.passwordPlaceholder')}
            value={password}
            onChangeText={setPassword}
            secure
          />

          {errorMessage && (
            <Text style={[styles.errorText, { textAlign: isRTL ? 'right' : 'left' }]}>
              {errorMessage}
            </Text>
          )}

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={onForgotPassword}
            style={{ alignSelf: isRTL ? 'flex-start' : 'flex-end', marginTop: 2 }}
          >
            <Text style={[styles.forgotText, { color: colors.textSecondary }]}>
              {t('auth.forgotPassword')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handlePasswordLogin}
            disabled={!canSubmitPassword}
            style={[
              styles.submitButton,
              {
                borderColor: colors.glassBorderStrong,
                opacity: canSubmitPassword ? 1 : 0.5,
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
              {isSubmitting ? (
                <ActivityIndicator size="small" color={colors.textPrimary} />
              ) : (
                <Text style={[styles.submitText, { color: colors.textPrimary }]}>
                  {t('auth.loginSubmit')}
                </Text>
              )}
            </View>
          </TouchableOpacity>

          {(loginMethod === 'email' || loginMethod === 'phone') && (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={handleOtpLogin}
              disabled={!canRequestOtp}
              style={[styles.otpBtn, { opacity: canRequestOtp ? 1 : 0.45 }]}
            >
              {isSendingOtp ? (
                <ActivityIndicator size="small" color={colors.textSecondary} />
              ) : (
                <Text style={[styles.otpBtnText, { color: colors.textSecondary }]}>
                  {isRTL ? 'ورود با کد یک‌بارمصرف (OTP)' : 'Sign in with One-Time Code (OTP)'}
                </Text>
              )}
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.dividerRow}>
          <View style={[styles.dividerLine, { backgroundColor: colors.divider }]} />
          <Text style={[styles.dividerText, { color: colors.textTertiary }]}>{t('auth.or')}</Text>
          <View style={[styles.dividerLine, { backgroundColor: colors.divider }]} />
        </View>

        <SocialAuthRow onSelect={onOAuth} />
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
  forgotText: {
    fontSize: 12,
    fontWeight: '600',
  },
  errorText: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: '600',
  },
  submitButton: {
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
  submitText: {
    fontSize: 16,
    fontWeight: '700',
  },
  otpBtn: {
    alignSelf: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  otpBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 24,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 11,
    marginHorizontal: 10,
    textTransform: 'uppercase',
  },
});
