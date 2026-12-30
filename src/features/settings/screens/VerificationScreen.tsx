// --- START OF FILE VerificationScreen.tsx ---

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  BackHandler,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useAppData } from '@/src/lib/appData';
import {
  GlassCard,
  GlassButton,
  GlassAvatar,
  GlassBadgeIcon,
} from '@/src/components/glass';
import { TactileSegmented } from '@/src/components/common/TactileSegmented';
import { GlassSheet } from '@/src/components/common';
import { getIcon } from '@/src/lib/icons';
import { useTheme, spacing, radii, sharedStyles } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { parseGrpcError } from '@/src/services/grpc';
import { mediaService, MediaUsageContext } from '@/src/services/media/mediaService';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import { useAccountOverviewQuery, useFaceVerificationQuery } from '@/src/features/auth/services/userQueries';
import { useUserMutations } from '@/src/features/auth/services/userMutations';
import { useAuthStore } from '@/src/store/authStore';

interface VerificationScreenProps {
  onBack: () => void;
}

type DocumentType = 'driver_license' | 'passport' | 'national_id';

interface DocumentDetails {
  type: DocumentType;
  docNumber: string;
  country: string;
  expiryDate: string;
}

const Lock = getIcon('Lock');
const Camera = getIcon('Camera');
const Sparkles = getIcon('Sparkles');
const Award = getIcon('Award');
const Zap = getIcon('Zap');
const Smartphone = getIcon('Smartphone');
const Mail = getIcon('Mail');

