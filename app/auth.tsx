import React, { useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { AuthScreen } from '@/src/features/auth';
import { AuroraBackground } from '@/src/components/AuroraBackground';
import { useTheme } from '@/src/lib/theme';

export default function AuthRoute() {
  const router = useRouter();
  const { isDark } = useTheme();

  const handleComplete = useCallback(
    () => {
      router.replace('/');
    },
    [router]
  );

  return (
    <View style={styles.container}>
      <AuroraBackground isDark={isDark} />
      <AuthScreen onComplete={handleComplete} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
