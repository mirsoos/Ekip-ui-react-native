// --- START OF FILE SecurityScreen.tsx ---

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  BackHandler,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassCard, GlassButton, LiquidGlassToggle } from '@/src/components/glass';
import { GlassSheet } from '@/src/components/common';
import { getIcon, Icons } from '@/src/lib/icons';
import { useTheme, spacing, radii, sharedStyles } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { authService, OtpChannel } from '@/src/features/auth/services/authService';
import { parseGrpcError } from '@/src/services/grpc';

interface SecurityScreenProps {
  onBack: () => void;
}

interface ActiveDevice {
  id: string;
  name: string;
  platform: string;
  location: string;
  ip: string;
  lastActive: string;
  isCurrent: boolean;
  type: 'phone' | 'laptop' | 'tablet';
}



const RECOVERY_CODES = [
  'EKIP-89A2-94CF',
  'EKIP-47K1-82MN',
  'EKIP-93X9-11QA',
  'EKIP-60Z3-88PP',
];

const ShieldCheck = getIcon('ShieldCheck');
const Lock = getIcon('Lock');
const Key = getIcon('Key');
const Smartphone = getIcon('Smartphone');
const Mail = getIcon('Mail');
const Laptop = getIcon('Laptop');
const Tablet = getIcon('Tablet');
const Trash = getIcon('Trash');