export function VerificationScreen({ onBack }: VerificationScreenProps) {
  const insets = useSafeAreaInsets();
  const { me, updateMe, addNotification } = useAppData();
  const { colors } = useTheme();
  const { isRTL, language, t } = useI18n();
  const { showToast } = useToast();
  const myUserId = useAuthStore((s) => s.me.id);
  const sessionId = sessionStorage.getCachedSession()?.userId === myUserId ? sessionStorage.getCachedSession()?.sessionId ?? '' : '';
  const accountOverviewQuery = useAccountOverviewQuery(myUserId, sessionId);
  const faceVerificationQuery = useFaceVerificationQuery(myUserId, sessionId);
  const refetchFaceStatus = faceVerificationQuery.refetch;
  const { submitFaceVerification } = useUserMutations(myUserId, sessionId);

  const [verifiedOverride, setVerifiedOverride] = useState<boolean | undefined>(undefined);
  const [identityVerifiedOverride, setIdentityVerifiedOverride] = useState<boolean | undefined>(undefined);
  const [faceAttemptStatusOverride, setFaceAttemptStatusOverride] = useState<number | null | undefined>(undefined);
  const accountOverview = accountOverviewQuery.data ?? null;
  const faceStatus = faceVerificationQuery.data;
  const isVerified = verifiedOverride ?? faceStatus?.isFaceVerified ?? Boolean(me.is_verified);
  const isIdentityVerified = identityVerifiedOverride ?? accountOverview?.isNationalIdVerified ?? Boolean(me.is_identity_verified);
  const faceAttemptStatus = faceAttemptStatusOverride ?? faceStatus?.latestAttempt?.status ?? null;
  const faceFailureReason = faceStatus?.latestAttempt?.failureReason ?? null;
  const [isFaceBusy, setIsFaceBusy] = useState(false);

  const [showDocModal, setShowDocModal] = useState(false);
  const [showFaceModal, setShowFaceModal] = useState(false);

  const [selectedDocType, setSelectedDocType] = useState<DocumentType>('national_id');
  const [docDetails, setDocDetails] = useState<DocumentDetails>({
    type: 'national_id',
    docNumber: '۰۰۸۳۹۲۱۰۱۴',
    country: isRTL ? 'جمهوری اسلامی ایران' : 'Iran',
    expiryDate: '1410/05',
  });

  const [faceScanStep, setFaceScanStep] = useState<'idle' | 'scanning' | 'smiling' | 'success'>('idle');
  const [docScanning, setDocScanning] = useState(false);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const FACE_STATUS = {
    PENDING: 1,
    APPROVED: 2,
    REJECTED: 3,
    FAILED: 4,
  } as const;

  const refreshFaceStatus = useCallback(async () => {
    try {
      await refetchFaceStatus();
      setVerifiedOverride(undefined);
      setFaceAttemptStatusOverride(undefined);
    } catch {
      // Keep local state when status lookup fails.
    }
  }, [refetchFaceStatus]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showDocModal) {
        setShowDocModal(false);
        return true;
      }
      if (showFaceModal) {
        setShowFaceModal(false);
        return true;
      }
      onBack();
      return true;
    });
    const timers = timersRef.current;
    return () => {
      sub.remove();
      timers.forEach((t) => clearTimeout(t));
    };
  }, [onBack, showDocModal, showFaceModal]);

  const handleToggleVerification = () => {
    const newStatus = !isVerified;
    setVerifiedOverride(newStatus);
    setIdentityVerifiedOverride(newStatus);
    updateMe({ is_verified: newStatus, is_identity_verified: newStatus });
    showToast(
      t(newStatus ? 'verification.enabledToast' : 'verification.disabledToast')
    );
    addNotification({
      type: 'system',
      title: t('verification.statusChanged'),
      body: t(newStatus ? 'verification.profileVerified' : 'verification.profileUnverified'),
      icon: 'Shield',
    });
  };

  const startFaceScan = async () => {
    if (isFaceBusy) return;
    setShowFaceModal(true);
    setFaceScanStep('scanning');
    setIsFaceBusy(true);
    try {
      let result: ImagePicker.ImagePickerResult;
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (perm.granted) {
          result = await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            cameraType: ImagePicker.CameraType.front,
            quality: 0.8,
            allowsEditing: false,
          });
        } else {
          result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.8,
            allowsEditing: false,
          });
        }
      } else {
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.8,
          allowsEditing: false,
        });
      }

      if (result.canceled || !result.assets?.[0]?.uri) {
        setFaceScanStep('idle');
        setShowFaceModal(false);
        return;
      }

      const asset = result.assets[0];
      setFaceScanStep('smiling');
      const uploaded = await mediaService.uploadMedia({
        uri: asset.uri,
        usageContext: MediaUsageContext.FACE_VERIFICATION_SELFIE,
        mimeType: asset.mimeType,
        fileName: asset.fileName,
      });

      const { value: submit } = await submitFaceVerification.mutateAsync(uploaded.asset.id);
      setFaceAttemptStatusOverride(submit.status);

      if (submit.status === FACE_STATUS.APPROVED) {
        setFaceScanStep('success');
        setVerifiedOverride(true);
        updateMe({ is_verified: true });
        showToast(t('verification.faceApprovedToast'));
      } else if (submit.status === FACE_STATUS.PENDING) {
        setFaceScanStep('success');
        showToast(t('verification.selfieQueuedToast'), 'info');
        void refreshFaceStatus();
      } else {
        setFaceScanStep('idle');
        setShowFaceModal(false);
        showToast(t('verification.faceRejectedToast'), 'error');
        void refreshFaceStatus();
      }
    } catch (err) {
      setFaceScanStep('idle');
      setShowFaceModal(false);
      showToast(parseGrpcError(err, language).message, 'error');
    } finally {
      setIsFaceBusy(false);
    }
  };

  const handleScanDocument = () => {
    setDocScanning(true);
    const timer = setTimeout(() => {
      setDocScanning(false);
      setShowDocModal(false);
      setIdentityVerifiedOverride(true);
      setVerifiedOverride(true);
      updateMe({ is_verified: true, is_identity_verified: true });
      showToast(t('verification.documentSubmittedToast'));
      addNotification({
        type: 'system',
        title: t('verification.documentApprovedTitle'),
        body: t('verification.documentApprovedBody'),
        icon: 'BadgeCheck',
      });
    }, 2000);
    timersRef.current.push(timer);
  };

  const docOptions = useMemo(
    () => [
      { label: t('verification.nationalId'), value: 'national_id', icon: 'UserCheck' as const },
      { label: t('verification.passport'), value: 'passport', icon: 'Globe' as const },
      { label: t('verification.driversLicense'), value: 'driver_license', icon: 'Award' as const },
    ],
    [t]
  );

  const rowDir = isRTL ? ('row-reverse' as const) : ('row' as const);
  const textAlign = isRTL ? ('right' as const) : ('left' as const);
  const textSpacing = {
    marginLeft: isRTL ? 0 : 12,
    marginRight: isRTL ? 12 : 0,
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
        {/* Hero Card */}
        <GlassCard
          variant="thick"
          style={[styles.heroCard, { borderColor: colors.glassBorderActive, borderWidth: 1 }]}
        >
          <View style={styles.avatarWrap}>
            <GlassAvatar
              user={me}
              src={me.avatar_url}
              name={`${me.first_name} ${me.last_name}`}
              size={84}
            />
          </View>

          <View style={[styles.nameRow, { flexDirection: rowDir }]}>
            <Text style={[styles.heroName, { color: colors.textPrimary }]}>
              {me.first_name} {me.last_name}
            </Text>
            {isVerified && (
              <GlassBadgeIcon
                icon="Verified"
                label={t('verification.badge')}
                color="pink"
              />
            )}
          </View>
          <Text style={[styles.heroHandle, { color: colors.textSecondary }]}>
            @{me.username}
          </Text>

          <View
            style={[
              styles.statusPill,
              {
                flexDirection: rowDir,
                backgroundColor: colors.glassPillBg,
                borderColor: colors.glassBorderActive,
              },
            ]}
          >
            <View style={[styles.dot, { backgroundColor: colors.brandPink }]} />
            <Text style={[styles.statusText, { color: colors.brandPink }]}>
              {isVerified
                ? t('verification.statusVerified')
                : faceAttemptStatus === FACE_STATUS.PENDING
                ? t('verification.statusPending')
                : faceAttemptStatus === FACE_STATUS.REJECTED ||
                    faceAttemptStatus === FACE_STATUS.FAILED
                ? t('verification.statusRejected')
                : t('verification.statusNotStarted')}
            </Text>
          </View>

          <View
            style={[
              styles.heroStatsRow,
              { flexDirection: rowDir, borderTopColor: colors.divider },
            ]}
          >
            <View style={styles.statBox}>
              <Text style={[styles.statVal, { color: colors.textPrimary }]}>
                —
              </Text>
              <Text style={[styles.statLbl, { color: colors.textTertiary }]}>
                {t('verification.trustScoreUnavailable')}
              </Text>
            </View>
            <View
              style={[
                styles.statBox,
                styles.statBoxBorder,
                { borderColor: colors.divider },
              ]}
            >
              <Text style={[styles.statVal, { color: colors.textPrimary }]}>
                —
              </Text>
              <Text style={[styles.statLbl, { color: colors.textTertiary }]}>
                {t('verification.trustLevelUnavailable')}
              </Text>
            </View>
            <View style={styles.statBox}>
              <Text style={[styles.statVal, { color: colors.textPrimary }]}>
                {t(isVerified ? 'verification.verified' : 'verification.notVerified')}
              </Text>
              <Text style={[styles.statLbl, { color: colors.textTertiary }]}>
                {t('verification.accountStatus')}
              </Text>
            </View>
          </View>
        </GlassCard>

        {/* Verification Checkpoints */}
        <Text style={[styles.sectionHeading, { color: colors.textTertiary, textAlign }]}>
          {t('verification.sectionMethods')}
        </Text>

        <GlassCard style={styles.cardItem}>
          <View style={[styles.itemRow, { flexDirection: rowDir }]}>
            <View style={[styles.iconBox, { backgroundColor: colors.glassPillBg }]}>
              <Camera size={20} color={colors.brandPink} />
            </View>
            <View style={[{ flex: 1 }, textSpacing]}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary, textAlign }]}>
                {t('verification.faceTitle')}
              </Text>
              <Text style={[styles.itemDesc, { color: colors.textSecondary, textAlign }]}>
                {faceAttemptStatus === FACE_STATUS.PENDING
                  ? t('verification.reviewing')
                  : faceAttemptStatus === FACE_STATUS.REJECTED || faceAttemptStatus === FACE_STATUS.FAILED
                  ? t('verification.notApproved', { reason: faceFailureReason ? ` · ${faceFailureReason}` : '' })
                  : isVerified
                  ? t('verification.faceApproved')
                  : t('verification.faceDescription')}
              </Text>
            </View>
            <GlassButton
              variant={isIdentityVerified ? 'secondary' : 'primary'}
              size="sm"
              onPress={startFaceScan}
              disabled={isFaceBusy || isVerified}
            >
              {isVerified
                ? t('verification.verified')
                : isFaceBusy
                ? t('verification.submitting')
                : t('verification.start')}
            </GlassButton>
          </View>
        </GlassCard>

        <GlassCard style={styles.cardItem}>
          <View style={[styles.itemRow, { flexDirection: rowDir }]}>
            <View style={[styles.iconBox, { backgroundColor: colors.glassPillBg }]}>
              <Lock size={20} color={colors.brandBlue} />
            </View>
            <View style={[{ flex: 1 }, textSpacing]}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary, textAlign }]}>
                {t('verification.documentTitle')}
              </Text>
              <Text style={[styles.itemDesc, { color: colors.textSecondary, textAlign }]}>
                {t('verification.documentDescription')}
              </Text>
            </View>
            <GlassButton
              variant="secondary"
              size="sm"
              onPress={() => setShowDocModal(true)}
            >
              {t('verification.edit')}
            </GlassButton>
          </View>
        </GlassCard>

        <GlassCard style={styles.cardItem}>
          <View style={[styles.itemRow, { flexDirection: rowDir }]}>
            <View style={[styles.iconBox, { backgroundColor: colors.glassPillBg }]}>
              <Smartphone size={20} color={colors.brandGreen} />
            </View>
            <View style={[{ flex: 1 }, textSpacing]}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary, textAlign }]}>
                {t('verification.phoneTitle')}
              </Text>
              <Text style={[styles.itemDesc, { color: colors.textSecondary, textAlign }]}>
                {accountOverview?.phoneNumber || me.phone || t('verification.phoneMissing')}
              </Text>
            </View>
          </View>
        </GlassCard>

        <GlassCard style={styles.cardItem}>
          <View style={[styles.itemRow, { flexDirection: rowDir }]}>
            <View style={[styles.iconBox, { backgroundColor: colors.glassPillBg }]}>
              <Mail size={20} color={colors.brandAmber} />
            </View>
            <View style={[{ flex: 1 }, textSpacing]}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary, textAlign }]}>
                {t('verification.emailTitle')}
              </Text>
              <Text style={[styles.itemDesc, { color: colors.textSecondary, textAlign }]}>
                {accountOverview?.email || me.email || t('verification.emailMissing')}
              </Text>
            </View>
          </View>
        </GlassCard>

        {/* Benefits Section */}
        <Text style={[styles.sectionHeading, { color: colors.textTertiary, textAlign }]}>
          {t('verification.benefitsTitle')}
        </Text>
        <GlassCard style={styles.cardItem}>
          <View style={[styles.perkRow, { flexDirection: rowDir }]}>
            <Award size={18} color={colors.brandPink} />
            <Text style={[styles.perkText, { color: colors.textPrimary, textAlign }]}>
              {t('verification.benefitHost')}
            </Text>
          </View>
          <View style={[styles.perkRow, { marginTop: spacing.md, flexDirection: rowDir }]}>
            <Zap size={18} color={colors.brandPink} />
            <Text style={[styles.perkText, { color: colors.textPrimary, textAlign }]}>
              {t('verification.benefitAccess')}
            </Text>
          </View>
          <View style={[styles.perkRow, { marginTop: spacing.md, flexDirection: rowDir }]}>
            <Sparkles size={18} color={colors.brandPink} />
            <Text style={[styles.perkText, { color: colors.textPrimary, textAlign }]}>
              {t('verification.benefitSafety')}
            </Text>
          </View>
        </GlassCard>

        {/* Manual override / toggle action */}
        <View style={{ marginTop: spacing.xl }}>
          <GlassButton
            variant={isVerified ? 'secondary' : 'primary'}
            fullWidth
            onPress={handleToggleVerification}
          >
            {isVerified
              ? t('verification.disableBadge')
              : t('verification.requestManual')}
          </GlassButton>
        </View>
      </ScrollView>

      {/* Doc Modal */}
      <GlassSheet
        open={showDocModal}
        onClose={() => setShowDocModal(false)}
        title={t('verification.documentSheetTitle')}
      >
        <View style={{ paddingVertical: spacing.sm }}>
          <Text style={[styles.label, { color: colors.textSecondary, textAlign }]}>
            {t('verification.documentType')}
          </Text>
          <View style={{ marginTop: spacing.sm }}>
            <TactileSegmented
              options={docOptions}
              value={selectedDocType}
              onChange={(v) => setSelectedDocType(v as DocumentType)}
            />
          </View>

          <Text
            style={[
              styles.label,
              { marginTop: spacing.lg, color: colors.textSecondary, textAlign },
            ]}
          >
            {t('verification.documentNumber')}
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colors.glassInputBg,
                borderColor: colors.glassBorder,
                color: colors.textPrimary,
                textAlign,
              },
            ]}
            value={docDetails.docNumber}
            onChangeText={(txt) => setDocDetails((prev) => ({ ...prev, docNumber: txt }))}
            placeholderTextColor={colors.textTertiary}
          />

          <Text
            style={[
              styles.label,
              { marginTop: spacing.lg, color: colors.textSecondary, textAlign },
            ]}
          >
            {t('verification.issuingCountry')}
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colors.glassInputBg,
                borderColor: colors.glassBorder,
                color: colors.textPrimary,
                textAlign,
              },
            ]}
            value={docDetails.country}
            onChangeText={(txt) => setDocDetails((prev) => ({ ...prev, country: txt }))}
            placeholderTextColor={colors.textTertiary}
          />

          <View style={{ marginTop: spacing.xxl }}>
            <GlassButton
              variant="primary"
              fullWidth
              onPress={handleScanDocument}
              disabled={docScanning}
            >
              {docScanning
                ? t('verification.processingDocument')
                : t('verification.submitDocument')}
            </GlassButton>
          </View>
        </View>
      </GlassSheet>

      {/* Face Scan Modal */}
      <GlassSheet
        open={showFaceModal}
        onClose={() => setShowFaceModal(false)}
        title={t('verification.faceSheetTitle')}
      >
        <View style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
          <View
            style={[
              styles.scannerCircle,
              {
                borderColor: colors.brandPink,
                backgroundColor: colors.glassPillBg,
              },
            ]}
          >
            <Camera size={40} color={colors.brandPink} />
          </View>

          <Text style={[styles.scanStatusText, { color: colors.textPrimary }]}>
            {faceScanStep === 'scanning' &&
              t('verification.cameraPreparing')}
            {faceScanStep === 'smiling' &&
              t('verification.selfieSending')}
            {faceScanStep === 'success' &&
              t('verification.selfieSubmitted')}
          </Text>

          <Text style={[styles.scanDesc, { color: colors.textSecondary }]}>
            {faceScanStep === 'success'
              ? t('verification.resultNotice')
              : t('verification.selfieInstructions')}
          </Text>

          {faceScanStep === 'success' && (
            <View style={{ marginTop: spacing.xl, width: '100%' }}>
              <GlassButton variant="primary" fullWidth onPress={() => setShowFaceModal(false)}>
                {t('verification.done')}
              </GlassButton>
            </View>
          )}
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
    padding: spacing.xl,
    alignItems: 'center',
    borderRadius: radii.xl,
  },
  avatarWrap: {
    position: 'relative',
    marginBottom: spacing.sm,
  },
  nameRow: {
    ...sharedStyles.row,
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  heroName: {
    fontSize: 18,
    fontWeight: '700',
  },
  heroHandle: {
    fontSize: 13,
    marginTop: spacing.xxs,
  },
  statusPill: {
    ...sharedStyles.row,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.input,
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: radii.badge,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  heroStatsRow: {
    ...sharedStyles.row,
    width: '100%',
    marginTop: spacing.xl,
    paddingTop: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statBoxBorder: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  statVal: {
    fontSize: 14,
    fontWeight: '700',
  },
  statLbl: {
    fontSize: 10,
    marginTop: spacing.xxs,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: spacing.xxl,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.xs,
  },
  cardItem: {
    padding: spacing.md,
    borderRadius: radii.lg,
    marginBottom: spacing.sm,
  },
  itemRow: {
    ...sharedStyles.row,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: radii.input,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  itemDesc: {
    fontSize: 11,
    marginTop: spacing.xxs,
  },
  perkRow: {
    ...sharedStyles.row,
    gap: spacing.sm,
  },
  perkText: {
    fontSize: 13,
    flex: 1,
  },
  label: {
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
  scannerCircle: {
    width: 90,
    height: 90,
    borderRadius: radii.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  scanStatusText: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: spacing.xs,
    textAlign: 'center',
  },
  scanDesc: {
    fontSize: 12,
    textAlign: 'center',
    paddingHorizontal: spacing.xl,
  },
});
