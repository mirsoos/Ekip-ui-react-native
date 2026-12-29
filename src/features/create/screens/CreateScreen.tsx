// --- START OF FILE CreateScreen.tsx ---

import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Platform,
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  BackHandler,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { useEkipStore } from '@/src/store/ekipStore';
import { useNotificationStore } from '@/src/store/notificationStore';
import { GlassInput, GlassToggle } from '@/src/components/glass';
import { TactileSegmented } from '@/src/components/common/TactileSegmented';
import { CoverPicker } from '../components/CoverPicker';
import { CategoryTypeSelector } from '../components/CategoryTypeSelector';
import { TagSelector } from '../components/TagSelector';
import { AISuggestionsSheet } from '../components/AISuggestionsSheet';
import { SelectMembersSheet } from '../components/SelectMembersSheet';
import { CityPickerSheet, type SelectedCity } from '@/src/features/auth/components/CityPickerSheet';
import { allInterests } from '@/src/lib/demoData';
import { useTheme, spacing, sharedStyles } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { parseGrpcError } from '@/src/services/grpc';
import { locationService } from '@/src/services/location/locationService';
import { useAuthStore } from '@/src/store/authStore';
import { ekipService } from '@/src/features/ekip/services/ekipService';
import { mediaService, MediaUsageContext } from '@/src/services/media/mediaService';
import type { Group, GroupCategory, GroupType, Profile } from '@/src/types/database';

const coverOptions = [
  'https://images.pexels.com/photos/167964/pexels-photo-167964.jpeg?auto=compress&cs=tinysrgb&w=800&h=400&fit=crop',
  'https://images.pexels.com/photos/3184292/pexels-photo-3184292.jpeg?auto=compress&cs=tinysrgb&w=800&h=400&fit=crop',
  'https://images.pexels.com/photos/884600/pexels-photo-884600.jpeg?auto=compress&cs=tinysrgb&w=800&h=400&fit=crop',
  'https://images.pexels.com/photos/1654748/pexels-photo-1654748.jpeg?auto=compress&cs=tinysrgb&w=800&h=400&fit=crop',
  'https://images.pexels.com/photos/6952383/pexels-photo-6952383.jpeg?auto=compress&cs=tinysrgb&w=800&h=400&fit=crop',
];

const totalSteps = 4;

function formatLocalDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function localDateAfterDays(days: number): string {
  const date = new Date(Date.now());
  date.setDate(date.getDate() + days);
  return formatLocalDateInput(date);
}

export interface CreateScreenHandle {
  handleNext: () => void;
  handlePrev: () => void;
  openAI: () => void;
  canProceed: () => boolean;
  step: number;
  totalSteps: number;
}

