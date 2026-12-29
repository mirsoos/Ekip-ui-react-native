import { timestampDate } from '@bufbuild/protobuf/wkt';
import { createIdempotencyKey, grpcClients } from '@/src/services/grpc';

export const PaymentPurpose = {
  SUBSCRIPTION_PURCHASE: 1,
  WALLET_TOP_UP: 2,
  EKIP_TICKET: 3,
  AD_CAMPAIGN_TOP_UP: 4,
} as const;

export const PaymentGateway = {
  INTERNAL_WALLET: 1,
  ZARINPAL: 2,
  ZIBAL: 3,
  STRIPE: 4,
  CAFE_BAZAAR: 5,
  MYKET: 6,
} as const;

export interface PlanEntitlements {
  max_active_ekips: number;
  daily_ai_messages_quota: number;
  can_create_recurring_ekips: boolean;
  can_create_business_ekips: boolean;
  custom_perks: Record<string, string>;
}

export interface SubscriptionPlan {
  plan_id: string;
  code: string;
  title: string;
  price_amount: number;
  price_currency: string;
  duration_days: number;
  entitlements: PlanEntitlements | null;
  created_at: string;
}

export interface MySubscription {
  has_subscription: boolean;
  plan_id?: string;
  plan_code?: string;
  plan_title?: string;
  price_amount: number;
  price_currency?: string;
  duration_days: number;
  starts_at?: string;
  expires_at?: string;
  is_active: boolean;
  entitlements: PlanEntitlements | null;
  ai_quota_used: number;
  ai_quota_limit: number;
  ai_quota_reset_at?: string;
}

function mapEntitlements(
  dto:
    | {
        maxActiveEkips: number;
        dailyAiMessagesQuota: number;
        canCreateRecurringEkips: boolean;
        canCreateBusinessEkips: boolean;
        customPerks: { [key: string]: string };
      }
    | undefined
): PlanEntitlements | null {
  if (!dto) return null;
  return {
    max_active_ekips: dto.maxActiveEkips,
    daily_ai_messages_quota: dto.dailyAiMessagesQuota,
    can_create_recurring_ekips: dto.canCreateRecurringEkips,
    can_create_business_ekips: dto.canCreateBusinessEkips,
    custom_perks: { ...dto.customPerks },
  };
}

export const billingService = {
  async getSubscriptionPlans(): Promise<SubscriptionPlan[]> {
    const res = await grpcClients.billing.getSubscriptionPlans({});
    return res.items.map((item) => ({
      plan_id: item.planId,
      code: item.code,
      title: item.title,
      price_amount: item.priceAmount,
      price_currency: item.priceCurrency,
      duration_days: item.durationDays,
      entitlements: mapEntitlements(item.entitlements),
      created_at: item.createdAtUtc ? timestampDate(item.createdAtUtc).toISOString() : '',
    }));
  },

  async getMySubscription(): Promise<MySubscription> {
    const res = await grpcClients.billing.getMySubscription({});
    return {
      has_subscription: res.hasSubscription,
      plan_id: res.planId,
      plan_code: res.planCode,
      plan_title: res.planTitle,
      price_amount: res.priceAmount,
      price_currency: res.priceCurrency,
      duration_days: res.durationDays,
      starts_at: res.startsAtUtc ? timestampDate(res.startsAtUtc).toISOString() : undefined,
      expires_at: res.expiresAtUtc ? timestampDate(res.expiresAtUtc).toISOString() : undefined,
      is_active: res.isActive,
      entitlements: mapEntitlements(res.entitlements),
      ai_quota_used: res.aiQuotaUsed,
      ai_quota_limit: res.aiQuotaLimit,
      ai_quota_reset_at: res.aiQuotaResetAtUtc
        ? timestampDate(res.aiQuotaResetAtUtc).toISOString()
        : undefined,
    };
  },

  async initiateSubscriptionPayment(params: {
    planId: string;
    gateway: number;
    promoCode?: string;
  }): Promise<{
    paymentId: string;
    status: number;
    gateway: number;
    baseAmount: number;
    discountAmount: number;
    walletAmountUsed: number;
    gatewayPayableAmount: number;
    currency: string;
    paymentUrl?: string;
    authorityOrToken?: string;
  }> {
    const res = await grpcClients.billing.initiatePayment({
      idempotencyKey: createIdempotencyKey(),
      purpose: PaymentPurpose.SUBSCRIPTION_PURCHASE,
      referenceEntityId: params.planId,
      gateway: params.gateway,
      promoCode: params.promoCode,
      useWalletBalance: false,
    });
    return {
      paymentId: res.paymentId,
      status: res.status,
      gateway: res.gateway,
      baseAmount: res.baseAmount,
      discountAmount: res.discountAmount,
      walletAmountUsed: res.walletAmountUsed,
      gatewayPayableAmount: res.gatewayPayableAmount,
      currency: res.currency,
      paymentUrl: res.paymentUrl,
      authorityOrToken: res.authorityOrToken,
    };
  },
};
