import { timestampDate, timestampMs } from '@bufbuild/protobuf/wkt';
import {
  authTokensResponseToSession,
  createIdempotencyKey,
  getDeviceMetadata,
  grpcClients,
  sessionStorage,
  type AuthSession,
} from '@/src/services/grpc';
import { mediaService, MediaUsageContext } from '@/src/services/media/mediaService';
import type { UserProfileGrpcResponse } from '@/src/services/grpc/generated/User_pb';
import type { Gender, Profile } from '@/src/types/database';

export const LoginIdentifierType = {
  USERNAME: 1,
  EMAIL: 2,
  PHONE_NUMBER: 3,
} as const;

export const OtpPurpose = {
  REGISTER_VERIFICATION: 1,
  LOGIN: 2,
  RESET_PASSWORD: 3,
  TWO_FACTOR: 4,
} as const;

export const OtpChannel = {
  SMS: 1,
  EMAIL: 2,
} as const;

export const OAuthProvider = {
  GOOGLE: 1,
} as const;

export const UserGenderCode = {
  MALE: 0,
  FEMALE: 1,
  OTHER: 2,
} as const;

export type UserGenderValue = (typeof UserGenderCode)[keyof typeof UserGenderCode];
export type OtpChannelValue = (typeof OtpChannel)[keyof typeof OtpChannel];
export type OtpPurposeValue = (typeof OtpPurpose)[keyof typeof OtpPurpose];
export type LoginIdentifierTypeValue = (typeof LoginIdentifierType)[keyof typeof LoginIdentifierType];

export interface AuthResult {
  session: AuthSession;
  profile: Profile;
}

export interface LocalMediaFile {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
}

export interface RegisterUserInput {
  username: string;
  password: string;
  firstName: string;
  lastName: string;
  userGender: UserGenderValue;
  birthDate: string;
  email?: string;
  phoneNumber?: string;
  cityId?: string;
  cityLabel?: string;
  referralCode?: string;
  jobTitle?: string;
  moodEmoji?: string;
  interests?: string[];
  avatarFile?: LocalMediaFile | null;
  bannerFile?: LocalMediaFile | null;
}

export interface OAuthPrefillData {
  registrationToken: string;
  registrationTokenExpiresAtMs: number;
  prefillEmail: string;
  prefillFirstName: string;
  prefillLastName: string;
}

export type GoogleOAuthLoginResult =
  | ({ requiresRegistration: false } & AuthResult)
  | ({ requiresRegistration: true } & OAuthPrefillData);

export interface CompleteOAuthRegistrationInput {
  registrationToken: string;
  username: string;
  firstName: string;
  lastName: string;
  userGender: UserGenderValue;
  birthDate: string;
  phoneNumber?: string;
  cityId?: string;
  cityLabel?: string;
  referralCode?: string;
  jobTitle?: string;
  moodEmoji?: string;
  interests?: string[];
  avatarFile?: LocalMediaFile | null;
  bannerFile?: LocalMediaFile | null;
}

function mapGenderCodeToApp(code: number): Gender {
  if (code === UserGenderCode.FEMALE) return 'female';
  if (code === UserGenderCode.OTHER) return 'other';
  return 'male';
}

function calculateAgeFromBirthDate(birthDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const now = new Date();
  let age = now.getUTCFullYear() - year;
  const currentMonth = now.getUTCMonth() + 1;
  if (currentMonth < month || (currentMonth === month && now.getUTCDate() < day)) {
    age -= 1;
  }
  return age >= 0 && age <= 120 ? age : null;
}

const MBTI_LABELS = [
  '',
  'INTJ',
  'INTP',
  'ENTJ',
  'ENTP',
  'INFJ',
  'INFP',
  'ENFJ',
  'ENFP',
  'ISTJ',
  'ISFJ',
  'ESTJ',
  'ESFJ',
  'ISTP',
  'ISFP',
  'ESTP',
  'ESFP',
] as const;

export function mapMbtiCodeToLabel(code?: number | null): string | null {
  if (!code || code < 1 || code >= MBTI_LABELS.length) return null;
  return MBTI_LABELS[code] || null;
}

