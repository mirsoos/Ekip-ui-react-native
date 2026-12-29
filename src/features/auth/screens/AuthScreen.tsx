import React, { useState, useEffect, useCallback } from 'react';
import { StyleSheet, BackHandler, Keyboard, KeyboardAvoidingView, Platform } from 'react-native';
import { WelcomeView } from '../components/WelcomeView';
import { LoginForm } from '../components/LoginForm';
import { TwoFactorView } from '../components/TwoFactorView';
import { ForgotPasswordView } from '../components/ForgotPasswordView';
import { RegisterWizard } from '../components/RegisterWizard';
import { GoogleDevAuthSheet } from '../components/GoogleDevAuthSheet';
import { ScreenTransition } from '@/src/components/common/ScreenTransition';
import { useI18n } from '@/src/lib/i18n';
import { sharedStyles } from '@/src/lib/theme';
import { useGoogleOAuth } from '../hooks/useGoogleOAuth';
import type { OAuthPrefillData, OtpChannelValue } from '../services/authService';

export interface OtpChallengeState {
  channel: OtpChannelValue;
  identifier?: string;
  challengeToken?: string;
  retryAfterSeconds: number;
}

export function AuthScreen({ onComplete }: { onComplete: (isNewUser?: boolean) => void }) {
  const { language } = useI18n();
  const [mode, setMode] = useState<'welcome' | 'login' | 'register' | 'forgot'>('welcome');
  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeState | null>(null);
  const [otp, setOtp] = useState('');
  const [forgotStep, setForgotStep] = useState<'request' | 'otp' | 'new-password' | 'success'>('request');
  const [oauthPrefill, setOauthPrefill] = useState<OAuthPrefillData | null>(null);

  const handleAuthenticated = useCallback(() => onComplete(false), [onComplete]);
  const handleOtpLoginRequested = useCallback((challenge: OtpChallengeState) => {
    Keyboard.dismiss();
    setMode('login');
    setOtp('');
    setOtpChallenge(challenge);
  }, []);

  const handleOAuthRequiresRegistration = useCallback((prefill: OAuthPrefillData) => {
    Keyboard.dismiss();
    setOauthPrefill(prefill);
    setMode('register');
  }, []);

  const {
    isOAuthLoading,
    devSheetOpen,
    setDevSheetOpen,
    startGoogleOAuth,
    submitIdToken,
  } = useGoogleOAuth({
    onAuthenticated: handleAuthenticated,
    onChallenge: handleOtpLoginRequested,
    onRequiresRegistration: handleOAuthRequiresRegistration,
  });

  const switchToWelcome = useCallback(() => {
    Keyboard.dismiss();
    setOtpChallenge(null);
    setOauthPrefill(null);
    setMode('welcome');
  }, []);

  const switchToLogin = useCallback(() => {
    Keyboard.dismiss();
    setOtpChallenge(null);
    setOauthPrefill(null);
    setMode('login');
  }, []);

  const switchToRegister = useCallback(() => {
    Keyboard.dismiss();
    setOauthPrefill(null);
    setMode('register');
  }, []);

  const switchToForgot = useCallback(() => {
    Keyboard.dismiss();
    setForgotStep('request');
    setMode('forgot');
  }, []);

  const handleBackFromOtp = useCallback(() => {
    Keyboard.dismiss();
    setOtpChallenge(null);
  }, []);

  useEffect(() => {
    const onHardwareBack = () => {
      if (mode === 'login' && otpChallenge) {
        handleBackFromOtp();
        return true;
      }
      if (mode === 'forgot') {
        switchToLogin();
        return true;
      }
      if (mode === 'login' || mode === 'register') {
        switchToWelcome();
        return true;
      }
      return false;
    };

    const sub = BackHandler.addEventListener('hardwareBackPress', onHardwareBack);
    return () => sub.remove();
  }, [mode, otpChallenge, handleBackFromOtp, switchToLogin, switchToWelcome]);

  const activeScreenKey =
    mode === 'welcome'
      ? `auth-welcome-${language}`
      : mode === 'forgot'
      ? `auth-forgot-${forgotStep}-${language}`
      : mode === 'login'
      ? otpChallenge
        ? `auth-otp-${language}`
        : `auth-login-${language}`
      : `auth-register-${oauthPrefill ? 'oauth' : 'std'}-${language}`;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      <ScreenTransition screenKey={activeScreenKey}>
        {mode === 'welcome' ? (
          <WelcomeView
            onLogin={switchToLogin}
            onRegister={switchToRegister}
            onOAuth={startGoogleOAuth}
          />
        ) : mode === 'forgot' ? (
          <ForgotPasswordView
            onBack={switchToLogin}
            onComplete={switchToLogin}
            onStepChange={setForgotStep}
          />
        ) : mode === 'login' ? (
          otpChallenge ? (
            <TwoFactorView
              challenge={otpChallenge}
              otp={otp}
              setOtp={setOtp}
              onBack={handleBackFromOtp}
              onComplete={() => onComplete(false)}
            />
          ) : (
            <LoginForm
              onBack={switchToWelcome}
              onSuccess={() => onComplete(false)}
              onRequestOtpLogin={handleOtpLoginRequested}
              onOAuth={startGoogleOAuth}
              onForgotPassword={switchToForgot}
            />
          )
        ) : (
          <RegisterWizard
            onLoginRequired={switchToLogin}
            oauthPrefill={oauthPrefill}
            onBack={switchToWelcome}
            onComplete={() => onComplete(true)}
          />
        )}
      </ScreenTransition>

      <GoogleDevAuthSheet
        open={devSheetOpen}
        isLoading={isOAuthLoading}
        onSubmitToken={submitIdToken}
        onClose={() => setDevSheetOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    ...sharedStyles.screenContainer,
  },
});
