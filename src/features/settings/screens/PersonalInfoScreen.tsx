// --- START OF FILE PersonalInfoScreen.tsx ---

import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Modal,
  type ViewStyle,
} from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isValidAdultBirthDate } from '@/src/features/auth/services/birthDate';
import { useAuthStore } from '@/src/store/authStore';
import { authService, MBTI_LABELS } from '@/src/features/auth/services/authService';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import { useMyProfileQuery } from '@/src/features/auth/services/userQueries';
import { useUserMutations } from '@/src/features/auth/services/userMutations';
import type { ProfileDetailsPayload } from '@/src/features/profile/services/profileService';
import { ProfileMediaEditor, saveProfileMedia, type MediaEdits } from '../components/ProfileMediaEditor';
import { WebDateInput } from '../components/WebDateInput';
import { InterestChoice } from '../components/InterestChoice';
import { GlassButton, GlassCard, GlassInput } from '@/src/components/glass';
import { Icon, type IconName } from '@/src/lib/icons';
import { TactileSegmented } from '@/src/components/common/TactileSegmented';
import { allInterests } from '@/src/lib/demoData';
import { useTheme, spacing, radii, sharedStyles } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { parseGrpcError } from '@/src/services/grpc';
import { CityPickerSheet, type SelectedCity } from '@/src/features/auth/components/CityPickerSheet';
import { locationService } from '@/src/services/location/locationService';
import type { Gender } from '@/src/types/database';

const interestIcons: Record<string, IconName> = {
  'کافه‌گردی': 'Coffee',
  'بوردگیم': 'Gamepad2',
  'کوهنوردی': 'MapPinned',
  'عکاسی': 'Camera',
  'سینما و فیلم': 'Video',
  'مافیا': 'Users',
  'اتاق فرار': 'Lock',
  'ورزش و فیتنس': 'Dumbbell',
  'دویدن': 'Activity',
  'دوچرخه‌سواری': 'Route',
  'کمپینگ و سفر': 'Plane',
  'موسیقی و کنسرت': 'Music',
  'برنامه‌نویسی و تک': 'Layers',
  'کتاب‌خوانی': 'BookOpen',
  'طراحی و هنر': 'Palette',
  'زبان انگلیسی': 'Globe',
  'پادکست': 'Radio',
  'غذا و رستوران‌گردی': 'Utensils',
  'پدل و تنیس': 'CircleDot',
  'توسعه فردی': 'TrendingUp',
};

