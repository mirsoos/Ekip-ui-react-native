import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Image,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { GlassInput, GlassCard, FrostedGlass } from '@/src/components/glass';
import { StepProgressBar } from '@/src/components/common/StepProgressBar';
import { FloatingGlassHeader } from '@/src/components/common/FloatingGlassHeader';
import { LanguageSwitcherPill } from '@/src/components/common/LanguageSwitcherPill';
import { Icons } from '@/src/lib/icons';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { allInterests } from '@/src/lib/demoData';
import { getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { createIdempotencyKey, parseGrpcError } from '@/src/services/grpc';
import { useAuthStore } from '@/src/store/authStore';
import {
  authService,
  OtpChannel,
  RegistrationLoginRequired,
  UserGenderCode,
  type LocalMediaFile,
  type OAuthPrefillData,
  type OtpChannelValue,
  type UserGenderValue,
} from '../services/authService';
import { isValidAdultBirthDate } from '../services/birthDate';
import { CityPickerSheet, type SelectedCity } from './CityPickerSheet';
import { VerifyContactSheet } from './VerifyContactSheet';
import { RegisterPreviewCard } from './RegisterPreviewCard';

const TOTAL_STEPS = 4;

const MOOD_EMOJIS = [
  '🔥', '☕', '🎲', '🏕️', '🍕', '🎉',
  '😎', '🎵', '⚡', '🌙', '💼', '🚀',
  '🏖️', '🎮', '🍿', '💡', '🎨', '🚲',
];

function normalizeBirthDateInput(raw: string): string {
  const ascii = raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\//g, '-')
    .trim();
  return ascii;
}



function isProofExpired(proof: { expiresAtMs: number } | undefined) {
  return !proof || proof.expiresAtMs <= Date.now();
}

export function RegisterWizardComponent({
  oauthPrefill,
  onLoginRequired,
  onBack,
  onComplete,
}: {
  oauthPrefill?: OAuthPrefillData | null;
  onLoginRequired: () => void;
  onBack: () => void;
  onComplete: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { t, isRTL, language } = useI18n();
  const { showToast } = useToast();
  const completeAuth = useAuthStore((s) => s.completeAuth);

  const isOAuthMode = Boolean(oauthPrefill?.registrationToken);

  const [step, setStep] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Step 0: Avatar & Account Credentials
  const [selectedAvatar, setSelectedAvatar] = useState<LocalMediaFile | null>(null);
  const [firstName, setFirstName] = useState(oauthPrefill?.prefillFirstName ?? '');
  const [lastName, setLastName] = useState(oauthPrefill?.prefillLastName ?? '');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState(oauthPrefill?.prefillEmail ?? '');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [proofs, setProofs] = useState<Partial<Record<OtpChannelValue, {
    identifier: string; verificationToken: string; expiresAtMs: number;
  }>>>({});
  const emailProof = proofs[OtpChannel.EMAIL];
  const phoneProof = proofs[OtpChannel.SMS];
  const registrationAttempt = useRef<{ identity: string; key: string } | null>(null);
  const [checkingName, setCheckingName] = useState(false);
  const formRevision = useRef(0);
  const [verifyTarget, setVerifyTarget] = useState<{ channel: OtpChannelValue; identifier: string } | null>(null);

  // Step 1: Personal Details & Location
  const [gender, setGender] = useState<UserGenderValue>(UserGenderCode.MALE);
  const [birthDate, setBirthDate] = useState('');
  const [selectedCity, setSelectedCity] = useState<SelectedCity | null>(null);
  const [citySheetOpen, setCitySheetOpen] = useState(false);
  const [job, setJob] = useState('');
  const [isSearchable, setIsSearchable] = useState(true);

  // Step 2: Mood Emoji
  const [selectedMood, setSelectedMood] = useState('🔥');

  // Step 3: Interests, Banner & Confirmation
  const [selectedInterests, setSelectedInterests] = useState<string[]>([
    allInterests[0] || 'کافه‌گردی',
    allInterests[1] || 'بوردگیم',
  ]);
  const [bannerFile, setBannerFile] = useState<LocalMediaFile | null>(null);
  const [acceptTerms, setAcceptTerms] = useState(true);

  const pickImage = async (aspect: [number, number], onPicked: (file: LocalMediaFile) => void) => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect,
        quality: 0.85,
      });
      const asset = !result.canceled ? result.assets?.[0] : undefined;
      if (asset?.uri) {
        onPicked({
          uri: asset.uri,
          mimeType: asset.mimeType,
          fileName: asset.fileName,
        });
      }
    } catch {
      showToast(isRTL ? 'انتخاب تصویر ناموفق بود.' : 'Failed to pick image.', 'error');
    }
  };

  const toggleInterest = (interest: string) => {
    setSelectedInterests((prev) =>
      prev.includes(interest) ? prev.filter((item) => item !== interest) : prev.length >= 20 ? prev : [...prev, interest]
    );
  };

  const normalizedBirthDate = normalizeBirthDateInput(birthDate);
  const validUsername = /^[a-z0-9_.]{3,50}$/i.test(username.trim());
  const phoneVerified = phoneProof?.identifier === phoneNumber.trim();
  const emailVerified = emailProof?.identifier === email.trim();
  const contactsReady = (!phoneNumber.trim() || phoneVerified) &&
    (isOAuthMode || ((!email.trim() || emailVerified) && Boolean(email.trim() || phoneNumber.trim())));

  const canProceed = () => {
    if (step === 0) {
      const baseValid =
        firstName.trim().length > 0 &&
        lastName.trim().length > 0 &&
        firstName.trim().length <= 100 && lastName.trim().length <= 100 &&
        validUsername && contactsReady && !checkingName;
      return baseValid && (isOAuthMode || (password.trim().length > 0 && password.length >= 8 && password.length <= 128));
    }
    if (step === 1) {
      return isValidAdultBirthDate(normalizedBirthDate) && job.trim().length <= 150;
    }
    if (step === 2) return Boolean(selectedMood);
    if (step === 3) return selectedInterests.length >= 1 && acceptTerms && !isSubmitting;
    return true;
  };

  const handleSubmitRegistration = async () => {
    if (isSubmitting) return;
    const expiredEmail = !isOAuthMode && email.trim() && isProofExpired(emailProof);
    const expiredPhone = phoneNumber.trim() && isProofExpired(phoneProof);
    if (expiredEmail || expiredPhone) {
      setProofs((prev) => ({
        ...prev,
        [OtpChannel.EMAIL]: expiredEmail ? undefined : emailProof,
        [OtpChannel.SMS]: expiredPhone ? undefined : phoneProof,
      }));
      setStep(0);
      showToast(t('auth.verifyAll'), 'error');
      return;
    }
    const identity = JSON.stringify([
      username.trim(), password, firstName.trim(), lastName.trim(), gender,
      normalizedBirthDate, email.trim(), phoneNumber.trim(), selectedCity?.id ?? null,
      inviteCode.trim(), emailProof?.verificationToken, phoneProof?.verificationToken,
    ]);
    if (registrationAttempt.current?.identity !== identity) {
      registrationAttempt.current = { identity, key: createIdempotencyKey() };
    }
    const idempotencyKey = registrationAttempt.current.key;
    setIsSubmitting(true);
    try {
      const { profile, incompletePreferences } = isOAuthMode && oauthPrefill
        ? await authService.completeOAuthRegistration({
            registrationToken: oauthPrefill.registrationToken,
            phoneVerificationToken: phoneNumber.trim() ? phoneProof?.verificationToken : undefined,
            username,
            firstName,
            lastName,
            userGender: gender,
            birthDate: normalizedBirthDate,
            phoneNumber: phoneNumber.trim() || undefined,
            cityId: selectedCity?.id,
            cityLabel: selectedCity?.label,
            referralCode: inviteCode.trim() || undefined,
            jobTitle: job.trim() || undefined,
            moodEmoji: selectedMood,
            interests: selectedInterests,
            avatarFile: selectedAvatar,
            bannerFile,
          })
        : await authService.registerUser({
            idempotencyKey,
            emailVerificationToken: email.trim() ? emailProof?.verificationToken : undefined,
            phoneVerificationToken: phoneNumber.trim() ? phoneProof?.verificationToken : undefined,
            username,
            password,
            firstName,
            lastName,
            userGender: gender,
            birthDate: normalizedBirthDate,
            email: email.trim() || undefined,
            phoneNumber: phoneNumber.trim() || undefined,
            cityId: selectedCity?.id,
            cityLabel: selectedCity?.label,
            referralCode: inviteCode.trim() || undefined,
            jobTitle: job.trim() || undefined,
            moodEmoji: selectedMood,
            interests: selectedInterests,
            avatarFile: selectedAvatar,
            bannerFile,
          });

      await completeAuth(profile, { isNewUser: true });
      if (incompletePreferences) showToast(t('auth.preferencesFailed'), 'error');
      onComplete();
    } catch (err) {
      if (err instanceof RegistrationLoginRequired) {
        showToast(t('auth.createdSignIn'), 'success');
        onLoginRequired();
        return;
      }
      const parsed = parseGrpcError(err, language);
      if (parsed.errorCode === 'USER.USERNAME_ALREADY_TAKEN') setStep(0);
      if (parsed.errorCode === 'AUTH.OAUTH_REGISTRATION_TOKEN_INVALID_OR_EXPIRED' ||
          parsed.errorCode === 'AUTH.OAUTH_EMAIL_UNVERIFIED') onLoginRequired();
      if (parsed.errorCode === 'AUTH.REGISTRATION_PROOF_INVALID') {
        setProofs({});
        setStep(0);
      }
      showToast(parsed.message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNext = async () => {
    if (!canProceed()) return;
    if (step === 0) {
      const revision = formRevision.current;
      setCheckingName(true);
      try {
        const available = await authService.isUsernameAvailable(username);
        if (revision !== formRevision.current) return;
        if (!available) {
          showToast(t('auth.usernameTaken'), 'error');
          return;
        }
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
        return;
      } finally {
        setCheckingName(false);
      }
    }
    if (step < TOTAL_STEPS - 1) {
      setStep(step + 1);
      return;
    }
    void handleSubmitRegistration();
  };

  const handlePrev = () => {
    if (step === 0) onBack();
    else setStep(step - 1);
  };

  const isFinal = step === TOTAL_STEPS - 1;
  const NextIcon = isFinal ? Icons.Check : isRTL ? Icons.ArrowLeft : Icons.ArrowRight;

  return (
    <View style={styles.root}>
      <FloatingGlassHeader
        animated
        onBack={handlePrev}
        trailing={<LanguageSwitcherPill style={{ zIndex: 10 }} />}
      >
        <View style={{ marginHorizontal: 8 }}>
          <StepProgressBar currentStep={step} totalSteps={TOTAL_STEPS} />
        </View>
      </FloatingGlassHeader>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={true}
        contentContainerStyle={[
          styles.container,
          {
            paddingTop: getSinglePillContentPaddingTop(insets.top),
            paddingBottom: 130 + insets.bottom,
          },
        ]}
      >
        {step === 0 && (
          <View key={0} className="animate-raise" style={{ gap: 16 }}>
            <View>
              <Text style={[styles.title, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]}>
                {isRTL ? 'عکس و حساب کاربری' : 'Photo & Account'}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
                {isRTL
                  ? 'مشخصات حساب، راه‌های ارتباطی و رمز عبور خود را وارد کنید.'
                  : 'Enter your name, username, contact info, and password.'}
              </Text>
            </View>

            <View style={styles.avatarSection}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => pickImage([1, 1], setSelectedAvatar)}
                style={[
                  styles.avatarHeroWrapper,
                  !selectedAvatar && {
                    borderStyle: 'dashed',
                    borderColor: 'rgba(236,72,153,0.6)',
                    backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
                  },
                ]}
              >
                {selectedAvatar ? (
                  <Image source={{ uri: selectedAvatar.uri }} style={styles.avatarHeroImg} />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <Icons.User size={38} color={colors.textTertiary} strokeWidth={1.8} />
                  </View>
                )}
                <View
                  style={[
                    styles.avatarCameraBadge,
                    { backgroundColor: '#ec4899', borderColor: colors.bgCanvas },
                  ]}
                >
                  {selectedAvatar ? (
                    <Icons.Camera size={16} color="#ffffff" strokeWidth={2.4} />
                  ) : (
                    <Icons.Plus size={18} color="#ffffff" strokeWidth={2.6} />
                  )}
                </View>
              </TouchableOpacity>
              <Text style={[styles.avatarHint, { color: colors.textSecondary }]}>
                {selectedAvatar
                  ? isRTL
                    ? 'برای تغییر عکس پروفایل لمس کنید'
                    : 'Tap to change profile picture'
                  : isRTL
                    ? 'برای انتخاب عکس از گالری لمس کنید'
                    : 'Tap to choose photo from gallery'}
              </Text>
            </View>

            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <GlassInput
                    icon="User"
                    placeholder={isRTL ? 'نام' : 'First Name'}
                    value={firstName}
                    onChangeText={(text) => { formRevision.current++; setFirstName(text); }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <GlassInput
                    icon="User"
                    placeholder={isRTL ? 'نام خانوادگی' : 'Last Name'}
                    value={lastName}
                    onChangeText={(text) => { formRevision.current++; setLastName(text); }}
                  />
                </View>
              </View>

              <GlassInput
                icon="User"
                placeholder={isRTL ? 'نام کاربری (مثال: alex_8)' : 'Username (e.g. alex_8)'}
                value={username}
                onChangeText={(text) => { formRevision.current++; setUsername(text); }}
                autoCapitalize="none"
              />

              {username.trim() && !validUsername ? (
                <Text style={{ color: colors.textSecondary }}>{t('auth.usernameRules')}</Text>
              ) : null}
              {!contactsReady && (phoneNumber.trim() || email.trim()) ? (
                <Text style={{ color: colors.textSecondary }}>{t('auth.verifyAll')}</Text>
              ) : null}
              <GlassInput
                icon="Phone"
                placeholder={isRTL ? 'شماره موبایل (مثال: +98912...)' : 'Phone Number (+98912...)'}
                value={phoneNumber}
                onChangeText={(text) => { formRevision.current++; setPhoneNumber(text); }}
                keyboardType="phone-pad"
              />

              {phoneNumber.trim().length >= 7 && (
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() =>
                    setVerifyTarget({ channel: OtpChannel.SMS, identifier: phoneNumber.trim() })
                  }
                  style={[styles.verifyBadgeBtn, { alignSelf: isRTL ? 'flex-start' : 'flex-end' }]}
                >
                  <Text style={styles.verifyBadgeText}>
                    {phoneVerified
                      ? isRTL
                        ? '✓ شماره تایید شد'
                        : '✓ Phone verified'
                      : isRTL
                        ? 'تایید شماره با کد پیامکی (OTP)'
                        : 'Verify phone with OTP'}
                  </Text>
                </TouchableOpacity>
              )}

              {!isOAuthMode ? (
                <>
                  <GlassInput
                    icon="Mail"
                    placeholder={isRTL ? 'ایمیل (اختیاری اگر موبایل وارد کردید)' : 'Email (optional if phone set)'}
                    value={email}
                    onChangeText={(text) => { formRevision.current++; setEmail(text); }}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                  {email.trim().includes('@') && (
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() =>
                        setVerifyTarget({ channel: OtpChannel.EMAIL, identifier: email.trim() })
                      }
                      style={[styles.verifyBadgeBtn, { alignSelf: isRTL ? 'flex-start' : 'flex-end' }]}
                    >
                      <Text style={styles.verifyBadgeText}>
                        {emailVerified
                          ? isRTL
                            ? '✓ ایمیل تایید شد'
                            : '✓ Email verified'
                          : isRTL
                            ? 'تایید ایمیل با کد (OTP)'
                            : 'Verify email with OTP'}
                      </Text>
                    </TouchableOpacity>
                  )}
                  <GlassInput
                    icon="Lock"
                    placeholder={isRTL ? 'رمز عبور (حداقل ۸ کاراکتر)' : 'Password (min 8 characters)'}
                    value={password}
                    onChangeText={(text) => { formRevision.current++; setPassword(text); }}
                    secure
                  />
                </>
              ) : (
                oauthPrefill?.prefillEmail ? (
                  <Text style={[styles.oauthEmailHint, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
                    {isRTL
                      ? `متصل به گوگل: ${oauthPrefill.prefillEmail}`
                      : `Linked Google: ${oauthPrefill.prefillEmail}`}
                  </Text>
                ) : null
              )}

              <GlassInput
                icon="Sparkles"
                placeholder={isRTL ? 'کد دعوت (اختیاری)' : 'Invite Code (Optional)'}
                value={inviteCode}
                onChangeText={setInviteCode}
                autoCapitalize="characters"
              />
            </View>
          </View>
        )}

        {step === 1 && (
          <View key={1} className="animate-raise" style={{ gap: 16 }}>
            <View>
              <Text style={[styles.title, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]}>
                {isRTL ? 'مشخصات و موقعیت' : 'Details & Location'}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
                {isRTL
                  ? 'جنسیت، تاریخ تولد میلادی (حداقل ۱۸ سال)، شهر و شغل خود را وارد کنید.'
                  : 'Select your gender, birth date (18+), city, and occupation.'}
              </Text>
            </View>

            <View style={{ gap: 8 }}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
                {isRTL ? 'جنسیت' : 'Gender'}
              </Text>
              <View style={[styles.genderRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                {[
                  { value: UserGenderCode.MALE, label: isRTL ? 'آقا' : 'Male' },
                  { value: UserGenderCode.FEMALE, label: isRTL ? 'خانم' : 'Female' },
                  { value: UserGenderCode.OTHER, label: isRTL ? 'سایر' : 'Other' },
                ].map((opt) => {
                  const selected = gender === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      activeOpacity={0.8}
                      onPress={() => setGender(opt.value)}
                      style={[
                        styles.genderChip,
                        {
                          backgroundColor: selected ? 'rgba(236,72,153,0.2)' : colors.glassThinBg,
                          borderColor: selected ? '#ec4899' : colors.glassBorder,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: selected ? '#f472b6' : colors.textSecondary,
                          fontWeight: selected ? '700' : '500',
                          fontSize: 13,
                        }}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={{ gap: 12 }}>
              <GlassInput
                icon="Calendar"
                placeholder={isRTL ? 'تاریخ تولد (YYYY-MM-DD مثال: 1999-05-14)' : 'Birth Date (YYYY-MM-DD)'}
                value={birthDate}
                onChangeText={setBirthDate}
                keyboardType="default"
              />
              {birthDate.trim().length > 0 && !isValidAdultBirthDate(normalizedBirthDate) && (
                <Text style={[styles.validationHint, { textAlign: isRTL ? 'right' : 'left' }]}>
                  {isRTL
                    ? 'فرمت صحیح: YYYY-MM-DD و حداقل سن ۱۸ سال'
                    : 'Use YYYY-MM-DD format (minimum age 18)'}
                </Text>
              )}

              <TouchableOpacity activeOpacity={0.82} onPress={() => setCitySheetOpen(true)}>
                <GlassCard variant="thin" style={styles.citySelectorCard}>
                  <View style={[styles.citySelectorRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                    <Icons.MapPin size={18} color="#ec4899" />
                    <Text
                      style={[
                        styles.citySelectorText,
                        {
                          color: selectedCity ? colors.textPrimary : colors.textTertiary,
                          textAlign: isRTL ? 'right' : 'left',
                        },
                      ]}
                    >
                      {selectedCity
                        ? selectedCity.label
                        : isRTL
                          ? 'انتخاب شهر از فهرست (اختیاری)'
                          : 'Choose city from list (Optional)'}
                    </Text>
                    <Icons.ChevronRight
                      size={16}
                      color={colors.textTertiary}
                      style={isRTL ? { transform: [{ rotate: '180deg' }] } : undefined}
                    />
                  </View>
                </GlassCard>
              </TouchableOpacity>

              <GlassInput
                icon="Briefcase"
                placeholder={isRTL ? 'شغل و حرفه (مثال: طراح محصول)' : 'Occupation (e.g. Designer)'}
                value={job}
                onChangeText={setJob}
              />
            </View>

            <TouchableOpacity activeOpacity={0.82} onPress={() => setIsSearchable(!isSearchable)}>
              <GlassCard
                variant="thin"
                style={[
                  styles.searchableCard,
                  isSearchable && { borderColor: 'rgba(244, 114, 182, 0.4)' },
                ]}
              >
                <View style={[styles.searchableRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                  <View style={[styles.searchableIconBox, { backgroundColor: 'rgba(236,72,153,0.15)' }]}>
                    <Icons.Search size={20} color="#ec4899" />
                  </View>
                  <View style={{ flex: 1, marginHorizontal: 10 }}>
                    <Text
                      style={[
                        styles.searchableTitle,
                        { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' },
                      ]}
                    >
                      {isRTL ? 'پروفایل من در جستجوی اعضا قابل مشاهده باشد' : 'Profile Discoverable in Search'}
                    </Text>
                    <Text
                      style={[
                        styles.searchableDesc,
                        { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' },
                      ]}
                    >
                      {isRTL
                        ? 'به سایر کاربران اجازه پیدا کردن حساب و دعوت شما به دورهمی‌ها را می‌دهد.'
                        : 'Allows other users to find your profile and invite you to hangouts.'}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.checkbox,
                      {
                        backgroundColor: isSearchable ? '#ec4899' : 'transparent',
                        borderColor: isSearchable ? '#ec4899' : colors.glassBorder,
                      },
                    ]}
                  >
                    {isSearchable && <Icons.Check size={13} color="#ffffff" strokeWidth={3} />}
                  </View>
                </View>
              </GlassCard>
            </TouchableOpacity>
          </View>
        )}

        {step === 2 && (
          <View key={2} className="animate-raise" style={{ gap: 16 }}>
            <View>
              <Text style={[styles.title, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]}>
                {isRTL ? 'مود و حس‌وحال شما' : 'Your Vibe & Mood'}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
                {isRTL
                  ? 'یک ایموجی برای مود و حس‌وحال فعلی‌تان انتخاب کنید:'
                  : 'Pick an emoji that represents your current mood:'}
              </Text>
            </View>

            <View style={styles.selectedMoodBanner}>
              <Text style={styles.selectedMoodBigEmoji}>{selectedMood}</Text>
            </View>

            <View style={styles.emojiGrid}>
              {MOOD_EMOJIS.map((emoji) => {
                const isSelected = selectedMood === emoji;
                return (
                  <TouchableOpacity
                    key={emoji}
                    activeOpacity={0.75}
                    onPress={() => setSelectedMood(emoji)}
                    style={[
                      styles.emojiButton,
                      {
                        backgroundColor: isSelected ? 'rgba(236,72,153,0.18)' : colors.glassThinBg,
                        borderColor: isSelected ? '#ec4899' : colors.glassBorder,
                      },
                    ]}
                  >
                    <Text style={styles.emojiItemText}>{emoji}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {step === 3 && (
          <View key={3} className="animate-raise" style={{ gap: 16 }}>
            <View>
              <Text style={[styles.title, { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]}>
                {isRTL ? 'علایق و پیش‌نمایش پروفایل' : 'Interests & Profile Preview'}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
                {isRTL
                  ? 'علایق خود را مشخص کنید و پیش‌نمایش پروفایل کاربری خود را ببینید.'
                  : 'Select your hobbies and preview how your profile looks.'}
              </Text>
            </View>

            <View style={{ gap: 8 }}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' }]}>
                {isRTL ? 'علایق و سرگرمی‌ها (حداقل ۱ مورد)' : 'Interests & Activities (pick at least 1)'}
              </Text>
              <View style={[styles.chipsWrap, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                {allInterests.map((interest) => {
                  const isSelected = selectedInterests.includes(interest);
                  return (
                    <TouchableOpacity
                      key={interest}
                      activeOpacity={0.78}
                      onPress={() => toggleInterest(interest)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: isSelected ? 'rgba(244, 114, 182, 0.2)' : colors.glassThinBg,
                          borderColor: isSelected ? '#ec4899' : colors.glassBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color: isSelected ? '#f472b6' : colors.textSecondary,
                            fontWeight: isSelected ? '700' : '500',
                          },
                        ]}
                      >
                        {interest}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <RegisterPreviewCard
              username={username}
              firstName={firstName}
              lastName={lastName}
              cityLabel={selectedCity?.label ?? ''}
              job={job}
              birthDate={normalizedBirthDate}
              selectedAvatar={selectedAvatar?.uri ?? null}
              bannerUrl={bannerFile?.uri ?? null}
              selectedMood={selectedMood}
              selectedInterestsCount={selectedInterests.length}
              onPickAvatar={() => pickImage([1, 1], setSelectedAvatar)}
              onPickBanner={() => pickImage([16, 9], setBannerFile)}
            />

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setAcceptTerms(!acceptTerms)}
              style={[styles.termsRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    backgroundColor: acceptTerms ? '#ec4899' : 'transparent',
                    borderColor: acceptTerms ? '#ec4899' : colors.glassBorder,
                  },
                ]}
              >
                {acceptTerms && <Icons.Check size={13} color="#ffffff" strokeWidth={3} />}
              </View>
              <Text
                style={[
                  styles.termsText,
                  { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' },
                ]}
              >
                {isRTL
                  ? 'شرایط و قوانین عضویت در اپلیکیشن اکیپ را می‌پذیرم.'
                  : 'I agree to the Ekip Community Guidelines & Terms of Service.'}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      <View
        style={[
          styles.footerWrap,
          {
            paddingBottom: Platform.OS === 'web' ? 12 : Math.max(12, insets.bottom + 6),
          },
        ]}
        pointerEvents="box-none"
      >
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handleNext}
          disabled={!canProceed()}
          style={[
            styles.continueButton,
            {
              borderColor: colors.glassBorderStrong,
              opacity: canProceed() ? 1 : 0.45,
            },
          ]}
        >
          <FrostedGlass
            borderRadius={36}
            marginWidth={16}
            scale={36}
            blurDeviation={2.0}
            overlayOpacity={isDark ? 0.08 : 0.15}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.buttonContent}>
            {isSubmitting ? (
              <ActivityIndicator size="small" color={colors.textPrimary} />
            ) : (
              <>
                <Text style={[styles.continueText, { color: colors.textPrimary }]}>
                  {isFinal
                    ? isRTL
                      ? 'ثبت‌نام و ورود به برنامه'
                      : 'Complete & Enter App'
                    : t('create.continue')}
                </Text>
                <NextIcon
                  size={18}
                  color={colors.textPrimary}
                  strokeWidth={2.4}
                  style={{
                    position: 'absolute',
                    ...(isRTL ? { left: 22 } : { right: 22 }),
                  }}
                />
              </>
            )}
          </View>
        </TouchableOpacity>
      </View>

      <CityPickerSheet
        open={citySheetOpen}
        selectedCityId={selectedCity?.id ?? null}
        onSelect={setSelectedCity}
        onClose={() => setCitySheetOpen(false)}
      />

      {verifyTarget && (
        <VerifyContactSheet
          open={Boolean(verifyTarget)}
          channel={verifyTarget.channel}
          identifier={verifyTarget.identifier}
          onVerified={({ channel, ...proof }) => setProofs((prev) => ({ ...prev, [channel]: proof }))}
          onClose={() => setVerifyTarget(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 20,
    paddingTop: 88,
    paddingBottom: 120,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 4,
    marginBottom: 6,
    lineHeight: 20,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  avatarSection: {
    alignItems: 'center',
    marginVertical: 12,
  },
  avatarHeroWrapper: {
    position: 'relative',
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2.5,
    borderColor: '#ec4899',
    overflow: 'visible',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 8,
  },
  avatarHeroImg: {
    width: '100%',
    height: '100%',
    borderRadius: 48,
  },
  avatarPlaceholder: {
    width: '100%',
    height: '100%',
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarCameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
  },
  avatarHint: {
    fontSize: 12,
    marginTop: 10,
    fontWeight: '600',
  },
  verifyBadgeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
  },
  verifyBadgeText: {
    color: '#10b981',
    fontSize: 11,
    fontWeight: '700',
  },
  oauthEmailHint: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 4,
  },
  genderRow: {
    gap: 8,
  },
  genderChip: {
    flex: 1,
    height: 42,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  validationHint: {
    color: '#f59e0b',
    fontSize: 11,
    fontWeight: '600',
    marginTop: -6,
  },
  citySelectorCard: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  citySelectorRow: {
    alignItems: 'center',
    gap: 10,
  },
  citySelectorText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  searchableCard: {
    padding: 14,
    borderRadius: 22,
    marginTop: 4,
  },
  searchableRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchableIconBox: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchableTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  searchableDesc: {
    fontSize: 11,
    marginTop: 2,
    lineHeight: 16,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedMoodBanner: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 22,
    backgroundColor: 'rgba(236,72,153,0.12)',
    borderWidth: 1.5,
    borderColor: 'rgba(236,72,153,0.4)',
    marginBottom: 4,
  },
  selectedMoodBigEmoji: {
    fontSize: 48,
  },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
    paddingVertical: 4,
  },
  emojiButton: {
    width: 50,
    height: 50,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiItemText: {
    fontSize: 24,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    gap: 10,
  },
  termsText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
  },
  footerWrap: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    zIndex: 900,
  },
  continueButton: {
    position: 'relative',
    height: 56,
    borderRadius: 36,
    borderWidth: 1,
    overflow: 'visible',
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 16 },
          shadowOpacity: 0.35,
          shadowRadius: 28,
        }
      : Platform.OS === 'android'
      ? { elevation: 0 }
      : {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 16 },
          shadowOpacity: 0.35,
          shadowRadius: 28,
          elevation: 14,
        }),
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonContent: {
    width: '100%',
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    position: 'relative',
  },
  continueText: {
    fontSize: 16,
    fontWeight: '700',
  },
});

export const RegisterWizard = React.memo(RegisterWizardComponent);