export function mapUserProfileToAppProfile(
  dto: UserProfileGrpcResponse,
  options?: {
    avatarUrl?: string | null;
    bannerUrl?: string | null;
    cityLabel?: string | null;
  }
): Profile {
  const socialLinksRecord: Record<string, string> = {};
  for (const item of dto.socialLinks ?? []) {
    if (item.platform && item.url) {
      socialLinksRecord[item.platform] = item.url;
    }
  }

  return {
    id: dto.userId,
    username: dto.username,
    first_name: dto.firstName,
    last_name: dto.lastName,
    email: null,
    phone: null,
    gender: mapGenderCodeToApp(dto.userGender),
    age: calculateAgeFromBirthDate(dto.birthDate),
    city: options?.cityLabel ?? dto.cityId ?? null,
    job: dto.jobTitle ?? null,
    bio: dto.bio ?? null,
    avatar_url: options?.avatarUrl ?? null,
    banner_url: options?.bannerUrl ?? null,
    interests: dto.interests.length > 0 ? [...dto.interests] : null,
    personality_type: mapMbtiCodeToLabel(dto.mbtiTypes),
    social_links: Object.keys(socialLinksRecord).length > 0 ? socialLinksRecord : null,
    is_premium: false,
    is_verified: dto.isFaceVerified,
    is_identity_verified: dto.isNationalIdVerified,
    is_online: dto.showLastSeen,
    level: dto.currentLevel,
    xp: dto.totalXp,
    xp_to_next: dto.nextLevelXp,
    honor_score: Math.round(dto.publicScore * 20),
    reputation_level: `Level ${dto.currentLevel}`,
    mood: dto.moodWidget?.moodEmoji ?? null,
    created_at: dto.createdAtUtc
      ? timestampDate(dto.createdAtUtc).toISOString()
      : new Date().toISOString(),
  };
}

async function buildProfileFromSession(userId: string, cityLabel?: string | null): Promise<Profile> {
  const dto = await grpcClients.user.getUserProfile({ userId });
  const [avatarUrl, bannerUrl] = await Promise.all([
    mediaService.resolveMediaUrl(dto.avatarAssetId),
    mediaService.resolveMediaUrl(dto.bannerAssetId),
  ]);
  return mapUserProfileToAppProfile(dto, { avatarUrl, bannerUrl, cityLabel });
}

