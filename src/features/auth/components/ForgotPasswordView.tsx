import React, { useState, useEffect } from 'react';
import { Text } from 'react-native';
import { GlassInput, GlassButton } from '@/src/components/glass';
import { TactileSegmented } from '@/src/components/common/TactileSegmented';
import { FormField, FormSection } from '@/src/components/common/FormLayout';
import { AuthStep, CodeEntry } from './AuthStep';
import { typography, useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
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
  const { colors } = useTheme();
  const { t, isRTL, language, textAlign } = useI18n();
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
      setOtp('');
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
      setOtp('');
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

  const layout = { colors, textAlign };
  const useEmail = method === 'email';
  const mismatch = confirmPassword.length > 0 && confirmPassword !== newPassword;

  return (
    <AuthStep title={t('auth.forgotTitle')} onBack={handleBackStep}>
      {step === 'request' && (
        <FormSection {...layout} title={t('auth.deliveryMethod')} subtitle={t('auth.forgotSubtitle')}>
          <TactileSegmented options={[
            { label: t('auth.tabPhone'), value: 'phone' },
            { label: t('auth.tabEmail'), value: 'email' },
          ]} value={method} onChange={v => { if (!isBusy) setMethod(v as ResetMethod); }} />
          <FormField {...layout} label={t(useEmail ? 'auth.email' : 'auth.phone')}>
            <GlassInput key={method} icon={useEmail ? 'Mail' : 'Phone'}
              placeholder={t(useEmail ? 'auth.emailPlaceholder' : 'auth.phonePlaceholder')}
              keyboardType={useEmail ? 'email-address' : 'phone-pad'} autoCapitalize="none"
              editable={!isBusy} value={useEmail ? email : phone}
              onChangeText={useEmail ? setEmail : setPhone} onSubmitEditing={handleSendCode} />
          </FormField>
          <GlassButton size="lg" fullWidth disabled={!canSubmitRequest() || isBusy} onPress={handleSendCode}>
            {t(isBusy ? 'auth.sendingLoginCode' : 'auth.forgotSendCode')}
          </GlassButton>
          <GlassButton variant="ghost" fullWidth disabled={isBusy} onPress={onBack}>{t('auth.backToLogin')}</GlassButton>
        </FormSection>
      )}
      {step === 'otp' && (
        <FormSection {...layout} title={t('auth.forgotOtpTitle')} subtitle={t('auth.forgotOtpSubtitle')}>
          <CodeEntry value={otp} onChange={setOtp} identifier={activeIdentifier} seconds={resendTimer}
            busy={isBusy} onSubmit={handleVerifyOtp} submitLabel={t('create.continue')} onResend={handleResend} />
        </FormSection>
      )}
      {step === 'new-password' && (
        <FormSection {...layout} title={t('auth.forgotNewPassTitle')} subtitle={t('auth.passwordMinimum')}>
          <FormField {...layout} label={t('auth.newPassword')}>
            <GlassInput icon="Lock" secure autoCapitalize="none" editable={!isBusy}
              value={newPassword} onChangeText={setNewPassword} />
          </FormField>
          <FormField {...layout} label={t('auth.confirmNewPassword')}>
            <GlassInput icon="Lock" secure autoCapitalize="none" editable={!isBusy}
              value={confirmPassword} onChangeText={setConfirmPassword} onSubmitEditing={handleResetPassword} />
            {mismatch && <Text style={[typography.caption, { color: colors.danger, textAlign }]}>
              {t('auth.passwordsDoNotMatch')}
            </Text>}
          </FormField>
          <GlassButton size="lg" fullWidth disabled={!passwordsMatch || isBusy} onPress={handleResetPassword}>
            {t(isBusy ? 'common.loading' : 'auth.resetPasswordSubmit')}
          </GlassButton>
        </FormSection>
      )}
      {step === 'success' && (
        <FormSection {...layout} title={t('auth.resetSuccessTitle')} subtitle={t('auth.resetSuccessSub')}>
          <GlassButton size="lg" fullWidth onPress={onComplete}>{t('auth.loginSubmit')}</GlassButton>
        </FormSection>
      )}
    </AuthStep>
  );
}
