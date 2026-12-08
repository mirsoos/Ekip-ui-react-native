import { useCallback, useEffect, useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { parseGrpcError } from '@/src/services/grpc';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { useAuthStore } from '@/src/store/authStore';
import { authService, type OAuthPrefillData } from '../services/authService';

WebBrowser.maybeCompleteAuthSession();

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || undefined;
const ANDROID_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID?.trim() || undefined;
const IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || undefined;
const HAS_GOOGLE_CLIENT_CONFIG = Boolean(WEB_CLIENT_ID || ANDROID_CLIENT_ID || IOS_CLIENT_ID);

export function useGoogleOAuth({
  onAuthenticated,
  onRequiresRegistration,
}: {
  onAuthenticated: () => void;
  onRequiresRegistration: (prefill: OAuthPrefillData) => void;
}) {
  const { language, isRTL } = useI18n();
  const { showToast } = useToast();
  const completeAuth = useAuthStore((s) => s.completeAuth);

  const [isOAuthLoading, setIsOAuthLoading] = useState(false);
  const [devSheetOpen, setDevSheetOpen] = useState(false);

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest(
    HAS_GOOGLE_CLIENT_CONFIG
      ? {
          webClientId: WEB_CLIENT_ID,
          androidClientId: ANDROID_CLIENT_ID,
          iosClientId: IOS_CLIENT_ID,
        }
      : {
          webClientId: 'unconfigured-placeholder',
        }
  );

  const submitIdToken = useCallback(
    async (idToken: string) => {
      setIsOAuthLoading(true);
      try {
        const result = await authService.loginWithGoogleIdToken(idToken);
        setDevSheetOpen(false);
        if (!result.requiresRegistration) {
          await completeAuth(result.profile, { isNewUser: false });
          onAuthenticated();
        } else {
          onRequiresRegistration({
            registrationToken: result.registrationToken,
            registrationTokenExpiresAtMs: result.registrationTokenExpiresAtMs,
            prefillEmail: result.prefillEmail,
            prefillFirstName: result.prefillFirstName,
            prefillLastName: result.prefillLastName,
          });
        }
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      } finally {
        setIsOAuthLoading(false);
      }
    },
    [completeAuth, language, onAuthenticated, onRequiresRegistration, showToast]
  );

  useEffect(() => {
    if (!response) return;
    const timer = setTimeout(() => {
      if (response.type === 'success') {
        const idToken = response.params?.id_token;
        if (idToken) {
          void submitIdToken(idToken);
        } else {
          showToast(
            isRTL ? 'توکن شناسه گوگل دریافت نشد.' : 'Google ID token was not returned.',
            'error'
          );
        }
      } else if (response.type === 'error') {
        showToast(
          response.error?.message || (isRTL ? 'ورود با گوگل ناموفق بود.' : 'Google sign-in failed.'),
          'error'
        );
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [response, submitIdToken, showToast, isRTL]);

  const startGoogleOAuth = useCallback(() => {
    if (isOAuthLoading) return;
    if (HAS_GOOGLE_CLIENT_CONFIG) {
      if (!request) {
        showToast(isRTL ? 'در حال آماده‌سازی ورود گوگل...' : 'Preparing Google sign-in...', 'info');
        return;
      }
      void promptAsync();
      return;
    }

    if (__DEV__) {
      setDevSheetOpen(true);
      return;
    }

    showToast(
      isRTL
        ? 'ورود با گوگل پیکربندی نشده است.'
        : 'Google OAuth client IDs are not configured.',
      'error'
    );
  }, [isOAuthLoading, request, promptAsync, showToast, isRTL]);

  return {
    isOAuthLoading,
    devSheetOpen,
    setDevSheetOpen,
    startGoogleOAuth,
    submitIdToken,
  };
}
