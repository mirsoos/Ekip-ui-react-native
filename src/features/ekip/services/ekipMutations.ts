import { useMutation } from '@tanstack/react-query';
import { queryClient, queryKeys, sessionQueryKeys } from '@/src/services/queryClient';
import { ekipService, type CreateEkipInput } from './ekipService';
import {
  assertEkipSessionCurrent,
  captureEkipSession,
  ekipQueryKeys,
  isEkipSessionCurrent,
  type EkipSessionStamp,
} from './ekipQueries';

const operationQueues = new Map<string, Promise<unknown>>();

type SessionMutationResult<T> = { stamp: EkipSessionStamp; value: T };

async function runForSession<T>(stamp: EkipSessionStamp, operation: () => Promise<T>): Promise<SessionMutationResult<T>> {
  assertEkipSessionCurrent(stamp);
  const value = await operation();
  assertEkipSessionCurrent(stamp);
  return { stamp, value };
}

function runSerialized<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const previous = operationQueues.get(key) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(operation);
  operationQueues.set(key, current);
  const cleanup = () => {
    if (operationQueues.get(key) === current) operationQueues.delete(key);
  };
  void current.then(cleanup, cleanup);
  return current;
}

function invalidateRpc(stamp: EkipSessionStamp, service: string, rpc: string, matches?: (params: unknown) => boolean) {
  if (!isEkipSessionCurrent(stamp)) return Promise.resolve();
  const prefix = [...sessionQueryKeys.root(stamp.userId), service, rpc] as const;
  return queryClient.invalidateQueries({
    queryKey: prefix,
    refetchType: 'active',
    predicate: (query) => {
      if (!isEkipSessionCurrent(stamp)) return false;
      if (!matches) return true;
      const params = query.queryKey[prefix.length];
      return matches(params);
    },
  });
}

function invalidateFeedCity(stamp: EkipSessionStamp, cityId: string) {
  return invalidateRpc(stamp, 'EkipGrpc', 'GetEkipFeed', (raw) =>
    Boolean(raw && typeof raw === 'object' && 'cityId' in raw && raw.cityId === cityId)
  );
}

function invalidateUserEkips(stamp: EkipSessionStamp, targetUserId: string) {
  return invalidateRpc(stamp, 'EkipGrpc', 'GetUserEkips', (raw) =>
    Boolean(raw && typeof raw === 'object' && 'targetUserId' in raw && raw.targetUserId === targetUserId)
  );
}

function invalidateEkipMembers(stamp: EkipSessionStamp, ekipId: string) {
  return invalidateRpc(stamp, 'EkipGrpc', 'GetEkipMembers', (raw) =>
    Boolean(raw && typeof raw === 'object' && 'ekipId' in raw && raw.ekipId === ekipId)
  );
}

function invalidateHostApplications(stamp: EkipSessionStamp, ekipId: string) {
  return invalidateRpc(stamp, 'EkipApplicationGrpc', 'GetEkipApplications', (raw) =>
    Boolean(raw && typeof raw === 'object' && 'ekipId' in raw && raw.ekipId === ekipId)
  );
}

function invalidateMyApplications(stamp: EkipSessionStamp) {
  return invalidateRpc(stamp, 'EkipApplicationGrpc', 'GetMyEkipApplications');
}

function invalidateEkipDetails(stamp: EkipSessionStamp, ekipId: string) {
  if (!isEkipSessionCurrent(stamp)) return Promise.resolve();
  return queryClient.invalidateQueries({ queryKey: ekipQueryKeys.details(stamp.userId, ekipId), exact: true, refetchType: 'active' });
}

async function invalidateApplicationState(stamp: EkipSessionStamp, ekipId: string, includeMyApplications: boolean) {
  await Promise.all([
    invalidateHostApplications(stamp, ekipId),
    invalidateEkipDetails(stamp, ekipId),
    invalidateEkipMembers(stamp, ekipId),
    invalidateUserEkips(stamp, stamp.userId),
    ...(includeMyApplications ? [invalidateMyApplications(stamp)] : []),
  ]);
}

function invalidateEkipConversation(stamp: EkipSessionStamp, ekipId: string) {
  if (!isEkipSessionCurrent(stamp)) return Promise.resolve();
  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: queryKeys.conversations.ekip(stamp.userId, ekipId),
      exact: true,
      refetchType: 'active',
    }),
    queryClient.invalidateQueries({
      queryKey: [...queryKeys.conversations.all(stamp.userId), 'list'],
      refetchType: 'active',
    }),
  ]).then(() => undefined);
}

export type ApplyToEkipInput = Parameters<typeof ekipService.applyToEkip>[0];
export type CheckInMemberInput = Parameters<typeof ekipService.checkInMember>[0];