export function PersonalInfoScreenComponent({
  onBack,
  onSaveStateChange,
}: {
  onBack: () => void;
  onOpenVerification?: () => void;
  onSaveStateChange?: (handler: () => void, isSaving: boolean) => void;
}) {
  const insets = useSafeAreaInsets();
  const me = useAuthStore(s => s.me);
  const updateMe = useAuthStore(s => s.updateMe);
  const sessionId = sessionStorage.getCachedSession()?.userId === me.id ? sessionStorage.getCachedSession()?.sessionId ?? '' : '';
  const myProfileQuery = useMyProfileQuery(me.id || 'unavailable', sessionId);
  const userMutations = useUserMutations(me.id, sessionId);
  const savedProfile = useRef(me);
  const initial = savedProfile.current;
  const { colors, isDark } = useTheme();
  const { isRTL, language, t } = useI18n();
  const { showToast } = useToast();

  const [isSaving, setIsSaving] = useState(false);

  const [firstName, setFirstName] = useState(me.first_name);
  const [lastName, setLastName] = useState(me.last_name);
  const [username, setUsername] = useState(me.username);
  const [job, setJob] = useState(me.job ?? '');
  const [city, setCity] = useState(me.city ?? '');
  const [cityId, setCityId] = useState<string | null>(me.city_id ?? null);
  const [showCityPicker, setShowCityPicker] = useState(false);
  const [interestSearch, setInterestSearch] = useState('');
  const [bio, setBio] = useState(me.bio ?? '');
  const [birth, setBirth] = useState(me.birth_date ?? '');
  const [birthDraft, setBirthDraft] = useState<Date | null>(null);
  const [showBirthPicker, setShowBirthPicker] = useState(false);
  const [gender, setGender] = useState<Gender | null>(me.gender);
  const [media, setMedia] = useState<MediaEdits>({});
  const [interests, setInterests] = useState<string[]>(me.interests ?? []);
  const [mbti, setMbti] = useState(me.personality_type ?? '');
  const [mood, setMood] = useState(me.mood ?? '');
  const [links, setLinks] = useState(() => Object.entries(me.social_links ?? {}).map(([platform, url]) => ({ platform, url })));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const birthBounds = useMemo(() => {
    const now = new Date();
    return {
      minimum: new Date(now.getFullYear() - 120, now.getMonth(), now.getDate()),
      maximum: new Date(now.getFullYear() - 18, now.getMonth(), now.getDate()),
    };
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => {
      sub.remove();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [onBack]);

  const toggleInterest = useCallback((tag: string) => {
    setInterests((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : prev.length >= allInterests.length ? prev : [...prev, tag]
    );
  }, []);

  const filteredInterests = useMemo(() => {
    const query = interestSearch.trim().toLocaleLowerCase(language);
    return query
      ? allInterests.filter(interest => interest.toLocaleLowerCase(language).includes(query))
      : allInterests;
  }, [interestSearch, language]);

  const openBirthPicker = () => {
    Keyboard.dismiss();
    const currentDate = parseIsoDate(birth) ?? birthBounds.maximum;
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: currentDate,
        mode: 'date',
        minimumDate: birthBounds.minimum,
        maximumDate: birthBounds.maximum,
        positiveButton: { label: t('edit.dateConfirm') },
        negativeButton: { label: t('common.cancel') },
        onValueChange: (_event, selectedDate) => {
          if (selectedDate) setBirth(formatIsoDate(selectedDate));
        },
      });
      return;
    }
    setBirthDraft(currentDate);
    setShowBirthPicker(true);
  };

  const handleSave = async () => {
    Keyboard.dismiss();
    if (isSaving) return;
    const type = MBTI_LABELS.findIndex(label => label === mbti.trim().toUpperCase());
    const changedBirth = birth !== (initial.birth_date ?? '');
    if (!firstName.trim() || !lastName.trim() || firstName.trim().length > 100 || lastName.trim().length > 100 ||
        !/^[a-z0-9_.]{3,50}$/i.test(username.trim()) || type < 0 || job.length > 150 || bio.length > 1000 ||
        (changedBirth && !isValidAdultBirthDate(birth)) ||
        links.some(x => !x.platform.trim() || !x.url.trim()) || new Set(links.map(x => x.platform.trim().toLowerCase())).size !== links.length) {
      showToast(t('edit.invalid'), 'error');
      return;
    }
    const patch: ProfileDetailsPayload = {};
    if (firstName.trim() !== initial.first_name) patch.firstName = firstName.trim();
    if (lastName.trim() !== initial.last_name) patch.lastName = lastName.trim();
    if (job.trim() !== (initial.job ?? '')) patch.jobTitle = job.trim() || null;
    if (bio.trim() !== (initial.bio ?? '')) patch.bio = bio.trim() || null;
    if (cityId !== initial.city_id) patch.cityId = cityId;
    if (changedBirth) patch.birthDate = birth;
    if (gender && gender !== initial.gender) patch.userGender = gender === 'male' ? 0 : gender === 'female' ? 1 : 2;
    if (mbti !== (initial.personality_type ?? '')) patch.mbtiTypes = type || null;
    setIsSaving(true);
    try {
      if (username.trim().toLowerCase() !== initial.username.toLowerCase()) {
        if (!await authService.isUsernameAvailable(username)) {
          showToast(t('auth.usernameTaken'), 'error');
          return;
        }
        await userMutations.changeUsername.mutateAsync(username);
        savedProfile.current = { ...savedProfile.current, username: username.trim().toLowerCase() };
      }
      if (Object.keys(patch).length) {
        await userMutations.updateProfileDetails.mutateAsync(patch);
        savedProfile.current = {
          ...savedProfile.current,
          first_name: firstName.trim(), last_name: lastName.trim(), job: job.trim() || null,
          bio: bio.trim() || null, city_id: cityId, city: city || null,
          birth_date: birth, gender, personality_type: mbti || null,
        };
      }
      if (JSON.stringify(interests) !== JSON.stringify(initial.interests ?? [])) {
        await userMutations.updateUserInterests.mutateAsync(interests);
        savedProfile.current = { ...savedProfile.current, interests };
      }
      if (mood.trim() !== (initial.mood ?? '')) {
        await userMutations.setMoodWidget.mutateAsync({
        moodEmoji: mood.trim() || undefined, clearMood: !mood.trim(),
        moodColor: initial.mood_color, moodDescription: initial.mood_description,
        });
        savedProfile.current = { ...savedProfile.current, mood: mood.trim() || null };
      }
      if (JSON.stringify(links.map(x => [x.platform, x.url])) !== JSON.stringify(Object.entries(initial.social_links ?? {}))) {
        await userMutations.updateUserSocialLinks.mutateAsync(links);
        savedProfile.current = {
          ...savedProfile.current,
          social_links: Object.fromEntries(links.map(({ platform, url }) => [platform.trim().toLowerCase(), url.trim()])),
        };
      }
      await saveProfileMedia(media, (input) => userMutations.updateProfileMedia.mutateAsync(input));
      setMedia({});
      const { data: refreshed } = await myProfileQuery.refetch();
      if (!refreshed) throw new Error('Profile refresh returned no data.');
      savedProfile.current = refreshed;
      updateMe(refreshed);
      showToast(isRTL ? 'اطلاعات کاربری با موفقیت به‌روزرسانی شد' : 'Dossier updated successfully');
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        onBack();
      }, 1200);
    } catch (err) {
      await myProfileQuery.refetch().then(({ data: profile }) => {
        if (!profile) throw new Error('Profile refresh returned no data.');
        savedProfile.current = profile;
        updateMe(profile);
      }).catch(() => updateMe(savedProfile.current));
      showToast(parseGrpcError(err, language).message + ' ' + t('edit.partial'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const saveHandlerRef = useRef(handleSave);
  useEffect(() => {
    saveHandlerRef.current = handleSave;
  });
  useEffect(() => {
    if (!onSaveStateChange) return;
    onSaveStateChange(() => { void saveHandlerRef.current(); }, isSaving);
  }, [isSaving, onSaveStateChange]);

  const genderOptions = useMemo(
    () => [
      { label: isRTL ? 'آقا' : 'Male', value: 'male' },
      { label: isRTL ? 'خانم' : 'Female', value: 'female' },
      { label: isRTL ? 'سایر' : 'Other', value: 'other' },
    ],
    [isRTL]
  );

  const rowDir = isRTL ? ('row-reverse' as const) : ('row' as const);
  const textAlign = isRTL ? ('right' as const) : ('left' as const);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={true}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: getSinglePillContentPaddingTop(insets.top),
            paddingBottom: spacing.bottomNavClearance + spacing.xxxl + insets.bottom,
          },
        ]}
      >
        <ProfileMediaEditor avatar={me.avatar_url} banner={me.banner_url} edits={media} onChange={setMedia} />

        <View style={{ gap: spacing.md, marginTop: spacing.lg }}>
          <FormSection title={t('edit.sectionIdentity')} colors={colors} textAlign={textAlign}>
            <View style={{ flexDirection: rowDir, gap: spacing.md }}>
              <FormField label={t('auth.firstName')} colors={colors} textAlign={textAlign} style={{ flex: 1 }}>
                <GlassInput placeholder={t('auth.firstName')} value={firstName} onChangeText={setFirstName} />
              </FormField>
              <FormField label={t('auth.lastName')} colors={colors} textAlign={textAlign} style={{ flex: 1 }}>
                <GlassInput placeholder={t('auth.lastName')} value={lastName} onChangeText={setLastName} />
              </FormField>
            </View>
            <FormField label={t('auth.username')} hint={t('edit.usernameHint')} colors={colors} textAlign={textAlign}>
              <GlassInput icon="User" placeholder={t('auth.username')} value={username} onChangeText={setUsername} autoCapitalize="none" />
            </FormField>
            <View style={{ flexDirection: rowDir, gap: spacing.md }}>
              <FormField label={t('edit.city')} colors={colors} textAlign={textAlign} style={{ flex: 1.4 }}>
                <GlassInput icon="MapPin" trailingIcon="ChevronDown" placeholder={t('edit.city')} value={city} editable={false} onPress={() => setShowCityPicker(true)} />
              </FormField>
              <FormField label={t('edit.birthLabel')} colors={colors} textAlign={textAlign} style={{ flex: 1 }}>
                {Platform.OS === 'web' ? (
                  <WebDateInput
                    value={birth}
                    onChangeText={setBirth}
                    label={t('edit.birthLabel')}
                    minimumDate={formatIsoDate(birthBounds.minimum)}
                    maximumDate={formatIsoDate(birthBounds.maximum)}
                  />
                ) : (
                  <GlassInput
                    icon="Calendar"
                    placeholder="YYYY-MM-DD"
                    value={birth}
                    editable={false}
                    onPress={openBirthPicker}
                  />
                )}
              </FormField>
            </View>
            <FormField label={t('edit.gender')} colors={colors} textAlign={textAlign}>
              <TactileSegmented options={genderOptions} value={gender ?? ''} onChange={(v) => setGender(v as Gender)} />
            </FormField>
          </FormSection>

          <FormSection title={t('edit.sectionProfile')} colors={colors} textAlign={textAlign}>
            <FormField label={t('edit.job')} colors={colors} textAlign={textAlign}>
              <GlassInput icon="Briefcase" placeholder={t('edit.job')} value={job} onChangeText={setJob} />
            </FormField>
            <FormField label={t('edit.bio')} colors={colors} textAlign={textAlign}>
              <GlassInput placeholder={t('edit.bio')} value={bio} onChangeText={setBio} multiline numberOfLines={4} />
            </FormField>
            <View style={{ flexDirection: rowDir, gap: spacing.md }}>
              <FormField label={t('edit.personality')} colors={colors} textAlign={textAlign} style={{ flex: 1 }}>
                <GlassInput value={mbti} onChangeText={setMbti} placeholder="INTJ" autoCapitalize="characters" />
              </FormField>
              <FormField label={t('edit.mood')} colors={colors} textAlign={textAlign} style={{ flex: 1 }}>
                <GlassInput value={mood} onChangeText={setMood} placeholder="🙂" />
              </FormField>
            </View>
          </FormSection>

          <FormSection title={t('edit.sectionSocial')} subtitle={t('edit.linksHint')} colors={colors} textAlign={textAlign}>
            {links.map((link, index) => (
              <GlassCard key={index} variant="thin" style={styles.linkCard}>
                <View style={[styles.linkHeading, { flexDirection: rowDir }]}>
                  <Text style={[styles.linkTitle, { color: colors.textPrimary, textAlign }]}>
                    {link.platform.trim() || `${t('edit.platform')} ${index + 1}`}
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={t('edit.remove')}
                    activeOpacity={0.75}
                    onPress={() => setLinks(prev => prev.filter((_, i) => i !== index))}
                    style={[styles.removeLinkButton, { borderColor: colors.glassBorder, backgroundColor: colors.glassThinBg }]}
                  >
                    <Icon name="Trash" size={16} color={colors.danger} />
                  </TouchableOpacity>
                </View>
                <FormField label={t('edit.platform')} colors={colors} textAlign={textAlign}>
                  <GlassInput value={link.platform} placeholder={t('edit.platform')}
                    onChangeText={platform => setLinks(prev => prev.map((v, i) => i === index ? { ...v, platform } : v))} />
                </FormField>
                <FormField label={t('edit.url')} colors={colors} textAlign={textAlign}>
                  <GlassInput value={link.url} placeholder="https://…" autoCapitalize="none"
                    onChangeText={url => setLinks(prev => prev.map((v, i) => i === index ? { ...v, url } : v))} />
                </FormField>
              </GlassCard>
            ))}
            {links.length < 10 && (
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.75}
                onPress={() => setLinks(prev => [...prev, { platform: '', url: '' }])}
                style={[styles.addLinkButton, { flexDirection: rowDir, borderColor: colors.glassBorderStrong, backgroundColor: colors.glassThinBg }]}
              >
                <Icon name="Plus" size={17} color={colors.brandPink} />
                <Text style={[styles.addLinkText, { color: colors.textPrimary }]}>{t('edit.add')}</Text>
              </TouchableOpacity>
            )}
          </FormSection>

          <FormSection title={t('edit.sectionInterests')} colors={colors} textAlign={textAlign}>
            <View style={[styles.interestsSummaryHeader, { flexDirection: rowDir }]}>
              <Text style={[styles.interestsCount, { color: colors.textSecondary }]}>
                {t('edit.interestCount', { count: interests.length, total: allInterests.length })}
              </Text>
            </View>
            <GlassInput
              icon="Search"
              value={interestSearch}
              onChangeText={setInterestSearch}
              placeholder={t('edit.searchInterests')}
              autoCapitalize="none"
            />
            {filteredInterests.length ? (
              <View style={[styles.interestOptions, { flexDirection: rowDir }]}>
                {filteredInterests.map(interest => (
                  <InterestChoice
                    key={interest}
                    label={interest}
                    icon={interestIcons[interest]}
                    selected={interests.includes(interest)}
                    style={styles.interestOption}
                    onPress={() => toggleInterest(interest)}
                  />
                ))}
              </View>
            ) : (
              <Text style={[styles.interestsNotFound, { color: colors.textSecondary, textAlign }]}>
                {t('edit.interestsNotFound')}
              </Text>
            )}
          </FormSection>

          {!onSaveStateChange && (
            <View style={{ marginTop: spacing.xs }}>
              <GlassButton size="lg" fullWidth disabled={isSaving} onPress={handleSave}>
                {t('edit.save')}
              </GlassButton>
            </View>
          )}
        </View>
      </ScrollView>
      <CityPickerSheet
        open={showCityPicker}
        selectedCityId={cityId}
        onSelect={(selected: SelectedCity) => {
          setCityId(selected.id);
          setCity(selected.label);
          locationService.rememberCityLabel(selected.id, selected.label);
        }}
        onClose={() => setShowCityPicker(false)}
      />
      {Platform.OS === 'ios' && (
        <Modal
          visible={showBirthPicker}
          transparent
          animationType="slide"
          onRequestClose={() => setShowBirthPicker(false)}
        >
          <View style={[styles.birthModalOverlay, { backgroundColor: colors.overlay }]}>
            <GlassCard style={styles.birthModalCard}>
              <Text style={[styles.birthModalTitle, { color: colors.textPrimary, textAlign }]}>
                {t('edit.datePickerTitle')}
              </Text>
              {birthDraft && (
                <DateTimePicker
                  value={birthDraft}
                  mode="date"
                  display="spinner"
                  minimumDate={birthBounds.minimum}
                  maximumDate={birthBounds.maximum}
                  locale={isRTL ? 'fa-IR' : 'en-US'}
                  themeVariant={isDark ? 'dark' : 'light'}
                  accentColor={colors.brandPink}
                  onValueChange={(_event, selectedDate) => {
                    if (selectedDate) setBirthDraft(selectedDate);
                  }}
                />
              )}
              <View style={[styles.birthModalActions, { flexDirection: rowDir }]}>
                <GlassButton
                  variant="secondary"
                  style={styles.birthModalAction}
                  onPress={() => setShowBirthPicker(false)}
                >
                  {t('common.cancel')}
                </GlassButton>
                <GlassButton
                  style={styles.birthModalAction}
                  onPress={() => {
                    if (birthDraft) setBirth(formatIsoDate(birthDraft));
                    setShowBirthPicker(false);
                  }}
                >
                  {t('edit.dateConfirm')}
                </GlassButton>
              </View>
            </GlassCard>
          </View>
        </Modal>
      )}
    </KeyboardAvoidingView>
  );
}

