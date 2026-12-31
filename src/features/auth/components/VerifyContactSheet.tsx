import React, { useEffect, useState, useCallback, useRef } from 'react';

import { GlassSheet } from '@/src/components/common/Overlays';
import { CodeEntry } from './AuthStep';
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
    <GlassSheet open={open} onClose={onClose} title={t('auth.verifyContact')}>
      <CodeEntry value={code} onChange={setCode} identifier={identifier} busy={isSending || isVerifying}
        seconds={resendTimer} onSubmit={handleVerify} submitLabel={t('auth.confirmCode')} onResend={sendOtp} />
    </GlassSheet>
  );
}
