import { queryOptions, useMutation } from '@tanstack/react-query';
import { sessionQueryKeys, sessionRpcKey } from '@/src/services/queryClient';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import { billingService } from './billingService';
import type { MySubscription, SubscriptionPlan } from './billingService';

interface BillingSessionSnapshot {
  userId: string;
  sessionId: string;
}

function captureBillingSession(userId: string): BillingSessionSnapshot {
  const session = sessionStorage.getCachedSession();
  if (!userId.trim() || !session || session.userId !== userId || !session.sessionId) {
    throw new Error('The active session does not match the billing query user.');
  }
  return { userId: session.userId, sessionId: session.sessionId };
}

function assertBillingSession(snapshot: BillingSessionSnapshot): void {
  const current = sessionStorage.getCachedSession();
  if (current?.userId !== snapshot.userId || current.sessionId !== snapshot.sessionId) {
    throw new Error('The active session changed while the billing request was in flight.');
  }
}

async function withBillingSession<T>(userId: string, request: () => Promise<T>): Promise<T> {
  const snapshot = captureBillingSession(userId);
  const result = await request();
  assertBillingSession(snapshot);
  return result;
}

export const billingQueryKeys = {
  subscriptionPlans: (userId: string) => sessionRpcKey(userId, 'BillingGrpc', 'GetSubscriptionPlans'),
  mySubscription: (userId: string) => sessionRpcKey(userId, 'BillingGrpc', 'GetMySubscription'),
};

export const billingQueries = {
  subscriptionPlans: (userId: string) => queryOptions({
    queryKey: billingQueryKeys.subscriptionPlans(userId),
    enabled: Boolean(userId.trim()),
    queryFn: (): Promise<SubscriptionPlan[]> => withBillingSession(userId, () => billingService.getSubscriptionPlans()),
  }),
  mySubscription: (userId: string) => queryOptions({
    queryKey: billingQueryKeys.mySubscription(userId),
    enabled: Boolean(userId.trim()),
    queryFn: (): Promise<MySubscription> => withBillingSession(userId, () => billingService.getMySubscription()),
  }),
};

type InitiateSubscriptionPaymentInput = {
  planId: string;
  gateway: number;
  promoCode?: string;
};

type PaymentResult = Awaited<ReturnType<typeof billingService.initiateSubscriptionPayment>>;
type PaymentVariables = { input: InitiateSubscriptionPaymentInput; session: BillingSessionSnapshot };

const inFlightPayments = new Map<string, Promise<PaymentResult>>();

export function useBillingMutations(userId: string) {
  const mutationSessionRoot = userId.trim()
    ? sessionQueryKeys.root(userId)
    : ['session', 'unavailable'] as const;
  const paymentMutation = useMutation({
    mutationKey: [...mutationSessionRoot, 'mutation', 'BillingGrpc', 'InitiatePayment'],
    mutationFn: async ({ input, session }: PaymentVariables) => {
      assertBillingSession(session);
      const result = await billingService.initiateSubscriptionPayment(input);
      assertBillingSession(session);
      return result;
    },
  });

  const initiateSubscriptionPayment = {
    mutateAsync: (input: InitiateSubscriptionPaymentInput): Promise<PaymentResult> => {
      const session = captureBillingSession(userId);
      const flightKey = JSON.stringify([
        session.userId,
        session.sessionId,
        input.planId,
        input.gateway,
        input.promoCode ?? null,
      ]);
      const existing = inFlightPayments.get(flightKey);
      if (existing) return existing;

      const request = paymentMutation.mutateAsync({ input, session });
      inFlightPayments.set(flightKey, request);
      void request.finally(() => {
        if (inFlightPayments.get(flightKey) === request) inFlightPayments.delete(flightKey);
      }).catch(() => {});
      return request;
    },
  };

  return { initiateSubscriptionPayment };
}