export const PersonalInfoScreen = React.memo(PersonalInfoScreenComponent);

function FormSection({ title, subtitle, colors, textAlign, children }: {
  title: string;
  subtitle?: string;
  colors: ReturnType<typeof useTheme>['colors'];
  textAlign: 'left' | 'right';
  children: React.ReactNode;
}) {
  return (
    <GlassCard style={styles.sectionCard}>
      <View style={styles.sectionHeading}>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary, textAlign }]}>{title}</Text>
        {subtitle ? <Text style={[styles.sectionSubtitle, { color: colors.textSecondary, textAlign }]}>{subtitle}</Text> : null}
      </View>
      <View style={styles.sectionFields}>{children}</View>
    </GlassCard>
  );
}

function FormField({ label, hint, colors, textAlign, style, children }: {
  label: string;
  hint?: string;
  colors: ReturnType<typeof useTheme>['colors'];
  textAlign: 'left' | 'right';
  style?: ViewStyle;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.formField, style]}>
      <Text style={[styles.fieldLabel, { color: colors.textSecondary, textAlign }]}>{label}</Text>
      {children}
      {hint ? <Text style={[styles.fieldHint, { color: colors.textTertiary, textAlign }]}>{hint}</Text> : null}
    </View>
  );
}

function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const parsed = new Date(year, month, day);
  return parsed.getFullYear() === year && parsed.getMonth() === month && parsed.getDate() === day
    ? parsed
    : null;
}