export const CreateScreen = React.memo(
  React.forwardRef<
    CreateScreenHandle,
    {
      onBack: () => void;
      onCreated: (group: Group) => void;
      onStateChange?: (state: { step: number; canProceed: boolean }) => void;
    }
  >(function CreateScreen({ onBack, onCreated, onStateChange }, ref) {
    const me = useAuthStore((s) => s.me);
    const addGroup = useEkipStore((s) => s.addGroup);
    const addNotification = useNotificationStore((s) => s.addNotification);
    const insets = useSafeAreaInsets();
    const { colors } = useTheme();
    const { t, isRTL, language } = useI18n();
    const { showToast } = useToast();
    const meCityId = useAuthStore((s) => s.me.city_id ?? null);
    const meCityLabel = useAuthStore((s) => s.me.city ?? null);

    const [step, setStep] = useState(0);
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [category, setCategory] = useState<GroupCategory>('entertainment');
    const [groupType, setGroupType] = useState<GroupType>('solo');
    const [initialMembers, setInitialMembers] = useState<Profile[]>([]);
    const [showMembersSheet, setShowMembersSheet] = useState(false);
    const scrollViewRef = useRef<any>(null);
    const [minMembers, setMinMembers] = useState('2');
    const [maxMembers, setMaxMembers] = useState('10');
    const [city, setCity] = useState(meCityLabel ?? '');
    const [cityId, setCityId] = useState<string | null>(meCityId);
    const [cityLat, setCityLat] = useState<number | null>(null);
    const [cityLng, setCityLng] = useState<number | null>(null);
    const [showCityPicker, setShowCityPicker] = useState(false);
    const [subCategory, setSubCategory] = useState('');
    const [addressDetail, setAddressDetail] = useState('');
    const [durationHours, setDurationHours] = useState('2');
    const [locationName, setLocationName] = useState('');
    const [tags, setTags] = useState<string[]>(['عملیات تاکتیکی', 'شناسایی و دیده‌بانی']);
    const [ageMin, setAgeMin] = useState('');
    const [ageMax, setAgeMax] = useState('');
    const [requiredLevel, setRequiredLevel] = useState('');
    const [requiredHonor, setRequiredHonor] = useState('');
    const [genderPref, setGenderPref] = useState('any');
    const [avgCost] = useState('');
    const [coverUrl, setCoverUrl] = useState(coverOptions[0]);
    const [coverMediaAssetId, setCoverMediaAssetId] = useState<string | null>(null);
    const [isUploadingCover, setIsUploadingCover] = useState(false);
    const [premiumOnly, setPremiumOnly] = useState(false);
    const [autoAccept, setAutoAccept] = useState(false);
    const [isRepeating, setIsRepeating] = useState(false);
    const [eventDate, setEventDate] = useState(() => localDateAfterDays(3));
    const [eventTime, setEventTime] = useState('18:00');
    const [showAI, setShowAI] = useState(false);
    const [isCreating, setIsCreating] = useState(false);

    // انیمیشن ورود نرم هر مرحله روی موبایل و وب (معادل کلاس animate-raise)
    const [stepAnim] = useState(() => new Animated.Value(1));

    const lastAnimatedStep = useRef<number | null>(null);
    useFocusEffect(useCallback(() => {
      if (lastAnimatedStep.current === step) return;
      lastAnimatedStep.current = step;
      stepAnim.stopAnimation();
      stepAnim.setValue(0);
      scrollViewRef.current?.scrollTo({ y: 0, animated: false });
      Animated.timing(stepAnim, {
        toValue: 1,
        duration: 420,
        easing: Easing.bezier(0.16, 1, 0.3, 1),
        useNativeDriver: Platform.OS !== 'web',
      }).start();
      return () => {
        stepAnim.stopAnimation();
        stepAnim.setValue(1);
      };
    }, [step, stepAnim]));

    const stepTranslateY = stepAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [32, 0],
    });

    const canProceed = useCallback((): boolean => {
      if (step === 0) {
        const basicValid = title.trim().length > 2 && description.trim().length > 5;
        const membersValid =
          groupType === 'solo'
            ? true
            : groupType === 'couple'
            ? initialMembers.length === 1
            : initialMembers.length >= 1;
        return basicValid && membersValid;
      }
      if (step === 1) return Boolean(minMembers && cityId);
      if (step === 2) return true;
      if (step === 3) return Boolean(eventDate && eventTime) && !isUploadingCover;
      return true;
    }, [step, title, description, groupType, initialMembers.length, minMembers, cityId, eventDate, eventTime, isUploadingCover]);

    const toggleInitialMember = useCallback(
      (profile: Profile) => {
        setInitialMembers((prev) => {
          const exists = prev.some((m) => m.id === profile.id);
          if (exists) {
            return prev.filter((m) => m.id !== profile.id);
          }
          if (groupType === 'couple') {
            return [profile];
          }
          return [...prev, profile];
        });
      },
      [groupType]
    );

    const toggleTag = useCallback((tag: string) => {
      setTags((prev) =>
        prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
      );
    }, []);

    const handleCitySelect = useCallback(async (selected: SelectedCity) => {
      setCityId(selected.id);
      setCity(selected.label);
      locationService.rememberCityLabel(selected.id, selected.label);
      try {
        const countries = await locationService.getActiveCountries();
        const preferred = countries.find((c) => c.isoCode.toUpperCase() === 'IR') ?? countries[0];
        if (!preferred) return;
        const res = await locationService.searchCities({ countryId: preferred.id, pageSize: 50 });
        const matched = res.items.find((item) => item.id === selected.id);
        if (matched) {
          setCityLat(matched.latitude);
          setCityLng(matched.longitude);
        }
      } catch {
        // Coordinates fall back to defaults below.
      }
    }, []);

    const handleSelectCover = useCallback((url: string) => {
      setCoverUrl(url);
      setCoverMediaAssetId(null);
    }, []);

    const handleUploadCover = useCallback(async () => {
      if (isUploadingCover) return;
      try {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [2, 1],
          quality: 0.9,
        });
        if (result.canceled) return;

        const selected = result.assets[0];
        if (!selected) return;
        setIsUploadingCover(true);
        const uploaded = await mediaService.uploadMedia({
          uri: selected.uri,
          mimeType: selected.mimeType,
          fileName: selected.fileName,
          usageContext: MediaUsageContext.EKIP_COVER,
        });
        setCoverMediaAssetId(uploaded.asset.id);
        setCoverUrl(uploaded.readUrl ?? selected.uri);
      } catch (error) {
        showToast(parseGrpcError(error, language).message, 'error');
      } finally {
        setIsUploadingCover(false);
      }
    }, [isUploadingCover, language, showToast]);

    const handleCreate = useCallback(async () => {
      Keyboard.dismiss();
      if (isCreating || isUploadingCover) return;
      if (!cityId) {
        showToast(isRTL ? 'لطفاً شهر را انتخاب کنید' : 'Please select a city', 'error');
        return;
      }
      const minMembersNum = parseInt(minMembers, 10) || 2;
      const maxMembersNum = parseInt(maxMembers, 10) || 10;
      const eventLocalDate = new Date(`${eventDate}T${eventTime}:00`);
      if (Number.isNaN(eventLocalDate.getTime())) {
        showToast(isRTL ? 'تاریخ یا ساعت معتبر نیست' : 'Enter a valid date and time', 'error');
        return;
      }
      const eventIso = eventLocalDate.toISOString();
      const joinDeadlineLocalDate = new Date(eventLocalDate.getTime() - 24 * 60 * 60 * 1000);
      const joinDeadlineIso = joinDeadlineLocalDate.toISOString();
      const effectiveAddress = (addressDetail.trim() || locationName.trim() || city.trim()).trim();

      setIsCreating(true);
      try {
        const ekipId = await ekipService.createEkip({
          title: title.trim(),
          description: description.trim(),
          category,
          subCategory: subCategory.trim() || (category === 'work' ? 'Business' : 'Entertainment'),
          groupType,
          cityId,
          locationName: locationName.trim() || city.trim(),
          addressDetail: effectiveAddress.length >= 5 ? effectiveAddress : `${city.trim()} - ${effectiveAddress}`.padEnd(5, ' ').trim(),
          latitude: cityLat ?? 35.6892,
          longitude: cityLng ?? 51.389,
          minMembers: Math.max(2, minMembersNum),
          maxMembers: maxMembersNum >= minMembersNum ? maxMembersNum : minMembersNum,
          durationHours: Math.max(0.5, parseFloat(durationHours) || 2),
          eventDateTimeIso: eventIso,
          joinDeadlineIso: joinDeadlineIso < new Date().toISOString() ? new Date(Date.now() + 60 * 60 * 1000).toISOString() : joinDeadlineIso,
          targetGender: genderPref,
          minAge: ageMin ? parseInt(ageMin, 10) : null,
          maxAge: ageMax ? parseInt(ageMax, 10) : null,
          minLevel: requiredLevel ? parseInt(requiredLevel, 10) : null,
          minHonor: requiredHonor ? parseInt(requiredHonor, 10) : null,
          premiumOnly,
          isAutoAccept: autoAccept,
          estimatedCost: avgCost ? parseFloat(avgCost) : null,
          tags,
          mediaAssetIds: coverMediaAssetId ? [coverMediaAssetId] : [],
          hostCompanionUserIds: initialMembers.map((m) => m.id),
        });

        const newGroup: Group = {
          id: ekipId,
          owner_id: me.id,
          title: title.trim(),
          description: description.trim(),
          category,
          group_type: groupType,
          min_members: Math.max(2, minMembersNum),
          max_members: maxMembersNum,
          city: city.trim(),
          city_id: cityId,
          location_name: locationName.trim() || null,
          latitude: cityLat,
          longitude: cityLng,
          tags,
          age_min: ageMin ? parseInt(ageMin, 10) : null,
          age_max: ageMax ? parseInt(ageMax, 10) : null,
          required_level: requiredLevel ? parseInt(requiredLevel, 10) : null,
          required_honor: requiredHonor ? parseInt(requiredHonor, 10) : null,
          gender_preference: (genderPref as any) || 'any',
          avg_cost: avgCost ? parseInt(avgCost, 10) : 0,
          cover_url: coverUrl,
          premium_only: premiumOnly,
          visibility: 'public',
          auto_accept: autoAccept,
          is_repeating: isRepeating,
          event_date: eventIso,
          views: 0,
          member_count: 1 + initialMembers.length,
          created_at: new Date().toISOString(),
          owner: me,
        };

        addGroup(newGroup);
        addNotification({
          type: 'group_request',
          title: isRTL ? 'اکیپ جدید مستقر شد' : 'Ekip Deployed',
          body: isRTL
            ? `اکیپ «${title}» با موفقیت در ${city} ثبت و منتشر گردید.`
            : `"${title}" has been registered and broadcast across ${city}.`,
          icon: 'Rocket',
        });
        onCreated(newGroup);
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      } finally {
        setIsCreating(false);
      }
    }, [
      isCreating,
      isUploadingCover,
      title,
      description,
      category,
      subCategory,
      groupType,
      cityId,
      city,
      cityLat,
      cityLng,
      minMembers,
      maxMembers,
      locationName,
      addressDetail,
      durationHours,
      tags,
      ageMin,
      ageMax,
      requiredLevel,
      requiredHonor,
      genderPref,
      avgCost,
      coverUrl,
      coverMediaAssetId,
      premiumOnly,
      autoAccept,
      isRepeating,
      eventDate,
      eventTime,
      initialMembers,
      me,
      addGroup,
      addNotification,
      isRTL,
      language,
      showToast,
      onCreated,
    ]);

    const handleNext = useCallback(() => {
      Keyboard.dismiss();
      if (step < totalSteps - 1) {
        setStep((prev) => prev + 1);
      } else {
        handleCreate();
      }
    }, [step, handleCreate]);

    const handlePrev = useCallback(() => {
      Keyboard.dismiss();
      if (step === 0) onBack();
      else setStep((prev) => prev - 1);
    }, [step, onBack]);

    // پشتیبانی از دکمه Back فیزیکی اندروید بین مراحل ۴ گانه
    useFocusEffect(useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (showAI) {
          setShowAI(false);
          return true;
        }
        if (showMembersSheet) {
          setShowMembersSheet(false);
          return true;
        }
        handlePrev();
        return true;
      });
      return () => sub.remove();
    }, [showAI, showMembersSheet, handlePrev]));

    React.useImperativeHandle(
      ref,
      () => ({
        handleNext,
        handlePrev,
        openAI: () => setShowAI(true),
        canProceed,
        step,
        totalSteps,
      }),
      [handleNext, handlePrev, canProceed, step]
    );

    const stepReady = canProceed();
    useEffect(() => {
      onStateChange?.({ step, canProceed: stepReady });
    }, [step, stepReady, onStateChange]);

    const scrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => () => {
      if (scrollTimer.current !== null) clearTimeout(scrollTimer.current);
    }, []);

    const handleChangeGroupType = useCallback((type: GroupType) => {
      if (scrollTimer.current !== null) clearTimeout(scrollTimer.current);
      setGroupType(type);
      if (type === 'couple') {
        setInitialMembers((prev) => (prev.length > 1 ? [prev[0]] : prev));
      }
      if (type !== 'solo') {
        scrollTimer.current = setTimeout(() => {
          scrollViewRef.current?.scrollToEnd({ animated: true });
        }, 120);
      }
    }, []);

    const handleOpenMembersSheet = useCallback(() => {
      Keyboard.dismiss();
      setShowMembersSheet(true);
    }, []);

    const handleCloseMembersSheet = useCallback(() => {
      setShowMembersSheet(false);
    }, []);

    const handleCloseAI = useCallback(() => {
      setShowAI(false);
    }, []);

    const genderOptions = useMemo(
      () => [
        { label: t('create.genderAny'), value: 'any' },
        { label: t('create.genderMale'), value: 'male' },
        { label: t('create.genderFemale'), value: 'female' },
      ],
      [t]
    );

    const rowDir = isRTL ? ('row-reverse' as const) : ('row' as const);
    const textAlign = isRTL ? ('right' as const) : ('left' as const);

    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <ScrollView
          ref={scrollViewRef}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets={true}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: getSinglePillContentPaddingTop(insets.top),
              paddingBottom: spacing.bottomNavClearance + spacing.headerBarHeight + spacing.xl + insets.bottom,
            },
          ]}
        >
          <Animated.View
            style={{
              gap: spacing.lg,
              opacity: stepAnim,
              transform: [{ translateY: stepTranslateY }],
            }}
          >
            {step === 0 && (
              <>
                <Text style={[styles.stepTitle, { color: colors.textPrimary, textAlign }]}>
                  {t('create.step0Title')}
                </Text>
                <Text style={[styles.stepSub, { color: colors.textSecondary, textAlign }]}>
                  {t('create.step0Sub')}
                </Text>

                <GlassInput
                  placeholder={t('create.titlePlaceholder')}
                  value={title}
                  onChangeText={setTitle}
                />

                <GlassInput
                  placeholder={t('create.descPlaceholder')}
                  value={description}
                  onChangeText={setDescription}
                  multiline
                  numberOfLines={4}
                />

                <CategoryTypeSelector
                  category={category}
                  groupType={groupType}
                  onChangeCategory={setCategory}
                  onChangeGroupType={handleChangeGroupType}
                  initialMembers={initialMembers}
                  onOpenMembersSheet={handleOpenMembersSheet}
                />
              </>
            )}

            {step === 1 && (
              <>
                <Text style={[styles.stepTitle, { color: colors.textPrimary, textAlign }]}>
                  {t('create.step1Title')}
                </Text>
                <Text style={[styles.stepSub, { color: colors.textSecondary, textAlign }]}>
                  {t('create.step1Sub')}
                </Text>

                <View style={{ flexDirection: rowDir, gap: spacing.md }}>
                  <View style={{ flex: 1 }}>
                    <GlassInput
                      placeholder={t('create.minOperators')}
                      value={minMembers}
                      onChangeText={setMinMembers}
                      keyboardType="numeric"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <GlassInput
                      placeholder={t('create.maxOperators')}
                      value={maxMembers}
                      onChangeText={setMaxMembers}
                      keyboardType="numeric"
                    />
                  </View>
                </View>

                <Text
                  style={[styles.fieldLabel, { color: colors.textSecondary, textAlign }]}
                >
                  {isRTL ? 'زیرشاخه' : 'Sub-category'}
                </Text>
                <GlassInput
                  placeholder={isRTL ? 'مثلاً بوردگیم / کافه‌گردی' : 'e.g. Boardgames / Cafe'}
                  value={subCategory}
                  onChangeText={setSubCategory}
                />

                <GlassInput
                  icon="MapPin"
                  placeholder={t('create.cityPlaceholder')}
                  value={city}
                  onChangeText={setCity}
                  editable={false}
                  onPress={() => setShowCityPicker(true)}
                />

                <GlassInput
                  placeholder={isRTL ? 'نام مکان / کافه' : 'Venue / Place name'}
                  value={locationName}
                  onChangeText={setLocationName}
                />

                <GlassInput
                  placeholder={isRTL ? 'آدرس دقیق محل قرار' : 'Exact meeting address'}
                  value={addressDetail}
                  onChangeText={setAddressDetail}
                />

                <GlassInput
                  placeholder={isRTL ? 'مدت اکیپ (ساعت)' : 'Duration (hours)'}
                  value={durationHours}
                  onChangeText={setDurationHours}
                  keyboardType="numeric"
                />

                <TagSelector
                  availableTags={allInterests}
                  selectedTags={tags}
                  onToggleTag={toggleTag}
                />
              </>
            )}

            {step === 2 && (
              <>
                <Text style={[styles.stepTitle, { color: colors.textPrimary, textAlign }]}>
                  {t('create.step2Title')}
                </Text>
                <Text style={[styles.stepSub, { color: colors.textSecondary, textAlign }]}>
                  {t('create.step2Sub')}
                </Text>

                <View style={{ flexDirection: rowDir, gap: spacing.md }}>
                  <View style={{ flex: 1 }}>
                    <GlassInput
                      placeholder={t('create.minLevel')}
                      value={requiredLevel}
                      onChangeText={setRequiredLevel}
                      keyboardType="numeric"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <GlassInput
                      placeholder={t('create.minHonor')}
                      value={requiredHonor}
                      onChangeText={setRequiredHonor}
                      keyboardType="numeric"
                    />
                  </View>
                </View>

                <View style={{ flexDirection: rowDir, gap: spacing.md }}>
                  <View style={{ flex: 1 }}>
                    <GlassInput
                      placeholder={t('create.minAge')}
                      value={ageMin}
                      onChangeText={setAgeMin}
                      keyboardType="numeric"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <GlassInput
                      placeholder={t('create.maxAge')}
                      value={ageMax}
                      onChangeText={setAgeMax}
                      keyboardType="numeric"
                    />
                  </View>
                </View>

                <View>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary, textAlign }]}>
                    {t('create.genderPref')}
                  </Text>
                  <TactileSegmented
                    options={genderOptions}
                    value={genderPref}
                    onChange={setGenderPref}
                  />
                </View>
              </>
            )}

            {step === 3 && (
              <>
                <Text style={[styles.stepTitle, { color: colors.textPrimary, textAlign }]}>
                  {t('create.step3Title')}
                </Text>
                <Text style={[styles.stepSub, { color: colors.textSecondary, textAlign }]}>
                  {t('create.step3Sub')}
                </Text>

                <View style={{ flexDirection: rowDir, gap: spacing.md }}>
                  <View style={{ flex: 1 }}>
                    <GlassInput
                      icon="Calendar"
                      placeholder={t('create.datePlaceholder')}
                      value={eventDate}
                      onChangeText={setEventDate}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <GlassInput
                      icon="Clock"
                      placeholder={t('create.timePlaceholder')}
                      value={eventTime}
                      onChangeText={setEventTime}
                    />
                  </View>
                </View>

                <CoverPicker
                  options={coverOptions}
                  selectedUrl={coverUrl}
                  onSelect={handleSelectCover}
                  onUpload={handleUploadCover}
                  isUploading={isUploadingCover}
                />

                <View style={{ gap: spacing.md, marginTop: spacing.sm }}>
                  <GlassToggle
                    checked={autoAccept}
                    onChange={setAutoAccept}
                    label={t('create.autoAccept')}
                  />
                  <GlassToggle
                    checked={isRepeating}
                    onChange={setIsRepeating}
                    label={t('create.recurring')}
                  />
                  <GlassToggle
                    checked={premiumOnly}
                    onChange={setPremiumOnly}
                    label={t('discover.filterPremiumOnly')}
                  />
                </View>
              </>
            )}
          </Animated.View>
        </ScrollView>

        <AISuggestionsSheet
          open={showAI}
          onClose={handleCloseAI}
          onApplyTitle={setTitle}
          onApplyDescription={setDescription}
        />

        <SelectMembersSheet
          open={showMembersSheet}
          onClose={handleCloseMembersSheet}
          selectedMembers={initialMembers}
          onToggleMember={toggleInitialMember}
          maxSelection={groupType === 'couple' ? 1 : undefined}
        />

        <CityPickerSheet
          open={showCityPicker}
          selectedCityId={cityId}
          onSelect={handleCitySelect}
          onClose={() => setShowCityPicker(false)}
        />
      </KeyboardAvoidingView>
    );
  })
);

const styles = StyleSheet.create({
  container: {
    ...sharedStyles.screenContainer,
  },
  scrollContent: {
    paddingHorizontal: spacing.screenPadding,
    paddingBottom: spacing.bottomNavClearance,
  },
  stepTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  stepSub: {
    fontSize: 13,
    marginTop: -8,
    marginBottom: spacing.xs,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
});