export function useEkipMutations(userId: string) {
  const createEkip = useMutation({
    mutationKey: ['session', userId, 'EkipGrpc', 'CreateEkip'],
    mutationFn: (input: CreateEkipInput) => {
      const stamp = captureEkipSession(userId);
      return runSerialized(`${userId}:create:${input.cityId}:${input.title}`, () => runForSession(stamp, async () => {
      const ekipId = await ekipService.createEkip(input);
      if (!ekipId) throw new Error('CreateEkip returned no ekip ID.');
      return ekipId;
      }));
    },
    onSuccess: async ({ stamp, value: ekipId }, input) => {
      await Promise.all([
        invalidateEkipDetails(stamp, ekipId),
        invalidateFeedCity(stamp, input.cityId),
        invalidateUserEkips(stamp, stamp.userId),
      ]);
    },
  });

  const checkInMember = useMutation({
    mutationKey: ['session', userId, 'EkipGrpc', 'CheckInMember'],
    mutationFn: (input: CheckInMemberInput) => {
      const stamp = captureEkipSession(userId);
      return runSerialized(`${userId}:checkin:${input.ekipId}`, () => runForSession(stamp, async () => {
      await ekipService.checkInMember(input);
      return input.ekipId;
      }));
    },
    onSuccess: async ({ stamp, value: ekipId }) => {
      await Promise.all([
        invalidateEkipDetails(stamp, ekipId),
        invalidateEkipMembers(stamp, ekipId),
        invalidateUserEkips(stamp, stamp.userId),
      ]);
    },
  });

  const cancelEkip = useMutation({
    mutationKey: ['session', userId, 'EkipGrpc', 'CancelEkip'],
    mutationFn: (input: { ekipId: string; cityId?: string; reason: string }) => {
      const stamp = captureEkipSession(userId);
      return runSerialized(`${userId}:cancel-ekip:${input.ekipId}`, () => runForSession(stamp, async () => {
        await ekipService.cancelEkip(input.ekipId, input.reason);
        return input;
      }));
    },
    onSuccess: async ({ stamp, value: input }) => {
      await Promise.all([
        invalidateEkipDetails(stamp, input.ekipId),
        ...(input.cityId ? [invalidateFeedCity(stamp, input.cityId)] : []),
        invalidateEkipMembers(stamp, input.ekipId),
        invalidateHostApplications(stamp, input.ekipId),
        invalidateUserEkips(stamp, stamp.userId),
        invalidateEkipConversation(stamp, input.ekipId),
      ]);
    },
  });

  const leaveEkip = useMutation({
    mutationKey: ['session', userId, 'EkipGrpc', 'LeaveEkip'],
    mutationFn: (ekipId: string) => {
      const stamp = captureEkipSession(userId);
      return runSerialized(`${userId}:leave-ekip:${ekipId}`, () => runForSession(stamp, async () => {
        await ekipService.leaveEkip(ekipId);
        return ekipId;
      }));
    },
    onSuccess: async ({ stamp, value: ekipId }) => {
      await Promise.all([
        invalidateEkipDetails(stamp, ekipId),
        invalidateEkipMembers(stamp, ekipId),
        invalidateUserEkips(stamp, stamp.userId),
        invalidateEkipConversation(stamp, ekipId),
      ]);
    },
  });

  const kickEkipMember = useMutation({
    mutationKey: ['session', userId, 'EkipGrpc', 'KickEkipMember'],
    mutationFn: (input: { ekipId: string; targetUserId: string; reason: string }) => {
      const stamp = captureEkipSession(userId);
      return runSerialized(`${userId}:kick-ekip-member:${input.ekipId}:${input.targetUserId}`, () => runForSession(stamp, async () => {
        await ekipService.kickEkipMember(input);
        return input;
      }));
    },
    onSuccess: async ({ stamp, value: input }) => {
      await Promise.all([
        invalidateEkipDetails(stamp, input.ekipId),
        invalidateEkipMembers(stamp, input.ekipId),
        invalidateUserEkips(stamp, input.targetUserId),
        invalidateEkipConversation(stamp, input.ekipId),
      ]);
    },
  });

  const applyToEkip = useMutation({
    mutationKey: ['session', userId, 'EkipApplicationGrpc', 'ApplyToEkip'],
    mutationFn: (input: ApplyToEkipInput) => {
      const stamp = captureEkipSession(userId);
      return runSerialized(`${userId}:apply:${input.ekipId}`, () => runForSession(stamp, async () => {
      const applicationId = await ekipService.applyToEkip(input);
      if (!applicationId) throw new Error('ApplyToEkip returned no application ID.');
      return { applicationId, ekipId: input.ekipId };
      }));
    },
    onSuccess: async ({ stamp, value: { ekipId } }) => {
      await invalidateApplicationState(stamp, ekipId, true);
    },
  });

  const approveApplication = useMutation({
    mutationKey: ['session', userId, 'EkipApplicationGrpc', 'ApproveEkipApplication'],
    mutationFn: (input: { applicationId: string; ekipId: string }) => {
      const stamp = captureEkipSession(userId);
      return runSerialized(`${userId}:application:${input.applicationId}`, () => runForSession(stamp, async () => {
      await ekipService.approveApplication(input.applicationId);
      return input.ekipId;
      }));
    },
    onSuccess: async ({ stamp, value: ekipId }) => {
      await invalidateApplicationState(stamp, ekipId, false);
    },
  });

  const rejectApplication = useMutation({
    mutationKey: ['session', userId, 'EkipApplicationGrpc', 'RejectEkipApplication'],
    mutationFn: (input: { applicationId: string; ekipId: string; reason?: string }) => {
      const stamp = captureEkipSession(userId);
      return runSerialized(`${userId}:application:${input.applicationId}`, () => runForSession(stamp, async () => {
      await ekipService.rejectApplication(input.applicationId, input.reason);
      return input.ekipId;
      }));
    },
    onSuccess: async ({ stamp, value: ekipId }) => {
      await Promise.all([invalidateHostApplications(stamp, ekipId), invalidateMyApplications(stamp)]);
    },
  });

  const cancelApplication = useMutation({
    mutationKey: ['session', userId, 'EkipApplicationGrpc', 'CancelEkipApplication'],
    mutationFn: (input: { applicationId: string; ekipId: string }) => {
      const stamp = captureEkipSession(userId);
      return runSerialized(`${userId}:application:${input.applicationId}`, () => runForSession(stamp, async () => {
      await ekipService.cancelEkipApplication(input.applicationId);
      return input.ekipId;
      }));
    },
    onSuccess: async ({ stamp, value: ekipId }) => {
      await invalidateApplicationState(stamp, ekipId, true);
    },
  });

  const saveEkip = useMutation({
    mutationKey: ['session', userId, 'BookmarkGrpc', 'SaveEkip'],
    mutationFn: (ekipId: string) => {
      const stamp = captureEkipSession(userId);
      return runSerialized(`${userId}:bookmark:${ekipId}`, () => runForSession(stamp, async () => {
      const bookmarkId = await ekipService.saveEkip(ekipId);
      if (!bookmarkId) throw new Error('SaveEkip returned no bookmark ID.');
      return { ekipId, bookmarkId };
      }));
    },
    onSuccess: async ({ stamp }) => {
      await invalidateRpc(stamp, 'BookmarkGrpc', 'GetMySavedEkips');
    },
  });

  const unsaveEkip = useMutation({
    mutationKey: ['session', userId, 'BookmarkGrpc', 'UnsaveEkip'],
    mutationFn: (ekipId: string) => {
      const stamp = captureEkipSession(userId);
      return runSerialized(`${userId}:bookmark:${ekipId}`, () => runForSession(stamp, async () => {
      await ekipService.unsaveEkip(ekipId);
      return ekipId;
      }));
    },
    onSuccess: async ({ stamp }) => {
      await invalidateRpc(stamp, 'BookmarkGrpc', 'GetMySavedEkips');
    },
  });

  return {
    createEkip: async (input: CreateEkipInput) => (await createEkip.mutateAsync(input)).value,
    checkInMember: async (input: CheckInMemberInput) => (await checkInMember.mutateAsync(input)).value,
    cancelEkip: async (input: { ekipId: string; cityId?: string; reason: string }) => (await cancelEkip.mutateAsync(input)).value,
    leaveEkip: async (ekipId: string) => (await leaveEkip.mutateAsync(ekipId)).value,
    kickEkipMember: async (input: { ekipId: string; targetUserId: string; reason: string }) => (await kickEkipMember.mutateAsync(input)).value,
    applyToEkip: async (input: ApplyToEkipInput) => (await applyToEkip.mutateAsync(input)).value,
    approveApplication: async (input: { applicationId: string; ekipId: string }) => (await approveApplication.mutateAsync(input)).value,
    rejectApplication: async (input: { applicationId: string; ekipId: string; reason?: string }) => (await rejectApplication.mutateAsync(input)).value,
    cancelApplication: async (input: { applicationId: string; ekipId: string }) => (await cancelApplication.mutateAsync(input)).value,
    saveEkip: async (ekipId: string) => (await saveEkip.mutateAsync(ekipId)).value,
    unsaveEkip: async (ekipId: string) => (await unsaveEkip.mutateAsync(ekipId)).value,
    isCreating: createEkip.isPending,
    isCheckingIn: checkInMember.isPending,
    isCancelingEkip: cancelEkip.isPending,
    isLeavingEkip: leaveEkip.isPending,
    isKickingMember: kickEkipMember.isPending,
    isApplying: applyToEkip.isPending,
    isApproving: approveApplication.isPending,
    isRejecting: rejectApplication.isPending,
    isCancelling: cancelApplication.isPending,
    isSaving: saveEkip.isPending || unsaveEkip.isPending,
  };
}
