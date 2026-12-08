import { timestampDate } from '@bufbuild/protobuf/wkt';
import { grpcClients } from '@/src/services/grpc';
import { locationService } from '@/src/services/location/locationService';
import { mediaService } from '@/src/services/media/mediaService';
import type { UserEkipItemGrpcDto } from '@/src/services/grpc/generated/ekip_pb';
import type { Group, GroupCategory, GroupType } from '@/src/types/database';

export const EkipMemberRole = {
  HOST: 1,
  HOST_COMPANION: 2,
  PARTICIPANT: 3,
} as const;

export type EkipMemberRoleValue = (typeof EkipMemberRole)[keyof typeof EkipMemberRole];

export interface UserEkipEntry {
  group: Group;
  memberRole: number;
  lifecycleStatus: number;
  attendanceStatus: number;
}

function mapCategory(code: number): GroupCategory {
  return code === 2 ? 'work' : 'entertainment';
}

function mapComposition(code: number): GroupType {
  if (code === 1) return 'solo';
  if (code === 2) return 'couple';
  return 'group';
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
};