function formatIsoDate(value: Date): string {
  const year = String(value.getFullYear()).padStart(4, '0');
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const styles = StyleSheet.create({
  container: {
    ...sharedStyles.screenContainer,
  },
  scrollContent: {
    paddingHorizontal: spacing.screenPadding,
    paddingBottom: spacing.huge,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  sectionCard: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  sectionHeading: {
    gap: spacing.xxs,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 12,
    lineHeight: 18,
  },
  sectionFields: {
    gap: spacing.md,
  },
  formField: {
    gap: spacing.xs,
  },
  fieldHint: {
    fontSize: 11,
    lineHeight: 16,
  },
  linkCard: {
    padding: spacing.md,
    gap: spacing.md,
  },
  linkHeading: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  linkTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  removeLinkButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
    borderWidth: 1,
  },
  addLinkButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  addLinkText: {
    fontSize: 13,
    fontWeight: '700',
  },
  birthModalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: spacing.screenPadding,
    paddingBottom: spacing.xl,
  },
  birthModalCard: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  birthModalTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  birthModalActions: {
    gap: spacing.sm,
  },
  birthModalAction: {
    flex: 1,
  },
  avatarChoice: {
    width: 60,
    height: 60,
    borderRadius: radii.card,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  interestsSummaryHeader: {
    alignItems: 'center',
  },
  interestsCount: {
    fontSize: 12,
    fontWeight: '700',
  },
  interestOptions: {
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  interestOption: {
    width: '48%',
  },
  interestsNotFound: {
    width: '100%',
    paddingVertical: spacing.xl,
    fontSize: 13,
  },
});
