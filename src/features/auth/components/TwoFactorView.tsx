import React, { useEffect, useState } from 'react';

import { GlassButton } from '@/src/components/glass';
import { FormSection } from '@/src/components/common/FormLayout';
import { AuthStep, CodeEntry } from './AuthStep';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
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
  const { colors } = useTheme();
  const { t, isRTL, language, textAlign } = useI18n();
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

  const busy = isVerifying || isResending;
  return (
    <AuthStep title={t('auth.login')} onBack={onBack}>
      <FormSection colors={colors} textAlign={textAlign}
        title={t(challenge.challengeToken ? 'auth.2faTitle' : 'auth.loginCode')}
        subtitle={t(challenge.channel === OtpChannel.SMS ? 'auth.smsChallenge' : 'auth.emailChallenge')}>
        <CodeEntry value={otp} onChange={setOtp} identifier={challenge.identifier}
          busy={busy} seconds={resendTimer} onSubmit={handleVerify} submitLabel={t('auth.verify')}
          onResend={challenge.challengeToken ? undefined : handleResend} />
        {challenge.challengeToken && (
          <GlassButton variant="ghost" fullWidth disabled={busy} onPress={onBack}>{t('auth.restartLogin')}</GlassButton>
        )}
      </FormSection>
    </AuthStep>
  );
}
