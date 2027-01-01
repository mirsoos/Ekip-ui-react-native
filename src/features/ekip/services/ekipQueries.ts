import { useQueries, useQuery } from '@tanstack/react-query';
import { queryClient, sessionQueryKeys, sessionRpcKey } from '@/src/services/queryClient';
import { sessionStorage, type AuthSession } from '@/src/services/grpc/sessionStorage';
import { ekipService, type CreateEkipInput } from './ekipService';

export const EKIP_FEED_PAGE_SIZE = 20;
export const EKIP_MEMBER_PAGE_SIZE = 20;
export const EKIP_APPLICATION_PAGE_SIZE = 20;
export const USER_EKIP_PAGE_SIZE = 25;
export const SAVED_EKIP_PAGE_SIZE = 20;

export type EkipFeedParams = Parameters<typeof ekipService.getEkipFeed>[0];
export type UserEkipsParams = Parameters<typeof ekipService.getUserEkips>[0];
export type EkipMembersParams = Parameters<typeof ekipService.getEkipMembers>[0];
export type EkipApplicationsParams = Parameters<typeof ekipService.getEkipApplications>[0];
export type MyEkipApplicationsParams = NonNullable<Parameters<typeof ekipService.getMyEkipApplications>[0]>;
export type SavedEkipsParams = NonNullable<Parameters<typeof ekipService.getMySavedEkips>[0]>;

export type EkipSessionStamp = Pick<AuthSession, 'userId' | 'sessionId'>;

export function captureEkipSession(userId: string): EkipSessionStamp {
  const session = sessionStorage.getCachedSession();
  if (!userId || !session?.sessionId || session.userId !== userId) {
    throw new Error('The active session changed before this Ekip query completed.');
  }
  return { userId: session.userId, sessionId: session.sessionId };
}

export function isEkipSessionCurrent(stamp: EkipSessionStamp): boolean {
  const session = sessionStorage.getCachedSession();
  return session?.userId === stamp.userId && session.sessionId === stamp.sessionId;
}

export function assertEkipSessionCurrent(stamp: EkipSessionStamp): void {
  if (!isEkipSessionCurrent(stamp)) {
    throw new Error('The active session changed before this Ekip query completed.');
  }
}

function scopedKey(userId: string, service: string, rpc: string, params: Record<string, unknown> = {}) {
  return userId
    ? sessionRpcKey(userId, service, rpc, params)
    : ['disabled', 'ekip', service, rpc, params] as const;
}

async function forCurrentSession<T>(userId: string, operation: () => Promise<T>): Promise<T> {
  const stamp = captureEkipSession(userId);
  const result = await operation();
  assertEkipSessionCurrent(stamp);
  return result;
}

const normalizedFeed = (params: EkipFeedParams) => ({
  cityId: params.cityId,
  category: params.category ?? 'all',
  viewerLatitude: params.viewerLatitude ?? null,
  viewerLongitude: params.viewerLongitude ?? null,
  radiusMeters: params.radiusMeters ?? null,
  cursor: params.cursor ?? null,
  pageSize: params.pageSize ?? EKIP_FEED_PAGE_SIZE,
});

const normalizedUserEkips = (params: UserEkipsParams) => ({
  targetUserId: params.targetUserId,
  roleFilter: params.roleFilter ?? null,
  lifecycleStatusFilter: params.lifecycleStatusFilter ?? null,
  cursor: params.cursor ?? null,
  pageSize: params.pageSize ?? USER_EKIP_PAGE_SIZE,
});

const normalizedMembers = (params: EkipMembersParams) => ({
  ekipId: params.ekipId,
  cursor: params.cursor ?? null,
  pageSize: params.pageSize ?? EKIP_MEMBER_PAGE_SIZE,
});

const normalizedApplications = (params: EkipApplicationsParams) => ({
  ekipId: params.ekipId,
  statusFilter: params.statusFilter ?? null,
  cursor: params.cursor ?? null,
  pageSize: params.pageSize ?? EKIP_APPLICATION_PAGE_SIZE,
});

const normalizedMyApplications = (params: MyEkipApplicationsParams = {}) => ({
  statusFilter: params.statusFilter ?? null,
  cursor: params.cursor ?? null,
  pageSize: params.pageSize ?? EKIP_APPLICATION_PAGE_SIZE,
});

