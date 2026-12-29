import React, { useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Onboarding } from '@/src/features/auth';
import { AuroraBackground } from '@/src/components/AuroraBackground';
import { useAuthStore } from '@/src/store/authStore';
import { useTheme } from '@/src/lib/theme';

import { useToast } from '@/src/lib/ToastContext';
import { parseGrpcError } from '@/src/services/grpc';
import { useI18n } from '@/src/lib/i18n';

export default function OnboardingRoute() {
  const router = useRouter();
  const { isDark } = useTheme();
  const completeOnboarding = useAuthStore((s) => s.completeOnboarding);

  const { showToast } = useToast();
  const { language } = useI18n();
  const handleComplete = useCallback(async () => {
    try {
      await completeOnboarding();
      router.replace('/(tabs)/discover');
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    }
  }, [completeOnboarding, router, showToast, language]);

  return (
    <View style={styles.container}>
      <AuroraBackground isDark={isDark} />
      <Onboarding onComplete={handleComplete} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
