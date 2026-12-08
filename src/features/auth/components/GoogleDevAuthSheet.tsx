import React, { useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { GlassSheet } from '@/src/components/common/Overlays';
import { GlassButton, GlassInput } from '@/src/components/glass';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';

export function GoogleDevAuthSheet({
  open,
  isLoading,
  onSubmitToken,
  onClose,
}: {
  open: boolean;
  isLoading: boolean;
  onSubmitToken: (idToken: string) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const { isRTL } = useI18n();

  const [subId, setSubId] = useState('dev-google-1001');
  const [email, setEmail] = useState('dev.user@ekip.app');
  const [firstName, setFirstName] = useState('Ekip');
  const [lastName, setLastName] = useState('User');

  const handleSubmit = () => {
    const cleanSub = subId.trim() || 'dev-google-1001';
    const cleanEmail = email.trim();
    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const deterministicToken = `google-test:${cleanSub}|${cleanEmail}|true|${cleanFirst}|${cleanLast}`;
    onSubmitToken(deterministicToken);
  };

  return (
    <GlassSheet
      open={open}
      onClose={onClose}
      title={isRTL ? 'ورود آزمایشی گوگل (Dev)' : 'Google OAuth (Dev Mode)'}
    >
      <View style={styles.container}>
        <Text style={[styles.hint, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
          {isRTL
            ? 'Client ID گوگل تنظیم نشده؛ در محیط توسعه می‌توانید با فرمت Deterministic بک‌اند تست کنید:'
            : 'No Google Client ID configured. Test against backend Deterministic OAuth mode:'}
        </Text>

        <GlassInput
          icon="User"
          placeholder="Google Sub ID"
          value={subId}
          onChangeText={setSubId}
          autoCapitalize="none"
        />
        <GlassInput
          icon="Mail"
          placeholder="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <GlassInput
              icon="User"
              placeholder={isRTL ? 'نام' : 'First Name'}
              value={firstName}
              onChangeText={setFirstName}
            />
          </View>
          <View style={{ flex: 1 }}>
            <GlassInput
              icon="User"
              placeholder={isRTL ? 'نام خانوادگی' : 'Last Name'}
              value={lastName}
              onChangeText={setLastName}
            />
          </View>
        </View>

        <GlassButton
          variant="primary"
          fullWidth
          disabled={isLoading || !subId.trim()}
          onPress={handleSubmit}
        >
          {isLoading ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : isRTL ? (
            'ادامه با گوگل (تست)'
          ) : (
            'Continue with Google (Dev)'
          )}
        </GlassButton>
      </View>
    </GlassSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
    paddingBottom: 8,
  },
  hint: {
    fontSize: 12,
    lineHeight: 18,
  },
});
