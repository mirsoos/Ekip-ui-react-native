import React, { useEffect, useState, useRef } from 'react';

import { Keyboard, Text, View } from 'react-native';
import { GlassButton } from '@/src/components/glass';
import { spacing, typography, useTheme } from '@/src/lib/theme';
import { CodeEntry } from './AuthStep';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { parseGrpcError } from '@/src/services/grpc';
import { authService, OtpChannel, OtpPurpose, type OtpChannelValue } from '../services/authService';

const deadlines = new Map<string, number>();

export interface ContactVerificationProps {
  valid: boolean;
  verified: boolean;
  channel: OtpChannelValue;
  identifier: string;
  onVerified: (result: { channel: OtpChannelValue; identifier: string; verificationToken: string; expiresAtMs: number }) => void;

}

export function ContactVerification({
  valid,
  verified,
  channel,
  identifier,
  onVerified,

}: ContactVerificationProps) {
  const { t, textAlign, language } = useI18n();
  const { showToast } = useToast();

  const [code, setCode] = useState('');
  const { colors } = useTheme();
  const key = JSON.stringify([channel, identifier]);
  const [deadline, setDeadline] = useState(() => deadlines.get(key) ?? 0);
  const [expanded, setExpanded] = useState(() => deadline > Date.now());
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

  useEffect(() => {
    if (verified || !deadline) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) clearInterval(timer);
    };
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  }, [deadline, verified]);

  async function sendOtp() {
    if (!valid || locked.current || (deadlines.get(key) ?? 0) > Date.now()) return;
    locked.current = true;
    setBusy(true);
    Keyboard.dismiss();
    try {
      const res = await authService.requestOtp({
        purpose: OtpPurpose.REGISTER_VERIFICATION, channel, identifier,
      });
      const delay = res.retryAfterSeconds || 60;
      const until = Date.now() + delay * 1000;
      for (const [id, time] of deadlines) {
        if (time <= Date.now()) deadlines.delete(id);
      }
      deadlines.set(key, until);
      setDeadline(until);
      setSeconds(delay);
      setExpanded(true);
      setCode('');
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  async function handleVerify() {
    if (code.length !== 6 || locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      const res = await authService.verifyRegisterOtp({ channel, identifier, code });
      Keyboard.dismiss();
      setCode('');
      setExpanded(false);
      onVerified({ channel, identifier, verificationToken: res.verificationToken, expiresAtMs: res.expiresAtMs });
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  if (verified) {
    return <Text style={{ ...typography.body, color: colors.textPrimary, textAlign }}>✓ {t('common.verified')}</Text>;
  }
  if (expanded) {
    return (
      <CodeEntry value={code} onChange={setCode} identifier={identifier} busy={busy}
        seconds={seconds} onSubmit={handleVerify} submitLabel={t('auth.confirmCode')} onResend={sendOtp} />
    );
  }
  return (
    <View style={{ gap: spacing.sm }}>
      <GlassButton fullWidth disabled={!valid || busy || seconds > 0} onPress={sendOtp}>
        {busy ? t('common.loading') : t(channel === OtpChannel.SMS ? 'auth.sendSms' : 'auth.sendEmail')}
      </GlassButton>
      {valid && (
        <GlassButton variant="ghost" fullWidth disabled={busy} onPress={() => setExpanded(true)}>
          {t('auth.haveCode')}
        </GlassButton>
      )}
    </View>
  );
}
