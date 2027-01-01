import { timestampDate } from '@bufbuild/protobuf/wkt';
import { createIdempotencyKey, grpcClients } from '@/src/services/grpc';
import { locationService } from '@/src/services/location/locationService';
import { mediaService } from '@/src/services/media/mediaService';
import type {
  EkipDetailsGrpcResponse,
  EkipFeedItemGrpcDto,
  UserEkipItemGrpcDto,
} from '@/src/services/grpc/generated/ekip_pb';
import type { Group, GroupCategory, GroupType } from '@/src/types/database';

export const EkipMemberRole = {
  HOST: 1,
  HOST_COMPANION: 2,
  PARTICIPANT: 3,
} as const;

export const EkipCategoryCode = {
  ENTERTAINMENT: 1,
  BUSINESS: 2,
  EDUCATION: 3,
} as const;

export const EkipCompositionCode = {
  SOLO: 1,
  COUPLE: 2,
  GROUP: 3,
} as const;

export const EkipTargetGenderCode = {
  ANY: 0,
  MALE_ONLY: 1,
  FEMALE_ONLY: 2,
  OTHER: 3,
} as const;

export const EkipLifecycleStatusCode = {
  WAITING_HOST_COMPANIONS: 1,
  PUBLISHED: 2,
  FULL: 3,
  COMPLETED: 4,
  CANCELED: 5,
} as const;

export type EkipMemberRoleValue = (typeof EkipMemberRole)[keyof typeof EkipMemberRole];

export interface UserEkipEntry {
  group: Group;
  memberRole: number;
  lifecycleStatus: number;
  attendanceStatus: number;
}

export interface EkipFeedEntry {
  group: Group;
  distanceMeters?: number;
  lifecycleStatus: number;
}

export const EkipApplicationStatus = {
  DRAFT: 1,
  PENDING_HOST_APPROVAL: 2,
  WAITLISTED: 3,
  APPROVED: 4,
  REJECTED: 5,
  CANCELED: 6,
  INVALIDATED_BY_COMPANION: 7,
} as const;

export type EkipApplicationStatusCode =
  (typeof EkipApplicationStatus)[keyof typeof EkipApplicationStatus];

export interface EkipMemberItem {
  id: string;
  user_id: string;
  username: string;
  first_name: string;
  last_name: string;
  avatar_url: string | null;
  is_verified: boolean;
  is_identity_verified: boolean;
  role: number;
  attendance_status: number;
  joined_at: string;
}

export interface EkipMembersResult {
  isDetailsPrivate: boolean;
  canViewMembers: boolean;
  approvedMembersCount: number;
  maxMembers: number | null;
  items: EkipMemberItem[];
  nextCursor?: string;
  hasMore: boolean;
}

export interface HostEkipApplication {
  id: string;
  ekip_id: string;
  applicant_id: string;
  applicant_username: string;
  applicant_first_name: string;
  applicant_last_name: string;
  applicant_avatar_url: string | null;
  applicant_is_face_verified: boolean;
  applicant_level: number;
  applicant_public_score: number;
  join_type: number;
  party_size: number;
  intro_note: string;
  status: number;
  companion_user_ids: string[];
  created_at: string;
  updated_at?: string;
}

export interface MyEkipApplication {
  id: string;
  ekip_id: string;
  ekip_title: string;
  ekip_cover_url: string | null;
  ekip_location_name: string;
  ekip_event_date: string;
  ekip_lifecycle_status: number;
  join_type: number;
  party_size: number;
  intro_note: string;
  status: number;
  companion_user_ids: string[];
  created_at: string;
  updated_at?: string;
}

function mapCategory(code: number): GroupCategory {
  return code === 2 || code === 3 ? 'work' : 'entertainment';
}

function mapCategoryToCode(category: GroupCategory): number {
  return category === 'work' ? EkipCategoryCode.BUSINESS : EkipCategoryCode.ENTERTAINMENT;
}

