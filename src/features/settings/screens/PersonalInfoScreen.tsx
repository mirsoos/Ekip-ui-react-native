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
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isValidAdultBirthDate } from '@/src/features/auth/services/birthDate';
import { useAuthStore } from '@/src/store/authStore';
import { authService, MBTI_LABELS } from '@/src/features/auth/services/authService';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import { useMyProfileQuery } from '@/src/features/auth/services/userQueries';
import { useUserMutations } from '@/src/features/auth/services/userMutations';
import type { ProfileDetailsPayload } from '@/src/features/profile/services/profileService';
import { ProfileMediaEditor, saveProfileMedia, type MediaEdits } from '../components/ProfileMediaEditor';
import { GlassButton, GlassInput } from '@/src/components/glass';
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

export function PersonalInfoScreenComponent({
  onBack,
}: {
  onBack: () => void;
  onOpenVerification?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const me = useAuthStore(s => s.me);
  const updateMe = useAuthStore(s => s.updateMe);
  const sessionId = sessionStorage.getCachedSession()?.userId === me.id ? sessionStorage.getCachedSession()?.sessionId ?? '' : '';
  const myProfileQuery = useMyProfileQuery(me.id, sessionId);
  const userMutations = useUserMutations(me.id, sessionId);
  const savedProfile = useRef(me);
  const initial = savedProfile.current;
  const { colors } = useTheme();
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
  const [bio, setBio] = useState(me.bio ?? '');
  const [birth, setBirth] = useState(me.birth_date ?? '');
  const [gender, setGender] = useState<Gender | null>(me.gender);
  const [media, setMedia] = useState<MediaEdits>({});
  const [interests, setInterests] = useState<string[]>(me.interests ?? []);
  const [mbti, setMbti] = useState(me.personality_type ?? '');
  const [mood, setMood] = useState(me.mood ?? '');
  const [links, setLinks] = useState(() => Object.entries(me.social_links ?? {}).map(([platform, url]) => ({ platform, url })));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
      prev.includes(tag) ? prev.filter((item) => item !== tag) : prev.length >= 20 ? prev : [...prev, tag]
    );
  }, []);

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

        {/* Inputs */}
        <View style={{ gap: spacing.md, marginTop: spacing.md }}>
          <View style={{ flexDirection: rowDir, gap: spacing.md }}>
            <View style={{ flex: 1 }}>
              <GlassInput
                placeholder={isRTL ? 'نام' : 'First Name'}
                value={firstName}
                onChangeText={setFirstName}
              />
            </View>
            <View style={{ flex: 1 }}>
              <GlassInput
                placeholder={isRTL ? 'نام خانوادگی' : 'Last Name'}
                value={lastName}
                onChangeText={setLastName}
              />
            </View>
          </View>

          <GlassInput
            icon="User"
            placeholder={isRTL ? 'نام کاربری (شناسه)' : 'Callsign (username)'}
            value={username}
            onChangeText={setUsername}
          />

          <GlassInput
            icon="Briefcase"
            placeholder={isRTL ? 'سمت / مهارت اصلی' : 'Tactical Role / Rank'}
            value={job}
            onChangeText={setJob}
          />

          <View style={{ flexDirection: rowDir, gap: spacing.md }}>
            <View style={{ flex: 2 }}>
              <GlassInput
                icon="MapPin"
                placeholder={isRTL ? 'شهر / منطقه' : 'Sector HQ / City'}
                value={city}
                editable={false}
                onPress={() => setShowCityPicker(true)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary, textAlign }]}>{t('edit.birth')}</Text>
              <GlassInput
                icon="Calendar"
                placeholder={t('edit.birth')}
                value={birth}
                onChangeText={setBirth}
              />
            </View>
          </View>

          <GlassInput
            placeholder={
              isRTL ? 'بیوگرافی و معرفی کوتاه...' : 'Operational Bio & Clearance Summary...'
            }
            value={bio}
            onChangeText={setBio}
            multiline
            numberOfLines={3}
          />

          <View style={{ marginTop: spacing.xs }}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary, textAlign }]}>
              {isRTL ? 'جنسیت' : 'Gender'}
            </Text>
            <TactileSegmented
              options={genderOptions}
              value={gender ?? ''}
              onChange={(v) => setGender(v as Gender)}
            />
          </View>

          {cityId && <GlassButton onPress={() => { setCityId(null); setCity(''); }}>{t('edit.clearCity')}</GlassButton>}
          <GlassInput value={mbti} onChangeText={setMbti} placeholder={t('edit.personality')} />
          <GlassInput value={mood} onChangeText={setMood} placeholder={t('edit.mood')} />
          {links.map((link, index) => (
            <View key={index} style={{ gap: spacing.sm }}>
              <GlassInput value={link.platform} placeholder={t('edit.platform')}
                onChangeText={platform => setLinks(prev => prev.map((v, i) => i === index ? { ...v, platform } : v))} />
              <GlassInput value={link.url} placeholder={t('edit.url')} autoCapitalize="none"
                onChangeText={url => setLinks(prev => prev.map((v, i) => i === index ? { ...v, url } : v))} />
              <GlassButton onPress={() => setLinks(prev => prev.filter((_, i) => i !== index))}>{t('edit.remove')}</GlassButton>
            </View>
          ))}
          {links.length < 10 && <GlassButton onPress={() => setLinks(prev => [...prev, { platform: '', url: '' }])}>{t('edit.add')}</GlassButton>}
          {/* Interests */}
          <View style={{ marginTop: spacing.sm }}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary, textAlign }]}>
              {isRTL ? 'مهارت‌ها و حوزه‌های فعالیت' : 'Operational Disciplines & Skills'}
            </Text>
            <View style={[styles.chipsWrap, { flexDirection: rowDir }]}>
              {allInterests.map((interest) => {
                const active = interests.includes(interest);
                return (
                  <TouchableOpacity
                    key={interest}
                    activeOpacity={0.8}
                    onPress={() => toggleInterest(interest)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.brandPink : colors.glassThinBg,
                        borderColor: active ? colors.brandPink : colors.glassBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? colors.white : colors.textSecondary },
                      ]}
                    >
                      {interest}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={{ marginTop: spacing.xl }}>
            <GlassButton size="lg" fullWidth disabled={isSaving} onPress={handleSave}>
              {isRTL ? 'ذخیره تغییرات' : 'Save Dossier Changes'}
            </GlassButton>
          </View>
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
    </KeyboardAvoidingView>
  );
}

export const PersonalInfoScreen = React.memo(PersonalInfoScreenComponent);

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
    marginBottom: spacing.xs,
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
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