const normalizedSaved = (params: SavedEkipsParams = {}) => ({
  cursor: params.cursor ?? null,
  pageSize: params.pageSize ?? SAVED_EKIP_PAGE_SIZE,
});

export const ekipQueryKeys = {
  featured: (userId: string, cityId: string) => scopedKey(userId, 'EkipGrpc', 'GetFeaturedEkips', { cityId }),
  details: (userId: string, ekipId: string) => scopedKey(userId, 'EkipGrpc', 'GetEkipDetails', { ekipId }),
  feed: (userId: string, params: EkipFeedParams) => scopedKey(userId, 'EkipGrpc', 'GetEkipFeed', normalizedFeed(params)),
  userEkips: (userId: string, params: UserEkipsParams) => scopedKey(userId, 'EkipGrpc', 'GetUserEkips', normalizedUserEkips(params)),
  members: (userId: string, params: EkipMembersParams) => scopedKey(userId, 'EkipGrpc', 'GetEkipMembers', normalizedMembers(params)),
  applications: (userId: string, params: EkipApplicationsParams) => scopedKey(userId, 'EkipApplicationGrpc', 'GetEkipApplications', normalizedApplications(params)),
  myApplications: (userId: string, params: MyEkipApplicationsParams = {}) => scopedKey(userId, 'EkipApplicationGrpc', 'GetMyEkipApplications', normalizedMyApplications(params)),
  saved: (userId: string, params: SavedEkipsParams = {}) => scopedKey(userId, 'BookmarkGrpc', 'GetMySavedEkips', normalizedSaved(params)),
  detailsPrefix: (userId: string) => [...sessionQueryKeys.root(userId), 'EkipGrpc', 'GetEkipDetails'] as const,
  feedPrefix: (userId: string) => [...sessionQueryKeys.root(userId), 'EkipGrpc', 'GetEkipFeed'] as const,
  userEkipsPrefix: (userId: string) => [...sessionQueryKeys.root(userId), 'EkipGrpc', 'GetUserEkips'] as const,
  membersPrefix: (userId: string) => [...sessionQueryKeys.root(userId), 'EkipGrpc', 'GetEkipMembers'] as const,
  applicationsPrefix: (userId: string) => [...sessionQueryKeys.root(userId), 'EkipApplicationGrpc', 'GetEkipApplications'] as const,
  myApplicationsPrefix: (userId: string) => [...sessionQueryKeys.root(userId), 'EkipApplicationGrpc', 'GetMyEkipApplications'] as const,
  savedPrefix: (userId: string) => [...sessionQueryKeys.root(userId), 'BookmarkGrpc', 'GetMySavedEkips'] as const,
};

export function refreshMembershipQueries(userId: string) {
  if (!userId) return;
  for (const prefix of [
    ekipQueryKeys.myApplicationsPrefix,
    ekipQueryKeys.applicationsPrefix,
    ekipQueryKeys.membersPrefix,
    ekipQueryKeys.detailsPrefix,
    ekipQueryKeys.userEkipsPrefix,
  ]) {
    void queryClient.invalidateQueries({ queryKey: prefix(userId), refetchType: 'active' });
  }
}

function options<T>(userId: string, key: readonly unknown[], operation: () => Promise<T>, enabled: boolean) {
  return {
    queryKey: key,
    queryFn: () => forCurrentSession(userId, operation),
    enabled: Boolean(userId) && enabled,
  } as const;
}

export function ekipDetailsOptions(userId: string, ekipId: string) {
  return options(userId, ekipQueryKeys.details(userId, ekipId), () => ekipService.getEkipDetails(ekipId), Boolean(ekipId));
}

export function featuredEkipsOptions(userId: string, cityId: string) {
  return options(userId, ekipQueryKeys.featured(userId, cityId), () => ekipService.getFeaturedEkips(cityId), Boolean(cityId));
}

export function ekipFeedOptions(userId: string, params: EkipFeedParams) {
  const normalized = normalizedFeed(params);
  return options(userId, ekipQueryKeys.feed(userId, params), () => ekipService.getEkipFeed({
    ...params,
    cursor: normalized.cursor ?? undefined,
    pageSize: normalized.pageSize,
  }), Boolean(params.cityId));
}

