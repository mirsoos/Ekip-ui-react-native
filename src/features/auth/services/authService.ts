import { timestampDate, timestampMs } from '@bufbuild/protobuf/wkt';
import {
  authTokensResponseToSession,
  getDeviceMetadata,
  grpcClients,
  sessionStorage,
  type AuthSession,
} from '@/src/services/grpc';
import { mediaService, MediaUsageContext } from '@/src/services/media/mediaService';
import { locationService } from '@/src/services/location/locationService';
import type { UserProfileGrpcResponse, TwoFactorChallengeGrpc } from '@/src/services/grpc/generated/User_pb';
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
  incompletePreferences?: boolean;
}

export interface LocalMediaFile {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
}

export interface RegisterUserInput {
  idempotencyKey: string;
  emailVerificationToken?: string;
  phoneVerificationToken?: string;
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

export interface LoginChallenge {
  challengeToken: string;
  channel: OtpChannelValue;
  retryAfterSeconds: number;
}

function readChallenge(dto: TwoFactorChallengeGrpc): LoginChallenge {
  return {
    challengeToken: dto.challengeToken,
    channel: dto.channel === OtpChannel.SMS ? OtpChannel.SMS : OtpChannel.EMAIL,
    retryAfterSeconds: dto.resendAvailableAtUtc
      ? Math.max(0, Math.ceil((timestampMs(dto.resendAvailableAtUtc) - Date.now()) / 1000))
      : 0,
  };
}

export type GoogleOAuthLoginResult =
  | LoginChallenge
  | ({ requiresRegistration: false } & AuthResult)
  | ({ requiresRegistration: true } & OAuthPrefillData);

export interface CompleteOAuthRegistrationInput {
  phoneVerificationToken?: string;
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
  let age = now.getFullYear() - year;
  const currentMonth = now.getMonth() + 1;
  if (currentMonth < month || (currentMonth === month && now.getDate() < day)) {
    age -= 1;
  }
  return age >= 0 && age <= 120 ? age : null;
}

export const MBTI_LABELS = [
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
    birth_date: dto.birthDate || undefined,
    mood_description: dto.moodWidget?.moodDescription,
    mood_color: dto.moodWidget?.moodColor,
    age: calculateAgeFromBirthDate(dto.birthDate),
    city: dto.cityName ?? options?.cityLabel ?? null,
    city_id: dto.cityId ?? null,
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
  const account = await grpcClients.user.getMyProfile({});
  const dto = account.profile;
  if (!dto || dto.userId !== userId) throw new Error('Session profile mismatch');
  const [avatarUrl, bannerUrl] = await Promise.all([
    mediaService.resolveMediaUrl(dto.avatarAssetId),
    mediaService.resolveMediaUrl(dto.bannerAssetId),
  ]);
  const resolvedCityLabel = cityLabel ?? locationService.getCachedCityLabel(dto.cityId) ?? null;
  return {
    ...mapUserProfileToAppProfile(dto, { avatarUrl, bannerUrl, cityLabel: resolvedCityLabel }),
    email: account.email ?? null,
    phone: account.phoneNumber ?? null,
    has_completed_tour: account.hasCompletedTour,
    is_premium: !!account.activePlanCode && account.activePlanCode !== 'FREE_TIER',
  };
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
  const incomplete = (avatarFile && !avatarAssetId) || (bannerFile && !bannerAssetId);
  if (!avatarAssetId && !bannerAssetId) throw new Error('Profile upload failed');

  await grpcClients.user.updateProfileMedia({
    avatarAssetId,
    bannerAssetId,
    clearAvatar: false,
    clearBanner: false,
  });
  if (incomplete) throw new Error('Partial profile upload');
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
  const optionalUpdates: (() => Promise<unknown>)[] = [];
  if (prefs.moodEmoji) {
    optionalUpdates.push(() =>
      grpcClients.user.setMoodWidget({
        moodEmoji: prefs.moodEmoji,
        clearMood: false,
      })
    );
  }
  if (prefs.interests && prefs.interests.length > 0) {
    optionalUpdates.push(() =>
      grpcClients.user.updateUserInterests({
        interests: prefs.interests,
      })
    );
  }
  const jobTitle = prefs.jobTitle?.trim();
  if (jobTitle) {
    optionalUpdates.push(() =>
      grpcClients.user.updateProfileDetails({
        patch: { jobTitle },
        updateMask: { paths: ['job_title'] },
      })
    );
  }
  if (prefs.avatarFile || prefs.bannerFile) {
    optionalUpdates.push(() => uploadAndAttachProfileMedia(prefs.avatarFile, prefs.bannerFile));
  }

  if (optionalUpdates.length > 0) {
    let incompletePreferences = false;
    for (const update of optionalUpdates) {
      try {
        await update();
      } catch {
        incompletePreferences = true;
      }
    }
    const profile = await buildProfileFromSession(authResult.session.userId, prefs.cityLabel).catch(() => null);
    return {
      session: authResult.session,
      profile: profile ?? authResult.profile,
      incompletePreferences: !profile || incompletePreferences,
    };
  }

  return {
    session: authResult.session,
    profile: prefs.cityLabel
      ? { ...authResult.profile, city: prefs.cityLabel }
      : authResult.profile,
  };
}

export class RegistrationLoginRequired extends Error {}

export const authService = {
  async getMyAccountOverview() {
    return grpcClients.user.getMyAccountOverview({});
  },

  async getMyProfilePrivacy() {
    const response = await grpcClients.user.getMyProfile({});
    return {
      isSearchable: response.profile?.isSearchable ?? true,
      showLastSeen: response.profile?.showLastSeen ?? true,
    };
  },

  async updateDevicePushToken(fcmPushToken?: string): Promise<boolean> {
    const response = await grpcClients.user.updateDevicePushToken({ fcmPushToken: fcmPushToken ?? '' });
    return response.success;
  },

  async loginWithPassword(params: {
    identifierType: LoginIdentifierTypeValue;
    identifier: string;
    password: string;
  }): Promise<AuthResult | LoginChallenge> {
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

    if (tokensRes.twoFactorChallenge) return readChallenge(tokensRes.twoFactorChallenge);
    const session = authTokensResponseToSession(tokensRes);
    await sessionStorage.saveSession(session);
    const profile = await buildProfileFromSession(session.userId);
    return { session, profile };
  },

  async completeTwoFactorLogin(challengeToken: string, code: string): Promise<AuthResult> {
    const deviceId = await sessionStorage.getOrCreateDeviceId();
    const tokens = await grpcClients.user.completeTwoFactorLogin({ challengeToken, deviceId, code });
    const session = authTokensResponseToSession(tokens);
    await sessionStorage.saveSession(session);
    return { session, profile: await buildProfileFromSession(session.userId) };
  },

  async isUsernameAvailable(username: string) {
    return (await grpcClients.user.checkUsernameAvailability({ username: username.trim() })).available;
  },

  async getSecuritySettings() {
    return grpcClients.user.getSecuritySettings({});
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
      idempotencyKey: input.idempotencyKey,
      emailVerificationToken: input.emailVerificationToken,
      phoneVerificationToken: input.phoneVerificationToken,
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
    }).catch(() => { throw new RegistrationLoginRequired(); });