async function uploadAndAttachProfileMedia(
  avatarFile?: LocalMediaFile | null,
  bannerFile?: LocalMediaFile | null
): Promise<void> {
  if (!avatarFile && !bannerFile) return;

  const [avatarUpload, bannerUpload] = await Promise.all([
    avatarFile
      ? mediaService
          .uploadMedia({
            uri: avatarFile.uri,
            usageContext: MediaUsageContext.USER_AVATAR,
            mimeType: avatarFile.mimeType,
            fileName: avatarFile.fileName,
          })
          .catch(() => null)
      : Promise.resolve(null),
    bannerFile
      ? mediaService
          .uploadMedia({
            uri: bannerFile.uri,
            usageContext: MediaUsageContext.USER_BANNER,
            mimeType: bannerFile.mimeType,
            fileName: bannerFile.fileName,
          })
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  const avatarAssetId = avatarUpload?.asset.id;
  const bannerAssetId = bannerUpload?.asset.id;
  if (!avatarAssetId && !bannerAssetId) return;

  await grpcClients.user.updateProfileMedia({
    avatarAssetId,
    bannerAssetId,
    clearAvatar: false,
    clearBanner: false,
  });
}

async function applyOptionalRegistrationPreferences(
  authResult: AuthResult,
  prefs: {
    firstName: string;
    lastName: string;
    cityId?: string;
    cityLabel?: string;
    jobTitle?: string;
    moodEmoji?: string;
    interests?: string[];
    avatarFile?: LocalMediaFile | null;
    bannerFile?: LocalMediaFile | null;
  }
): Promise<AuthResult> {
  const optionalUpdates: Promise<unknown>[] = [];
  if (prefs.moodEmoji) {
    optionalUpdates.push(
      grpcClients.user.setMoodWidget({
        moodEmoji: prefs.moodEmoji,
        clearMood: false,
      })
    );
  }
  if (prefs.interests && prefs.interests.length > 0) {
    optionalUpdates.push(
      grpcClients.user.updateUserInterests({
        interests: prefs.interests,
      })
    );
  }
  if (prefs.jobTitle?.trim()) {
    optionalUpdates.push(
      grpcClients.user.updateProfileDetails({
        firstName: prefs.firstName.trim(),
        lastName: prefs.lastName.trim(),
        jobTitle: prefs.jobTitle.trim(),
        cityId: prefs.cityId || undefined,
      })
    );
  }
  if (prefs.avatarFile || prefs.bannerFile) {
    optionalUpdates.push(uploadAndAttachProfileMedia(prefs.avatarFile, prefs.bannerFile));
  }

  if (optionalUpdates.length > 0) {
    await Promise.allSettled(optionalUpdates);
    const refreshedProfile = await buildProfileFromSession(authResult.session.userId, prefs.cityLabel);
    return { session: authResult.session, profile: refreshedProfile };
  }

  return {
    session: authResult.session,
    profile: prefs.cityLabel
      ? { ...authResult.profile, city: prefs.cityLabel }
      : authResult.profile,
  };
}

export const authService = {
  async loginWithPassword(params: {
    identifierType: LoginIdentifierTypeValue;
    identifier: string;
    password: string;
  }): Promise<AuthResult> {
    const [deviceId, device] = await Promise.all([
      sessionStorage.getOrCreateDeviceId(),
      Promise.resolve(getDeviceMetadata()),
    ]);

    const tokensRes = await grpcClients.user.login({
      identifierType: params.identifierType,
      identifier: params.identifier.trim(),
      password: params.password,
      deviceId,
      deviceType: device.deviceType,
      deviceName: device.deviceName,
      appVersion: device.appVersion,
    });

    const session = authTokensResponseToSession(tokensRes);
    await sessionStorage.saveSession(session);
    const profile = await buildProfileFromSession(session.userId);
    return { session, profile };
  },

  async loginWithOtp(params: {
    channel: OtpChannelValue;
    identifier: string;
    code: string;
  }): Promise<AuthResult> {
    const [deviceId, device] = await Promise.all([
      sessionStorage.getOrCreateDeviceId(),
      Promise.resolve(getDeviceMetadata()),
    ]);

    const tokensRes = await grpcClients.user.loginWithOtp({
      channel: params.channel,
      identifier: params.identifier.trim(),
      code: params.code.trim(),
      deviceId,
      deviceType: device.deviceType,
      deviceName: device.deviceName,
      appVersion: device.appVersion,
    });

    const session = authTokensResponseToSession(tokensRes);
    await sessionStorage.saveSession(session);
    const profile = await buildProfileFromSession(session.userId);
    return { session, profile };
  },

  async requestOtp(params: {
    purpose: OtpPurposeValue;
    channel: OtpChannelValue;
    identifier: string;
  }): Promise<{ expiresAtMs: number; resendAvailableAtMs: number; retryAfterSeconds: number }> {
    const res = await grpcClients.user.requestOtp({
      purpose: params.purpose,
      channel: params.channel,
      identifier: params.identifier.trim(),
    });

    return {
      expiresAtMs: res.expiresAtUtc ? timestampMs(res.expiresAtUtc) : 0,
      resendAvailableAtMs: res.resendAvailableAtUtc ? timestampMs(res.resendAvailableAtUtc) : 0,
      retryAfterSeconds: res.retryAfterSeconds,
    };
  },

  async resetPasswordWithOtp(params: {
    channel: OtpChannelValue;
    identifier: string;
    code: string;
    newPassword: string;
  }): Promise<boolean> {
    const res = await grpcClients.user.resetPasswordWithOtp({
      channel: params.channel,
      identifier: params.identifier.trim(),
      code: params.code.trim(),
      newPassword: params.newPassword,
    });
    return res.success;
  },

  async registerUser(input: RegisterUserInput): Promise<AuthResult> {
    await grpcClients.user.registerUser({
      idempotencyKey: createIdempotencyKey(),
      username: input.username.trim(),
      password: input.password,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      userGender: input.userGender,
      birthDate: input.birthDate.trim(),
      email: input.email?.trim() || undefined,
      phoneNumber: input.phoneNumber?.trim() || undefined,
      cityId: input.cityId || undefined,
      referralCode: input.referralCode?.trim() || undefined,
    });

    const authResult = await this.loginWithPassword({
      identifierType: LoginIdentifierType.USERNAME,
      identifier: input.username.trim(),
      password: input.password,
    });

    // Apply optional profile preferences collected in the registration wizard.
    return applyOptionalRegistrationPreferences(authResult, {
      firstName: input.firstName,
      lastName: input.lastName,
      cityId: input.cityId,
      cityLabel: input.cityLabel,
      jobTitle: input.jobTitle,
      moodEmoji: input.moodEmoji,
      interests: input.interests,
      avatarFile: input.avatarFile,
      bannerFile: input.bannerFile,
    });
  },

  async verifyRegisterOtp(params: {
    channel: OtpChannelValue;
    identifier: string;
    code: string;
  }): Promise<{ verificationToken: string; expiresAtMs: number }> {
    const res = await grpcClients.user.verifyRegisterOtp({
      channel: params.channel,
      identifier: params.identifier.trim(),
      code: params.code.trim(),
    });
    return {
      verificationToken: res.verificationToken,
      expiresAtMs: res.expiresAtUtc ? timestampMs(res.expiresAtUtc) : 0,
    };
  },

  async loginWithGoogleIdToken(idToken: string): Promise<GoogleOAuthLoginResult> {
    const [deviceId, device] = await Promise.all([
      sessionStorage.getOrCreateDeviceId(),
      Promise.resolve(getDeviceMetadata()),
    ]);

    const res = await grpcClients.user.loginWithOAuth({
      provider: OAuthProvider.GOOGLE,
      idToken: idToken.trim(),
      deviceId,
      deviceType: device.deviceType,
      deviceName: device.deviceName,
      appVersion: device.appVersion,
    });

    if (!res.requiresRegistration && res.tokens) {
      const session = authTokensResponseToSession(res.tokens);
      await sessionStorage.saveSession(session);
      const profile = await buildProfileFromSession(session.userId);
      return { requiresRegistration: false, session, profile };
    }

    return {
      requiresRegistration: true,
      registrationToken: res.registrationToken ?? '',
      registrationTokenExpiresAtMs: res.registrationTokenExpiresAtUtc
        ? timestampMs(res.registrationTokenExpiresAtUtc)
        : 0,
      prefillEmail: res.prefillEmail ?? '',
      prefillFirstName: res.prefillFirstName ?? '',
      prefillLastName: res.prefillLastName ?? '',
    };
  },

  async completeOAuthRegistration(input: CompleteOAuthRegistrationInput): Promise<AuthResult> {
    const [deviceId, device] = await Promise.all([
      sessionStorage.getOrCreateDeviceId(),
      Promise.resolve(getDeviceMetadata()),
    ]);

    const tokensRes = await grpcClients.user.completeOAuthRegistration({
      registrationToken: input.registrationToken,
      username: input.username.trim(),
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      userGender: input.userGender,
      birthDate: input.birthDate.trim(),
      deviceId,
      deviceType: device.deviceType,
      phoneNumber: input.phoneNumber?.trim() || undefined,
      cityId: input.cityId || undefined,
      referralCode: input.referralCode?.trim() || undefined,
      deviceName: device.deviceName,
      appVersion: device.appVersion,
    });

    const session = authTokensResponseToSession(tokensRes);
    await sessionStorage.saveSession(session);
    const profile = await buildProfileFromSession(session.userId, input.cityLabel);

    return applyOptionalRegistrationPreferences(
      { session, profile },
      {
        firstName: input.firstName,
        lastName: input.lastName,
        cityId: input.cityId,
        cityLabel: input.cityLabel,
        jobTitle: input.jobTitle,
        moodEmoji: input.moodEmoji,
        interests: input.interests,
        avatarFile: input.avatarFile,
        bannerFile: input.bannerFile,
      }
    );
  },

  async fetchProfile(userId: string, cityLabel?: string | null): Promise<Profile> {
    return buildProfileFromSession(userId, cityLabel);
  },

  async logout(): Promise<void> {
    try {
      if (sessionStorage.getCachedSession()?.accessToken) {
        await grpcClients.user.logout({});
      }
    } catch {
      // Clear local session even if server logout fails due to expired session or network.
    } finally {
      await sessionStorage.clearSession();
    }
  },
};