export function userEkipsOptions(userId: string, params: UserEkipsParams) {
  const normalized = normalizedUserEkips(params);
  return options(userId, ekipQueryKeys.userEkips(userId, params), () => ekipService.getUserEkips({
    ...params,
    cursor: normalized.cursor ?? undefined,
    pageSize: normalized.pageSize,
  }), Boolean(params.targetUserId));
}

export function ekipMembersOptions(userId: string, params: EkipMembersParams) {
  const normalized = normalizedMembers(params);
  return options(userId, ekipQueryKeys.members(userId, params), () => ekipService.getEkipMembers({
    ...params,
    cursor: normalized.cursor ?? undefined,
    pageSize: normalized.pageSize,
  }), Boolean(params.ekipId));
}

export function ekipApplicationsOptions(userId: string, params: EkipApplicationsParams) {
  const normalized = normalizedApplications(params);
  return options(userId, ekipQueryKeys.applications(userId, params), () => ekipService.getEkipApplications({
    ...params,
    cursor: normalized.cursor ?? undefined,
    pageSize: normalized.pageSize,
  }), Boolean(params.ekipId));
}

export function myEkipApplicationsOptions(userId: string, params: MyEkipApplicationsParams = {}) {
  const normalized = normalizedMyApplications(params);
  return options(userId, ekipQueryKeys.myApplications(userId, params), () => ekipService.getMyEkipApplications({
    ...params,
    cursor: normalized.cursor ?? undefined,
    pageSize: normalized.pageSize,
  }), true);
}

export function savedEkipsOptions(userId: string, params: SavedEkipsParams = {}) {
  const normalized = normalizedSaved(params);
  return options(userId, ekipQueryKeys.saved(userId, params), () => ekipService.getMySavedEkips({
    ...params,
    cursor: normalized.cursor ?? undefined,
    pageSize: normalized.pageSize,
  }), true);
}

export function useEkipDetails(userId: string, ekipId: string) {
  return useQuery(ekipDetailsOptions(userId, ekipId));
}

export function useEkipFeed(userId: string, params: EkipFeedParams) {
  return useQuery(ekipFeedOptions(userId, params));
}

export function useUserEkips(userId: string, params: UserEkipsParams) {
  return useQuery(userEkipsOptions(userId, params));
}

export function useEkipMembers(userId: string, params: EkipMembersParams) {
  return useQuery(ekipMembersOptions(userId, params));
}

export function useEkipApplications(userId: string, params: EkipApplicationsParams) {
  return useQuery(ekipApplicationsOptions(userId, params));
}

export function useMyEkipApplications(userId: string, cursors: (string | undefined)[], statusFilter?: number) {
  return useQueries({
    queries: cursors.map((cursor) => myEkipApplicationsOptions(userId, { cursor, statusFilter })),
  });
}

export function useSavedEkips(userId: string, cursors: (string | undefined)[]) {
  return useQueries({ queries: cursors.map((cursor) => savedEkipsOptions(userId, { cursor })) });
}

export async function fetchEkipDetails(userId: string, ekipId: string) {
  return queryClient.fetchQuery(ekipDetailsOptions(userId, ekipId));
}

export async function fetchEkipFeedPage(userId: string, params: EkipFeedParams) {
  return queryClient.fetchQuery(ekipFeedOptions(userId, params));
}

export async function fetchUserEkipsPage(userId: string, params: UserEkipsParams) {
  return queryClient.fetchQuery(userEkipsOptions(userId, params));
}

export async function fetchEkipMembersPage(userId: string, params: EkipMembersParams) {
  return queryClient.fetchQuery(ekipMembersOptions(userId, params));
}

export async function fetchEkipApplicationsPage(userId: string, params: EkipApplicationsParams) {
  return queryClient.fetchQuery(ekipApplicationsOptions(userId, params));
}

export async function fetchMyEkipApplicationsPage(userId: string, params: MyEkipApplicationsParams = {}) {
  return queryClient.fetchQuery(myEkipApplicationsOptions(userId, params));
}

export type EkipCreateInput = CreateEkipInput;