function mapComposition(code: number): GroupType {
  if (code === 1) return 'solo';
  if (code === 2) return 'couple';
  return 'group';
}

function mapCompositionToCode(type: GroupType): number {
  if (type === 'solo') return EkipCompositionCode.SOLO;
  if (type === 'couple') return EkipCompositionCode.COUPLE;
  return EkipCompositionCode.GROUP;
}

function mapTargetGenderToCode(gender?: string | null): number {
  if (gender === 'male') return EkipTargetGenderCode.MALE_ONLY;
  if (gender === 'female') return EkipTargetGenderCode.FEMALE_ONLY;
  if (gender === 'other' || gender === 'nonbinary') return EkipTargetGenderCode.OTHER;
  return EkipTargetGenderCode.ANY;
}

function mapTargetGender(code: number): Group['gender_preference'] {
  if (code === EkipTargetGenderCode.MALE_ONLY) return 'male';
  if (code === EkipTargetGenderCode.FEMALE_ONLY) return 'female';
  if (code === EkipTargetGenderCode.OTHER) return 'other';
  return 'any';
}

function mapFeedItemToEntry(dto: EkipFeedItemGrpcDto, coverUrl: string | null): EkipFeedEntry {
  const cityLabel = locationService.getCachedCityLabel(dto.cityId);
  return {
    group: {
      id: dto.id,
      owner_id: dto.creatorId,
      title: dto.title,
      description: dto.subCategory || '',
      category: mapCategory(dto.category),
      group_type: mapComposition(dto.hostComposition),
      min_members: dto.minMembers,
      max_members: dto.maxMembers ?? null,
      city: cityLabel ?? dto.locationName ?? dto.cityId,
      city_id: dto.cityId,
      location_name: dto.locationName || null,
      latitude: dto.publicLatitude,
      longitude: dto.publicLongitude,
      tags: dto.tags.length > 0 ? [...dto.tags] : null,
      age_min: null,
      age_max: null,
      required_level: null,
      required_honor: null,
      gender_preference: null,
      avg_cost: dto.estimatedCost ?? null,
      cover_url: coverUrl,
      premium_only: false,
      visibility: dto.isDetailsPrivate ? 'private' : 'public',
      auto_accept: false,
      is_repeating: false,
      event_date: dto.eventDateTimeUtc
        ? timestampDate(dto.eventDateTimeUtc).toISOString()
        : new Date().toISOString(),
      views: 0,
      member_count: dto.approvedMembersCount,
      lifecycle_status: dto.lifecycleStatus,
      created_at: new Date().toISOString(),
      owner: {
        id: dto.creatorId,
        username: dto.creatorUsername,
        first_name: dto.creatorUsername,
        last_name: '',
        email: null,
        phone: null,
        gender: null,
        age: null,
        city: null,
        job: null,
        bio: null,
        avatar_url: null,
        banner_url: null,
        interests: null,
        personality_type: null,
        social_links: null,
        is_premium: false,
        is_verified: false,
        is_identity_verified: false,
        level: 1,
        xp: 0,
        xp_to_next: 100,
        honor_score: 0,
        reputation_level: 'Level 1',
        mood: null,
        created_at: '',
      },
    },
    distanceMeters: dto.distanceMeters,
    lifecycleStatus: dto.lifecycleStatus,
  };
}