    if ('challengeToken' in authResult) throw new RegistrationLoginRequired();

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

    if (res.twoFactorChallenge) return readChallenge(res.twoFactorChallenge);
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
      phoneVerificationToken: input.phoneVerificationToken,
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
    const profile = await buildProfileFromSession(session.userId, input.cityLabel)
      .catch(() => { throw new RegistrationLoginRequired(); });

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

  async getActiveSessions(params?: { cursor?: string; pageSize?: number }): Promise<{
    items: {
      sessionId: string;
      deviceId: string;
      deviceType: number;
      deviceName?: string;
      appVersion?: string;
      ipAddress?: string;
      lastActiveAtIso: string;
      expiresAtIso: string;
      createdAtIso: string;
    }[];
    nextCursor?: string;
    hasMore: boolean;
  }> {
    const res = await grpcClients.user.getUserActiveSessions({
      cursor: params?.cursor || undefined,
      pageSize: params?.pageSize ?? 20,
    });
    return {
      items: res.items.map((item) => ({
        sessionId: item.sessionId,
        deviceId: item.deviceId,
        deviceType: item.deviceType,
        deviceName: item.deviceName,
        appVersion: item.appVersion,
        ipAddress: item.ipAddress,
        lastActiveAtIso: item.lastActiveAtUtc ? timestampDate(item.lastActiveAtUtc).toISOString() : '',
        expiresAtIso: item.expiresAtUtc ? timestampDate(item.expiresAtUtc).toISOString() : '',
        createdAtIso: item.createdAtUtc ? timestampDate(item.createdAtUtc).toISOString() : '',
      })),
      nextCursor: res.nextCursor,
      hasMore: res.hasMore,
    };
  },

  async revokeSession(sessionId: string): Promise<boolean> {
    const res = await grpcClients.user.revokeSession({ sessionId });
    return res.success;
  },

  async changePassword(params: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ success: boolean; revokedOtherSessionsCount: number }> {
    const res = await grpcClients.user.changePassword({
      currentPassword: params.currentPassword,
      newPassword: params.newPassword,
    });
    return { success: res.success, revokedOtherSessionsCount: res.revokedOtherSessionsCount };
  },

  async requestTwoFactorOtp(channel: OtpChannelValue): Promise<{ retryAfterSeconds: number }> {
    const res = await grpcClients.user.requestTwoFactorOtp({ channel });
    return { retryAfterSeconds: res.retryAfterSeconds };
  },

  async setTwoFactorWithOtp(code: string, enable: boolean): Promise<boolean> {
    const res = await grpcClients.user.setTwoFactorWithOtp({ code: code.trim(), enable });
    return res.success;
  },

  async getLinkedOAuthProviders(): Promise<{
    hasPassword: boolean;
    providers: { provider: string; email?: string; linkedAtIso: string }[];
  }> {
    const res = await grpcClients.user.getLinkedOAuthProviders({});
    return {
      hasPassword: res.hasPassword,
      providers: res.providers.map((p) => ({
        provider: p.provider,
        email: p.email,
        linkedAtIso: p.linkedAtUtc ? timestampDate(p.linkedAtUtc).toISOString() : '',
      })),
    };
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