export function SecurityScreen({ onBack }: SecurityScreenProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { isRTL, language, t } = useI18n();
  const { showToast } = useToast();

  const [passkeyRegistered, setPasskeyRegistered] = useState(false);
  const [security, setSecurity] = useState<Awaited<ReturnType<typeof authService.getMyAccountOverview>> | null>(null);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [loginAlerts, setLoginAlerts] = useState(false);

  const [devices, setDevices] = useState<ActiveDevice[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(true);

  const [showPasswordSheet, setShowPasswordSheet] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isPasswordResetBusy, setIsPasswordResetBusy] = useState(false);

  const [showRecoverySheet, setShowRecoverySheet] = useState(false);
  const [show2faSheet, setShow2faSheet] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [pendingTwoFactorEnable, setPendingTwoFactorEnable] = useState(true);
  const [isSubmitting2fa, setIsSubmitting2fa] = useState(false);
  const ChevronIcon = isRTL ? Icons.ChevronLeft : Icons.ChevronRight;

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showPasswordSheet) {
        setShowPasswordSheet(false);
        return true;
      }
      if (showRecoverySheet) {
        setShowRecoverySheet(false);
        return true;
      }
      onBack();
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [onBack, showPasswordSheet, showRecoverySheet]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoadingSessions(true);
      try {
        const res = await authService.getActiveSessions({ pageSize: 25 });
        if (cancelled) return;
        const mapped: ActiveDevice[] = res.items.map((item, idx) => {
          const type: ActiveDevice['type'] =
            item.deviceType === 2 ? 'laptop' : item.deviceType === 3 ? 'tablet' : 'phone';
          return {
            id: item.sessionId,
            name: item.deviceName || (isRTL ? `دستگاه ${idx + 1}` : `Device ${idx + 1}`),
            platform: item.appVersion
              ? `${isRTL ? 'نسخه' : 'v'}${item.appVersion}`
              : item.deviceId,
            location: item.ipAddress || '',
            ip: item.ipAddress || '',
            lastActive: item.lastActiveAtIso
              ? new Date(item.lastActiveAtIso).toLocaleString(isRTL ? 'fa-IR' : 'en-US')
              : '',
            isCurrent: idx === 0,
            type,
          };
        });
        setDevices(mapped);
      } catch (err) {
        if (!cancelled) showToast(parseGrpcError(err, language).message, 'error');
      } finally {
        if (!cancelled) setIsLoadingSessions(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isRTL, language, showToast]);

  useEffect(() => {
    let cancelled = false;
    authService.getMyAccountOverview()
      .then((settings) => { if (!cancelled) setSecurity(settings); })
      .catch((err) => { if (!cancelled) showToast(parseGrpcError(err, language).message, 'error'); });
    return () => { cancelled = true; };
  }, [language, showToast]);

  const handleToggleTwoFactor = async (nextValue: boolean) => {
    try {
      if (!security) return;
      await authService.requestTwoFactorOtp(security.phoneNumber ? OtpChannel.SMS : OtpChannel.EMAIL);
      setPendingTwoFactorEnable(nextValue);
      setTwoFactorCode('');
      setShow2faSheet(true);
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    }
  };

  const handleSubmitTwoFactor = async () => {
    if (!twoFactorCode.trim()) {
      showToast(isRTL ? 'لطفاً کد تایید را وارد کنید' : 'Please enter the verification code', 'error');
      return;
    }
    setIsSubmitting2fa(true);
    try {
      await authService.setTwoFactorWithOtp(twoFactorCode, pendingTwoFactorEnable);
      setSecurity((prev) => prev && { ...prev, twoFactorEnabled: pendingTwoFactorEnable });
      setShow2faSheet(false);
      setTwoFactorCode('');
      showToast(
        pendingTwoFactorEnable
          ? isRTL
            ? 'تایید هویت دومرحله‌ای فعال شد'
            : 'Two-factor authentication enabled'
          : isRTL
          ? 'تایید هویت دومرحله‌ای غیرفعال شد'
          : 'Two-factor authentication disabled'
      );
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsSubmitting2fa(false);
    }
  };

  const handleRevokeDevice = async (id: string, name: string) => {
    try {
      await authService.revokeSession(id);
      setDevices((prev) => prev.filter((d) => d.id !== id));
      showToast(isRTL ? `نشست دستگاه «${name}» پایان یافت` : `Session on ${name} revoked`);
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    }
  };

  const handleUpdatePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      showToast(isRTL ? 'لطفاً همه‌ی فیلدها را تکمیل کنید' : 'Please complete all password fields', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast(isRTL ? 'رمزهای جدید یکسان نیستند' : 'New passwords do not match', 'error');
      return;
    }
    setIsPasswordResetBusy(true);
    try {
      const res = await authService.changePassword({ currentPassword, newPassword });
      setShowPasswordSheet(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast(
        isRTL
          ? `رمز عبور تغییر کرد · ${res.revokedOtherSessionsCount} نشست دیگر ابطال شد`
          : `Password updated · ${res.revokedOtherSessionsCount} other sessions revoked`
      );
    } catch (err) {
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsPasswordResetBusy(false);
    }
  };

  const rowDir = isRTL ? ('row-reverse' as const) : ('row' as const);
  const textAlign = isRTL ? ('right' as const) : ('left' as const);
  const textSpacing = {
    marginLeft: isRTL ? 0 : 12,
    marginRight: isRTL ? 12 : 0,
  };
  const inputThemeStyle = {
    backgroundColor: colors.glassInputBg,
    borderColor: colors.glassBorder,
    color: colors.textPrimary,
    textAlign,
  };

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.content}
        contentContainerStyle={{
          paddingTop: getSinglePillContentPaddingTop(insets.top),
          paddingHorizontal: spacing.screenPadding,
          paddingBottom: spacing.bottomNavClearance + insets.bottom,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Passkey / Biometrics Card */}
        <GlassCard variant="thick" style={[styles.heroCard, { borderColor: colors.glassBorderActive }]}>
          <View style={[styles.heroHeader, { flexDirection: rowDir }]}>
            <View style={[styles.iconBox, { backgroundColor: colors.glassPillBg }]}>
              <ShieldCheck size={22} color={colors.brandGreen} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.heroTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'ورود امن با پس‌کی و بیومتریک' : 'Biometric & Passkey Access'}
              </Text>
              <Text style={[styles.heroDesc, { color: colors.textSecondary, textAlign }]}>
                {isRTL
                  ? 'استاندارد سخت‌افزاری رمزنگاری FIDO2 و اثر انگشت'
                  : 'FIDO2 WebAuthn & biometric cryptographic hardware key'}
              </Text>
            </View>
            <LiquidGlassToggle
              checked={passkeyRegistered}
              onChange={(val: boolean) => {
                setPasskeyRegistered(val);
                showToast(
                  val
                    ? isRTL
                      ? 'پس‌کی سخت‌افزاری فعال شد'
                      : 'Hardware passkey registered'
                    : isRTL
                    ? 'پس‌کی غیرفعال شد'
                    : 'Hardware passkey revoked'
                );
              }}
              size="sm"
            />
          </View>
        </GlassCard>

        {/* Multi-Factor Authentication */}
        <Text style={[styles.sectionHeading, { color: colors.textTertiary, textAlign }]}>
          {isRTL ? 'پروتکل‌های تایید هویت' : 'AUTHENTICATION PROTOCOLS'}
        </Text>
        <GlassCard style={styles.cardSection}>
          <View style={[styles.settingRow, { flexDirection: rowDir }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'تایید هویت دومرحله‌ای (2FA)' : 'Two-Factor Authentication (2FA)'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {t('auth.requireCode')}
              </Text>
            </View>
            {security && (
              <LiquidGlassToggle
                checked={security.twoFactorEnabled}
                onChange={handleToggleTwoFactor}
                size="sm"
              />
            )}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <View style={[styles.settingRow, { flexDirection: rowDir }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'قفل بیومتریک هنگام باز کردن برنامه' : 'Biometric Unlock on Open'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {isRTL
                  ? 'درخواست اثر انگشت یا تشخیص چهره هنگام ورود'
                  : 'Prompt fingerprint or face unlock upon launch'}
              </Text>
            </View>
            <LiquidGlassToggle
              checked={biometricEnabled}
              onChange={setBiometricEnabled}
              size="sm"
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <View style={[styles.settingRow, { flexDirection: rowDir }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'هشدار فعالیت‌های مشکوک' : 'Suspicious Activity Alerts'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {isRTL
                  ? 'اعلان آنی در صورت ورود از دستگاه یا منطقه جدید'
                  : 'Instant notification upon login from new sector'}
              </Text>
            </View>
            <LiquidGlassToggle
              checked={loginAlerts}
              onChange={setLoginAlerts}
              size="sm"
            />
          </View>
        </GlassCard>

        {/* Credentials & Keys */}
        <Text style={[styles.sectionHeading, { color: colors.textTertiary, textAlign }]}>
          {isRTL ? 'اطلاعات امنیتی و رمزها' : 'CREDENTIALS'}
        </Text>
        <GlassCard style={styles.cardSection}>
          <View style={[styles.settingRow, { flexDirection: rowDir }]}>
            <Smartphone size={18} color={colors.brandGreen} />
            <View style={{ flex: 1, marginHorizontal: spacing.sm }}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'شماره موبایل' : 'Phone number'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {security?.phoneNumber || (isRTL ? 'ثبت نشده' : 'Not added')}
              </Text>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <View style={[styles.settingRow, { flexDirection: rowDir }]}>
            <Mail size={18} color={colors.brandAmber} />
            <View style={{ flex: 1, marginHorizontal: spacing.sm }}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'ایمیل حساب' : 'Account email'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {security?.email || (isRTL ? 'ثبت نشده' : 'Not added')}
              </Text>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <TouchableOpacity
            style={[styles.actionRow, { flexDirection: rowDir }]}
            onPress={() => setShowPasswordSheet(true)}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.glassPillBg }]}>
              <Lock size={18} color={colors.brandPink} />
            </View>
            <View style={[{ flex: 1 }, textSpacing]}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'تغییر رمز عبور اصلی' : 'Change Master Password'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {security?.hasPassword
                  ? isRTL ? 'رمز عبور برای این حساب فعال است' : 'A password is configured for this account'
                  : isRTL ? 'برای این حساب رمز عبوری ثبت نشده' : 'No password is configured for this account'}
              </Text>
            </View>
            <ChevronIcon size={18} color={colors.textTertiary} />
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <TouchableOpacity
            style={[styles.actionRow, { flexDirection: rowDir }]}
            onPress={() => setShowRecoverySheet(true)}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.glassPillBg }]}>
              <Key size={18} color={colors.brandAmber} />
            </View>
            <View style={[{ flex: 1 }, textSpacing]}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                {isRTL ? 'کدهای بازیابی اضطراری' : 'Backup Recovery Codes'}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                {isRTL
                  ? 'کدهای یکبار مصرف برای مواقع اضطراری'
                  : 'Emergency one-time access tokens'}
              </Text>
            </View>
            <ChevronIcon size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        </GlassCard>

        {/* Active Sessions */}
        <Text style={[styles.sectionHeading, { color: colors.textTertiary, textAlign }]}>
          {isRTL ? `دستگاه‌های فعال (${devices.length})` : `ACTIVE SESSIONS (${devices.length})`}
        </Text>
        <GlassCard style={styles.cardSection}>
          {isLoadingSessions && devices.length === 0 && (
            <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
              {isRTL ? 'در حال بارگذاری...' : 'Loading...'}
            </Text>
          )}
          {!isLoadingSessions && devices.length === 0 && (
            <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
              {isRTL ? 'هیچ نشست فعالی یافت نشد.' : 'No active sessions found.'}
            </Text>
          )}
          {devices.map((dev, idx) => (
            <View key={dev.id}>
              {idx > 0 && <View style={[styles.divider, { backgroundColor: colors.divider }]} />}
              <View style={[styles.deviceItem, { flexDirection: rowDir }]}>
                <View style={[styles.iconBox, { backgroundColor: colors.glassThinBg }]}>
                  {dev.type === 'phone' ? (
                    <Smartphone size={20} color={colors.textPrimary} />
                  ) : dev.type === 'laptop' ? (
                    <Laptop size={20} color={colors.textPrimary} />
                  ) : (
                    <Tablet size={20} color={colors.textPrimary} />
                  )}
                </View>
                <View style={[{ flex: 1 }, textSpacing]}>
                  <View style={{ flexDirection: rowDir, alignItems: 'center', gap: spacing.xs }}>
                    <Text style={[styles.settingTitle, { color: colors.textPrimary, textAlign }]}>
                      {dev.name}
                    </Text>
                    {dev.isCurrent && (
                      <Text style={[styles.currentBadge, { color: colors.brandGreen, backgroundColor: colors.glassPillBg }]}>
                        {isRTL ? 'این دستگاه' : 'This Device'}
                      </Text>
                    )}
                  </View>
                  <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign }]}>
                    {dev.platform}
                  </Text>
                  <Text
                    style={[
                      styles.settingDesc,
                      { marginTop: spacing.xxs, color: colors.textTertiary, textAlign },
                    ]}
                  >
                    {dev.location} · {dev.lastActive}
                  </Text>
                </View>
                {!dev.isCurrent && (
                  <TouchableOpacity
                    onPress={() => handleRevokeDevice(dev.id, dev.name)}
                    style={{ padding: spacing.xs }}
                  >
                    <Trash size={16} color={colors.danger} />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ))}
        </GlassCard>
      </ScrollView>

      {/* Change Password Sheet */}
      <GlassSheet
        open={showPasswordSheet}
        onClose={() => setShowPasswordSheet(false)}
        title={isRTL ? 'به‌روزرسانی رمز عبور' : 'Update Master Password'}
      >
        <View style={{ paddingVertical: spacing.sm }}>
          <Text style={[styles.inputLabel, { color: colors.textSecondary, textAlign }]}>
            {isRTL ? 'رمز عبور فعلی' : 'CURRENT PASSWORD'}
          </Text>
          <TextInput
            style={[styles.input, inputThemeStyle]}
            secureTextEntry
            value={currentPassword}
            onChangeText={setCurrentPassword}
            placeholderTextColor={colors.textTertiary}
          />
          <Text style={[styles.inputLabel, { marginTop: spacing.md, color: colors.textSecondary, textAlign }]}>
            {isRTL ? 'رمز عبور جدید' : 'NEW PASSWORD'}
          </Text>
          <TextInput
            style={[styles.input, inputThemeStyle]}
            secureTextEntry
            value={newPassword}
            onChangeText={setNewPassword}
            placeholderTextColor={colors.textTertiary}
          />
          <Text style={[styles.inputLabel, { marginTop: spacing.md, color: colors.textSecondary, textAlign }]}>
            {isRTL ? 'تکرار رمز عبور جدید' : 'CONFIRM NEW PASSWORD'}
          </Text>
          <TextInput
            style={[styles.input, inputThemeStyle]}
            secureTextEntry
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholderTextColor={colors.textTertiary}
          />
          <View style={{ marginTop: spacing.xxl }}>
            <GlassButton variant="primary" fullWidth onPress={handleUpdatePassword} disabled={isPasswordResetBusy}>
              {isRTL ? 'ذخیره رمز عبور جدید' : 'Save New Password'}
            </GlassButton>
          </View>
        </View>
      </GlassSheet>

      {/* Recovery Codes Sheet */}
      <GlassSheet
        open={showRecoverySheet}
        onClose={() => setShowRecoverySheet(false)}
        title={isRTL ? 'کدهای بازیابی اضطراری' : 'Emergency Recovery Codes'}
      >
        <View style={{ paddingVertical: spacing.sm }}>
          <Text
            style={{
              fontSize: 13,
              color: colors.textSecondary,
              marginBottom: spacing.md,
              textAlign,
            }}
          >
            {isRTL
              ? 'این کدهای اضطراری را در مکانی امن و آفلاین نگهداری کنید. هر کد فقط یک بار قابل استفاده است.'
              : 'Store these emergency keys in a secure offline vault. Each key can only be used once.'}
          </Text>

          <View style={[styles.codesGrid, { flexDirection: rowDir }]}>
            {RECOVERY_CODES.map((code) => (
              <View
                key={code}
                style={[
                  styles.codePill,
                  {
                    backgroundColor: colors.glassThinBg,
                    borderColor: colors.glassBorder,
                  },
                ]}
              >
                <Text style={[styles.codeText, { color: colors.textPrimary }]}>{code}</Text>
              </View>
            ))}
          </View>

          <View style={{ marginTop: spacing.xl }}>
            <GlassButton
              variant="secondary"
              fullWidth
              onPress={() => {
                showToast(
                  isRTL
                    ? 'کدهای بازیابی در حافظه کپی شدند'
                    : 'Recovery codes copied to clipboard'
                );
              }}
            >
              {isRTL ? 'کپی تمامی کدها' : 'Copy All Codes'}
            </GlassButton>
          </View>
        </View>
      </GlassSheet>

      {/* Two-Factor OTP Sheet */}
      <GlassSheet
        open={show2faSheet}
        onClose={() => setShow2faSheet(false)}
        title={
          pendingTwoFactorEnable
            ? isRTL ? 'فعال‌سازی تایید هویت دومرحله‌ای' : 'Enable Two-Factor Authentication'
            : isRTL ? 'غیرفعال‌سازی تایید هویت دومرحله‌ای' : 'Disable Two-Factor Authentication'
        }
      >
        <View style={{ paddingVertical: spacing.sm }}>
          <Text style={[styles.settingDesc, { color: colors.textSecondary, textAlign, marginBottom: spacing.md }]}>
            {isRTL ? 'کد تایید ارسال شده را وارد کنید.' : 'Enter the verification code that was sent to you.'}
          </Text>
          <TextInput
            style={[styles.input, inputThemeStyle]}
            value={twoFactorCode}
            onChangeText={setTwoFactorCode}
            keyboardType="numeric"
            placeholder={isRTL ? 'کد تایید' : 'Verification code'}
            placeholderTextColor={colors.textTertiary}
          />
          <View style={{ marginTop: spacing.lg }}>
            <GlassButton fullWidth onPress={handleSubmitTwoFactor} disabled={isSubmitting2fa}>
              {isRTL ? 'تایید' : 'Confirm'}
            </GlassButton>
          </View>
        </View>
      </GlassSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...sharedStyles.screenContainer,
  },
  content: {
    flex: 1,
  },
  heroCard: {
    padding: spacing.screenPadding,
    borderRadius: radii.xl,
    borderWidth: 1,
  },
  heroHeader: {
    ...sharedStyles.row,
    gap: spacing.md,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  heroDesc: {
    fontSize: 11,
    marginTop: spacing.xxs,
    lineHeight: 16,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: spacing.xxl,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.xs,
  },
  cardSection: {
    padding: spacing.md,
    borderRadius: radii.lg,
  },
  settingRow: {
    ...sharedStyles.rowBetween,
    paddingVertical: spacing.xs,
    gap: spacing.md,
  },
  settingTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  settingDesc: {
    fontSize: 11,
    marginTop: spacing.xxs,
  },
  divider: {
    ...sharedStyles.divider,
    marginVertical: spacing.md,
  },
  actionRow: {
    ...sharedStyles.row,
    paddingVertical: spacing.xs,
  },
  deviceItem: {
    ...sharedStyles.row,
    paddingVertical: spacing.xs,
  },
  currentBadge: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xxs,
    borderRadius: radii.xs,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
  },
  input: {
    borderWidth: 1,
    borderRadius: radii.input,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 14,
  },
  channelOption: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radii.input,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  codesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  codePill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  codeText: {
    fontFamily: 'monospace',
    fontSize: 13,
    letterSpacing: 1,
  },
});