export async function mapUserEkipDtoToEntry(dto: UserEkipItemGrpcDto): Promise<UserEkipEntry> {
  const coverUrl = await mediaService.resolveMediaUrl(dto.coverMediaAssetId);
  const cityLabel = locationService.getCachedCityLabel(dto.cityId);

  const group: Group = {
    id: dto.ekipId,
    owner_id: dto.creatorId,
    title: dto.title,
    description: dto.subCategory || '',
    category: mapCategory(dto.category),
    group_type: mapComposition(dto.hostComposition),
    min_members: dto.minMembers,
    max_members: dto.maxMembers ?? null,
    city: cityLabel ?? dto.locationName ?? dto.cityId,
    city_id: dto.cityId,
    location_name: dto.locationName || null,
    latitude: dto.publicLatitude,
    longitude: dto.publicLongitude,
    tags: dto.tags.length > 0 ? [...dto.tags] : null,
    age_min: null,
    age_max: null,
    required_level: null,
    required_honor: null,
    gender_preference: null,
    avg_cost: dto.estimatedCost ?? null,
    cover_url: coverUrl,
    premium_only: false,
    visibility: dto.isDetailsPrivate ? 'private' : 'public',
    auto_accept: false,
    is_repeating: false,
    event_date: dto.eventDateTimeUtc
      ? timestampDate(dto.eventDateTimeUtc).toISOString()
      : new Date().toISOString(),
    views: 0,
    member_count: dto.approvedMembersCount,
    lifecycle_status: dto.lifecycleStatus,
    created_at: dto.joinedAtUtc
      ? timestampDate(dto.joinedAtUtc).toISOString()
      : new Date().toISOString(),
  };

  return {
    group,
    memberRole: dto.memberRole,
    lifecycleStatus: dto.lifecycleStatus,
    attendanceStatus: dto.attendanceStatus,
  };
}

async function mapDetailsToGroup(dto: EkipDetailsGrpcResponse): Promise<Group> {
  const [coverUrl, creatorAvatarUrl] = await Promise.all([
    mediaService.resolveMediaUrl(dto.mediaAssetIds[0]),
    mediaService.resolveMediaUrl(dto.creatorAvatarAssetId),
  ]);
  const cityLabel = locationService.getCachedCityLabel(dto.cityId);
  const criteria = dto.joinCriteria;

  return {
    id: dto.id,
    owner_id: dto.creatorId,
    title: dto.title,
    description: dto.description,
    category: mapCategory(dto.category),
    group_type: mapComposition(dto.hostComposition),
    min_members: dto.minMembers,
    max_members: dto.maxMembers ?? null,
    city: cityLabel ?? dto.locationName ?? dto.cityId,
    city_id: dto.cityId,
    location_name: dto.locationName || null,
    latitude: dto.latitude,
    longitude: dto.longitude,
    tags: dto.tags.length > 0 ? [...dto.tags] : null,
    age_min: criteria?.minAge ?? null,
    age_max: criteria?.maxAge ?? null,
    required_level: criteria?.minLevel ?? null,
    required_honor: criteria?.minHonor ?? null,
    gender_preference: criteria ? mapTargetGender(criteria.targetGender) : null,
    avg_cost: dto.estimatedCost ?? null,
    cover_url: coverUrl,
    premium_only: criteria?.premiumOnly ?? false,
    visibility: dto.isDetailsPrivate ? 'private' : 'public',
    auto_accept: criteria?.isAutoAccept ?? false,
    is_repeating: false,
    event_date: dto.eventDateTimeUtc
      ? timestampDate(dto.eventDateTimeUtc).toISOString()
      : new Date().toISOString(),
    views: dto.viewsCount,
    member_count: dto.approvedMembersCount,
    lifecycle_status: dto.lifecycleStatus,
    created_at: dto.createdAtUtc
      ? timestampDate(dto.createdAtUtc).toISOString()
      : new Date().toISOString(),
    owner: {
      id: dto.creatorId,
      username: dto.creatorUsername,
      first_name: dto.creatorFirstName,
      last_name: dto.creatorLastName,
      email: null,
      phone: null,
      gender: null,
      age: null,
      city: null,
      job: null,
      bio: null,
      avatar_url: creatorAvatarUrl,
      banner_url: null,
      interests: null,
      personality_type: null,
      social_links: null,
      is_premium: false,
      is_verified: false,
      is_identity_verified: false,
      level: 1,
      xp: 0,
      xp_to_next: 100,
      honor_score: 0,
      reputation_level: 'Level 1',
      mood: null,
      created_at: '',
    },
  };
}

