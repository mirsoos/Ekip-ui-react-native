import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassInput, GlassButton } from '@/src/components/glass';
import { FormField, FormSection } from '@/src/components/common/FormLayout';
import { TactileSegmented } from '@/src/components/common/TactileSegmented';
import { LanguageSwitcherPill } from '@/src/components/common/LanguageSwitcherPill';
import { FloatingGlassHeader } from '@/src/components/common/FloatingGlassHeader';
import { SocialAuthRow } from './SocialAuthRow';
import { spacing, typography, useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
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
  const { colors } = useTheme();
  const { t, isRTL, language, textAlign } = useI18n();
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
    } finally {
      setIsSendingOtp(false);
    }
  };

  const options = [
    { label: t('auth.tabUsername'), value: 'username' },
    { label: t('auth.tabEmail'), value: 'email' },
    { label: t('auth.tabPhone'), value: 'phone' },
  ] as const;
  const field = {
    username: { value: username, update: setUsername, icon: 'User', placeholder: t('auth.usernamePlaceholder'), keyboard: 'default' },
    email: { value: email, update: setEmail, icon: 'Mail', placeholder: t('auth.emailPlaceholder'), keyboard: 'email-address' },
    phone: { value: phone, update: setPhone, icon: 'Phone', placeholder: t('auth.phonePlaceholder'), keyboard: 'phone-pad' },
  } as const;
  const current = field[loginMethod];
  const busy = isSubmitting || isSendingOtp;
  const layout = { colors, textAlign };

  return (
    <View style={styles.root}>
      <FloatingGlassHeader animated onBack={onBack} title={t('auth.login')} trailing={<LanguageSwitcherPill />} />
      <KeyboardAwareScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        bottomOffset={spacing.xxl}
        contentContainerStyle={[styles.container, {
          paddingTop: getSinglePillContentPaddingTop(insets.top),
          paddingBottom: spacing.xxl + insets.bottom,
        }]}
      >
        <FormSection {...layout} title={t('auth.loginTitle')} subtitle={t('auth.loginSubtitle')}>
          <View pointerEvents={busy ? 'none' : 'auto'}>
            <TactileSegmented options={[...options]} value={loginMethod} onChange={value => {
              if (busy) return;
              setErrorMessage(null);
              setLoginMethod(value as LoginMethod);
            }} />
          </View>
          <FormField {...layout} label={options.find(option => option.value === loginMethod)!.label}>
            <GlassInput
              key={loginMethod}
              icon={current.icon}
              placeholder={current.placeholder}
              keyboardType={current.keyboard}
              autoCapitalize="none"
              editable={!busy}
              value={current.value}
              onChangeText={value => { setErrorMessage(null); current.update(value); }}
            />
          </FormField>
          <FormField {...layout} label={t('auth.password')}>
            <GlassInput
              icon="Lock"
              secure
              editable={!busy}
              autoCapitalize="none"
              value={password}
              onChangeText={value => { setErrorMessage(null); setPassword(value); }}
              onSubmitEditing={handlePasswordLogin}
              returnKeyType="go"
            />
            {onForgotPassword && (
              <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={onForgotPassword}
                style={[styles.forgot, { alignSelf: isRTL ? 'flex-start' : 'flex-end' }]}>
                <Text style={[typography.caption, { color: colors.brandPink }]}>{t('auth.forgotPassword')}</Text>
              </TouchableOpacity>
            )}
          </FormField>
          {errorMessage && (
            <Text accessibilityRole="alert" style={[typography.body, { color: colors.danger, textAlign }]}>
              {errorMessage}
            </Text>
          )}
          <GlassButton size="lg" fullWidth disabled={!canSubmitPassword} onPress={handlePasswordLogin}>
            {t(isSubmitting ? 'auth.signingIn' : 'auth.loginSubmit')}
          </GlassButton>
          {loginMethod !== 'username' && (
            <GlassButton variant="secondary" fullWidth disabled={!canRequestOtp} onPress={handleOtpLogin}>
              {t(isSendingOtp ? 'auth.sendingLoginCode' : 'auth.loginWithCode')}
            </GlassButton>
          )}
        </FormSection>
        <View style={styles.dividerRow}>
          <View style={[styles.line, { backgroundColor: colors.divider }]} />
          <Text style={[typography.caption, { color: colors.textSecondary }]}>{t('auth.or')}</Text>
          <View style={[styles.line, { backgroundColor: colors.divider }]} />
        </View>
        <SocialAuthRow onSelect={onOAuth} />
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { paddingHorizontal: spacing.screenPadding, gap: spacing.lg },
  forgot: { paddingVertical: spacing.sm },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
});