export interface CreateEkipInput {
  title: string;
  description: string;
  category: GroupCategory;
  subCategory?: string;
  groupType: GroupType;
  cityId: string;
  locationName: string;
  addressDetail?: string;
  latitude: number;
  longitude: number;
  isDetailsPrivate?: boolean;
  minMembers: number;
  maxMembers?: number | null;
  durationHours: number;
  eventDateTimeIso: string;
  joinDeadlineIso: string;
  targetGender?: string | null;
  minAge?: number | null;
  maxAge?: number | null;
  minLevel?: number | null;
  minHonor?: number | null;
  minPublicScore?: number | null;
  premiumOnly?: boolean;
  isAutoAccept?: boolean;
  estimatedCost?: number | null;
  tags?: string[];
  mediaAssetIds?: string[];
  hostCompanionUserIds?: string[];
}

async function resolveFeedEntry(dto: EkipFeedItemGrpcDto): Promise<EkipFeedEntry> {
  const coverUrl = await mediaService.resolveMediaUrl(dto.coverMediaAssetId);
  return mapFeedItemToEntry(dto, coverUrl);
}

export const ekipService = {
  async getUserEkips(params: {
    targetUserId: string;
    roleFilter?: EkipMemberRoleValue;
    lifecycleStatusFilter?: number;
    cursor?: string;
    pageSize?: number;
  }): Promise<{ items: UserEkipEntry[]; nextCursor?: string; hasMore: boolean }> {
    const res = await grpcClients.ekip.getUserEkips({
      targetUserId: params.targetUserId,
      roleFilter: params.roleFilter,
      lifecycleStatusFilter: params.lifecycleStatusFilter,
      cursor: params.cursor || undefined,
      pageSize: params.pageSize ?? 25,
    });

    const items = await Promise.all(res.items.map(mapUserEkipDtoToEntry));
    return {
      items,
      nextCursor: res.nextCursor,
      hasMore: res.hasMore,
    };
  },

  async getFeaturedEkips(cityId: string): Promise<Group[]> {
    const { items } = await grpcClients.ekip.getFeaturedEkips({ cityId });
    const entries = await Promise.all(items.map(resolveFeedEntry));
    return entries.map(({ group }) => group);
  },

  async getEkipFeed(params: {
    cityId: string;
    category?: GroupCategory | 'all';
    viewerLatitude?: number;
    viewerLongitude?: number;
    radiusMeters?: number;
    cursor?: string;
    pageSize?: number;
  }): Promise<{ items: EkipFeedEntry[]; nextCursor?: string; hasMore: boolean }> {
    const res = await grpcClients.ekip.getEkipFeed({
      cityId: params.cityId,
      category:
        params.category && params.category !== 'all'
          ? mapCategoryToCode(params.category)
          : undefined,
      viewerLatitude: params.viewerLatitude,
      viewerLongitude: params.viewerLongitude,
      radiusMeters: params.radiusMeters,
      cursor: params.cursor || undefined,
      pageSize: params.pageSize ?? 20,
    });

    const items = await Promise.all(res.items.map(resolveFeedEntry));

    return {
      items,
      nextCursor: res.nextCursor,
      hasMore: res.hasMore,
    };
  },

  async getEkipDetails(ekipId: string): Promise<Group> {
    const dto = await grpcClients.ekip.getEkipDetails({ ekipId });
    return mapDetailsToGroup(dto);
  },

  async createEkip(input: CreateEkipInput): Promise<string> {
    const res = await grpcClients.ekip.createEkip({
      idempotencyKey: createIdempotencyKey(),
      title: input.title.trim(),
      description: input.description.trim(),
      category: mapCategoryToCode(input.category),
      subCategory: input.subCategory?.trim() || '',
      cityId: input.cityId,
      locationName: input.locationName.trim(),
      addressDetail: input.addressDetail?.trim() || '',
      latitude: input.latitude,
      longitude: input.longitude,
      isDetailsPrivate: Boolean(input.isDetailsPrivate),
      hostComposition: mapCompositionToCode(input.groupType),
      minMembers: input.minMembers,
      maxMembers: input.maxMembers ?? undefined,
      eventDateTimeUtc: new Date(input.eventDateTimeIso).toISOString(),
      joinDeadlineUtc: new Date(input.joinDeadlineIso).toISOString(),
      allowedJoinTypes: [mapCompositionToCode(input.groupType)],
      targetGender: mapTargetGenderToCode(input.targetGender),
      minAge: input.minAge ?? undefined,
      maxAge: input.maxAge ?? undefined,
      minLevel: input.minLevel ?? undefined,
      minPublicScore: input.minPublicScore ?? undefined,
      minHonor: input.minHonor ?? undefined,
      premiumOnly: Boolean(input.premiumOnly),
      isAutoAccept: Boolean(input.isAutoAccept),
      estimatedCost: input.estimatedCost ?? undefined,
      hostCompanionUserIds: input.hostCompanionUserIds ?? [],
      tags: input.tags ?? [],
      mediaAssetIds: input.mediaAssetIds ?? [],
      durationHours: input.durationHours,
    });
    return res.ekipId;
  },

  async checkInMember(params: { ekipId: string; latitude: number; longitude: number }): Promise<void> {
    const res = await grpcClients.ekip.checkInMember({
      idempotencyKey: createIdempotencyKey(),
      ekipId: params.ekipId,
      latitude: params.latitude,
      longitude: params.longitude,
    });
    if (!res.success) throw new Error('Ekip check-in was not accepted.');
  },

  async applyToEkip(params: {
    ekipId: string;
    joinType: number;
    introNote: string;
    companionUserIds?: string[];
  }): Promise<string> {
    const res = await grpcClients.ekipApplication.applyToEkip({
      idempotencyKey: createIdempotencyKey(),
      ekipId: params.ekipId,
      joinType: params.joinType,
      introNote: params.introNote,
      companionUserIds: params.companionUserIds ?? [],
    });
    return res.applicationId;
  },

  async approveApplication(applicationId: string): Promise<boolean> {
    const res = await grpcClients.ekipApplication.approveEkipApplication({
      idempotencyKey: createIdempotencyKey(),
      applicationId,
    });
    if (!res.success) throw new Error('Ekip application approval was not accepted.');
    return res.success;
  },

  async rejectApplication(applicationId: string, reason?: string): Promise<boolean> {
    const res = await grpcClients.ekipApplication.rejectEkipApplication({
      idempotencyKey: createIdempotencyKey(),
      applicationId,
      reason: reason?.trim() || undefined,
    });
    if (!res.success) throw new Error('Ekip application rejection was not accepted.');
    return res.success;
  },

  async getEkipMembers(params: {
    ekipId: string;
    cursor?: string;
    pageSize?: number;
  }): Promise<EkipMembersResult> {
    const res = await grpcClients.ekip.getEkipMembers({
      ekipId: params.ekipId,
      cursor: params.cursor || undefined,
      pageSize: params.pageSize ?? 20,
    });
    const items = await Promise.all(
      res.items.map(async (item): Promise<EkipMemberItem> => {
        const avatarUrl = await mediaService.resolveMediaUrl(item.avatarAssetId);
        return {
          id: item.membershipId,
          user_id: item.userId,
          username: item.username,
          first_name: item.firstName,
          last_name: item.lastName,
          avatar_url: avatarUrl,
          is_verified: item.isFaceVerified,
          is_identity_verified: item.isNationalIdVerified,
          role: item.role,
          attendance_status: item.attendanceStatus,
          joined_at: item.joinedAtUtc ? timestampDate(item.joinedAtUtc).toISOString() : '',
        };
      })
    );
    return {
      isDetailsPrivate: res.isDetailsPrivate,
      canViewMembers: res.canViewMembers,
      approvedMembersCount: res.approvedMembersCount,
      maxMembers: res.maxMembers ?? null,
      items,
      nextCursor: res.nextCursor,
      hasMore: res.hasMore,
    };
  },

  async getEkipApplications(params: {
    ekipId: string;
    statusFilter?: number;
    cursor?: string;
    pageSize?: number;
  }): Promise<{ items: HostEkipApplication[]; nextCursor?: string; hasMore: boolean }> {
    const res = await grpcClients.ekipApplication.getEkipApplications({
      ekipId: params.ekipId,
      statusFilter: params.statusFilter,
      cursor: params.cursor || undefined,
      pageSize: params.pageSize ?? 20,
    });
    const items = await Promise.all(
      res.items.map(async (item): Promise<HostEkipApplication> => {
        const avatarUrl = await mediaService.resolveMediaUrl(item.applicantAvatarAssetId);
        return {
          id: item.applicationId,
          ekip_id: item.ekipId,
          applicant_id: item.applicantId,
          applicant_username: item.applicantUsername,
          applicant_first_name: item.applicantFirstName,
          applicant_last_name: item.applicantLastName,
          applicant_avatar_url: avatarUrl,
          applicant_is_face_verified: item.applicantIsFaceVerified,
          applicant_level: item.applicantLevel,
          applicant_public_score: item.applicantPublicScore,
          join_type: item.joinType,
          party_size: item.partySize,
          intro_note: item.introNote,
          status: item.status,
          companion_user_ids: [...item.companionUserIds],
          created_at: item.createdAtUtc ? timestampDate(item.createdAtUtc).toISOString() : '',
          updated_at: item.updatedAtUtc ? timestampDate(item.updatedAtUtc).toISOString() : undefined,
        };
      })
    );
    return { items, nextCursor: res.nextCursor, hasMore: res.hasMore };
  },

  async getMyEkipApplications(params?: {
    statusFilter?: number;
    cursor?: string;
    pageSize?: number;
  }): Promise<{ items: MyEkipApplication[]; nextCursor?: string; hasMore: boolean }> {
    const res = await grpcClients.ekipApplication.getMyEkipApplications({
      statusFilter: params?.statusFilter,
      cursor: params?.cursor || undefined,
      pageSize: params?.pageSize ?? 20,
    });
    const items = await Promise.all(
      res.items.map(async (item): Promise<MyEkipApplication> => {
        const coverUrl = await mediaService.resolveMediaUrl(item.ekipCoverMediaAssetId);
        return {
          id: item.applicationId,
          ekip_id: item.ekipId,
          ekip_title: item.ekipTitle,
          ekip_cover_url: coverUrl,
          ekip_location_name: item.ekipLocationName,
          ekip_event_date: item.ekipEventDateTimeUtc
            ? timestampDate(item.ekipEventDateTimeUtc).toISOString()
            : '',
          ekip_lifecycle_status: item.ekipLifecycleStatus,
          join_type: item.joinType,
          party_size: item.partySize,
          intro_note: item.introNote,
          status: item.status,
          companion_user_ids: [...item.companionUserIds],
          created_at: item.createdAtUtc ? timestampDate(item.createdAtUtc).toISOString() : '',
          updated_at: item.updatedAtUtc ? timestampDate(item.updatedAtUtc).toISOString() : undefined,
        };
      })
    );
    return { items, nextCursor: res.nextCursor, hasMore: res.hasMore };
  },

  async cancelEkipApplication(applicationId: string): Promise<boolean> {
    const res = await grpcClients.ekipApplication.cancelEkipApplication({ applicationId });
    if (!res.success) throw new Error('Ekip application cancellation was not accepted.');
    return res.success;
  },

  async cancelEkip(ekipId: string, reason: string): Promise<boolean> {
    const res = await grpcClients.ekip.cancelEkip({ ekipId, reason });
    if (!res.success) throw new Error('Ekip cancellation was not accepted.');
    return res.success;
  },

  async leaveEkip(ekipId: string): Promise<boolean> {
    const res = await grpcClients.ekip.leaveEkip({ ekipId });
    if (!res.success) throw new Error('Leaving the Ekip was not accepted.');
    return res.success;
  },

  async kickEkipMember(input: { ekipId: string; targetUserId: string; reason: string }): Promise<boolean> {
    const res = await grpcClients.ekip.kickEkipMember(input);
    if (!res.success) throw new Error('Removing the Ekip member was not accepted.');
    return res.success;
  },

  async getEkipConversation(ekipId: string): Promise<{
    id: string;
    type: 'direct' | 'group';
    ekipId: string | null;
    title: string;
    avatarUrl: string | null;
    lastMessage: string | null;
    lastMessageAt: string | null;
    unreadCount: number;
    isMuted: boolean;
    themeAssetId: string | null;
  }> {
    const dto = await grpcClients.messaging.getEkipConversation({ ekipId });
    const avatarUrl = await mediaService.resolveMediaUrl(dto.avatarAssetId);
    return {
      id: dto.id,
      type: dto.conversationType === 2 ? 'group' : 'direct',
      ekipId: dto.ekipId ?? null,
      title: dto.displayName || '',
      avatarUrl,
      lastMessage: dto.lastMessagePreview ?? null,
      lastMessageAt: dto.lastMessageAtUtc
        ? timestampDate(dto.lastMessageAtUtc).toISOString()
        : dto.lastActivityAtUtc
        ? timestampDate(dto.lastActivityAtUtc).toISOString()
        : null,
      unreadCount: dto.unreadCount,
      isMuted: dto.isMuted,
      themeAssetId: dto.themeAssetId ?? null,
    };
  },

  async saveEkip(ekipId: string): Promise<string> {
    const res = await grpcClients.bookmark.saveEkip({ ekipId });
    return res.bookmarkId;
  },

  async unsaveEkip(ekipId: string): Promise<boolean> {
    const res = await grpcClients.bookmark.unsaveEkip({ ekipId });
    if (!res.success) throw new Error('Ekip unsave was not accepted.');
    return res.success;
  },

  async getMySavedEkips(params?: {
    cursor?: string;
    pageSize?: number;
  }): Promise<{ items: Group[]; nextCursor?: string; hasMore: boolean }> {
    const res = await grpcClients.bookmark.getMySavedEkips({
      cursor: params?.cursor || undefined,
      pageSize: params?.pageSize ?? 20,
    });

    const items = await Promise.all(
      res.items
        .filter((saved) => Boolean(saved.ekip))
        .map(async (saved) => {
          const dto = saved.ekip!;
          const coverUrl = await mediaService.resolveMediaUrl(dto.coverMediaAssetId);
          const cityLabel = locationService.getCachedCityLabel(dto.cityId);
          const group: Group = {
            id: dto.id,
            owner_id: dto.creatorId,
            title: dto.title,
            description: dto.subCategory || '',
            category: mapCategory(dto.category),
            group_type: mapComposition(dto.hostComposition),
            min_members: dto.minMembers,
            max_members: dto.maxMembers ?? null,
            city: cityLabel ?? dto.locationName ?? dto.cityId,
            city_id: dto.cityId,
            location_name: dto.locationName || null,
            latitude: dto.publicLatitude,
            longitude: dto.publicLongitude,
            tags: dto.tags.length > 0 ? [...dto.tags] : null,
            age_min: null,
            age_max: null,
            required_level: null,
            required_honor: null,
            gender_preference: null,
            avg_cost: dto.estimatedCost ?? null,
            cover_url: coverUrl,
            premium_only: false,
            visibility: dto.isDetailsPrivate ? 'private' : 'public',
            auto_accept: false,
            is_repeating: false,
            event_date: dto.eventDateTimeUtc
              ? timestampDate(dto.eventDateTimeUtc).toISOString()
              : new Date().toISOString(),
            views: 0,
            member_count: dto.approvedMembersCount,
            created_at: saved.savedAtUtc
              ? timestampDate(saved.savedAtUtc).toISOString()
              : new Date().toISOString(),
          };
          return group;
        })
    );

    return { items, nextCursor: res.nextCursor, hasMore: res.hasMore };
  },
};
