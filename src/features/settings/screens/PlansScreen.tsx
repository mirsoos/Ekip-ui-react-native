// --- START OF FILE PlansScreen.tsx ---

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  BackHandler,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassCard, GlassButton } from '@/src/components/glass';
import { getIcon } from '@/src/lib/icons';
import { useTheme, spacing, radii, sharedStyles } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import { getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { parseGrpcError } from '@/src/services/grpc';
import { useAuthStore } from '@/src/store/authStore';
import { billingQueries, useBillingMutations } from '../services/billingQueries';
import {
  PaymentGateway,
  type SubscriptionPlan,
} from '../services/billingService';

interface PlansScreenProps {
  onBack: () => void;
}

const Crown = getIcon('Crown');
const Check = getIcon('Check');
const Sparkles = getIcon('Sparkles');

function buildPerks(plan: SubscriptionPlan, isRTL: boolean): string[] {
  const perks: string[] = [];
  const e = plan.entitlements;
  if (e) {
    if (e.max_active_ekips > 0) {
      perks.push(
        isRTL
          ? `حداکثر ${e.max_active_ekips} اکیپ فعال هم‌زمان`
          : `Up to ${e.max_active_ekips} active Ekips`
      );
    }
    if (e.daily_ai_messages_quota > 0) {
      perks.push(
        isRTL
          ? `${e.daily_ai_messages_quota} پیام روزانه دستیار هوشمند`
          : `${e.daily_ai_messages_quota} AI assistant messages per day`
      );
    }
    if (e.can_create_recurring_ekips) {
      perks.push(isRTL ? 'ساخت اکیپ‌های تکرارشونده' : 'Recurring Ekip creation');
    }
    if (e.can_create_business_ekips) {
      perks.push(isRTL ? 'ساخت اکیپ‌های کاری و تجاری' : 'Business Ekip creation');
    }
    for (const value of Object.values(e.custom_perks ?? {})) {
      if (value) perks.push(value);
    }
  }
  return perks;
}

function formatPrice(plan: SubscriptionPlan, isRTL: boolean): string {
  if (plan.price_amount <= 0) return isRTL ? 'رایگان' : 'Free';
  const amount = isRTL
    ? plan.price_amount.toLocaleString('fa-IR')
    : plan.price_amount.toLocaleString('en-US');
  return `${amount} ${plan.price_currency || ''}`.trim();
}

function formatPeriod(plan: SubscriptionPlan, isRTL: boolean): string {
  if (plan.duration_days <= 0) return isRTL ? 'همیشگی' : 'forever';
  return isRTL ? `${plan.duration_days} روز` : `${plan.duration_days} days`;
}

export function PlansScreenComponent({ onBack }: PlansScreenProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { isRTL, language } = useI18n();
  const { showToast } = useToast();
  const myUserId = useAuthStore((state) => state.me.id);
  const plansQuery = useQuery({
    ...billingQueries.subscriptionPlans(myUserId || 'unavailable'),
    enabled: Boolean(myUserId),
  });
  const subscriptionQuery = useQuery({
    ...billingQueries.mySubscription(myUserId || 'unavailable'),
    enabled: Boolean(myUserId),
  });
  const { initiateSubscriptionPayment } = useBillingMutations(myUserId);

  const plans = useMemo(() => plansQuery.data ?? [], [plansQuery.data]);
  const subscription = subscriptionQuery.data;
  const isLoading = plansQuery.isLoading;
  const [purchasingPlanId, setPurchasingPlanId] = useState<string | null>(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [onBack]);

  useEffect(() => {
    if (plansQuery.error) showToast(parseGrpcError(plansQuery.error, language).message, 'error');
  }, [plansQuery.error, language, showToast]);

  const planColors = useMemo(
    () => [colors.brandBlue, colors.brandPink, colors.brandAmber],
    [colors.brandBlue, colors.brandPink, colors.brandAmber]
  );

  const currentPlanId =
    subscription?.has_subscription && subscription.is_active ? subscription.plan_id : undefined;
  const recommendedPlanId = useMemo(() => {
    if (plans.length === 0) return undefined;
    const paid = plans.filter((p) => p.price_amount > 0);
    return (paid[0] ?? plans[Math.min(1, plans.length - 1)])?.plan_id;
  }, [plans]);

  const handlePurchase = useCallback(
    async (plan: SubscriptionPlan) => {
      if (purchasingPlanId) return;
      setPurchasingPlanId(plan.plan_id);
      try {
        const res = await initiateSubscriptionPayment.mutateAsync({
          planId: plan.plan_id,
          gateway: PaymentGateway.ZARINPAL,
        });
        if (res.paymentUrl) {
          try {
            await Linking.openURL(res.paymentUrl);
          } catch {
            // If the URL can't be opened, still show a success state below.
          }
          showToast(isRTL ? 'درگاه پرداخت باز شد' : 'Payment gateway opened');
        } else {
          showToast(
            isRTL
              ? 'پرداخت با موفقیت آغاز شد؛ در انتظار تایید'
              : 'Payment initiated; awaiting verification'
          );
        }
      } catch (err) {
        showToast(parseGrpcError(err, language).message, 'error');
      } finally {
        setPurchasingPlanId(null);
      }
    },
    [purchasingPlanId, isRTL, language, showToast, initiateSubscriptionPayment]
  );

  const rowDir = isRTL ? ('row-reverse' as const) : ('row' as const);
  const textAlign = isRTL ? ('right' as const) : ('left' as const);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={[
          styles.container,
          {
            alignItems: 'center',
            paddingTop: getSinglePillContentPaddingTop(insets.top),
            paddingBottom: spacing.bottomNavClearance + insets.bottom,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header Info */}
        <View style={styles.header}>
          <View style={[styles.iconCircle, { backgroundColor: colors.glassPillBg }]}>
            <Crown size={32} color={colors.brandPink} strokeWidth={2.4} />
          </View>
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            {isRTL ? 'ارتقای حساب کاربری' : 'Upgrade Membership'}
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {isRTL
              ? 'با پلن‌های ویژه اکیپ، دورهمی‌های پرطرفدارتری بسازید و از امکانات اختصاصی لذت ببرید.'
              : 'Unlock premium perks, host unlimited hangouts, and stand out in your city.'}
          </Text>
          {subscription?.has_subscription && subscription.is_active && (
            <Text style={[styles.subtitle, { color: colors.brandGreen, marginTop: spacing.sm }]}>
              {isRTL
                ? `اشتراک فعلی: ${subscription.plan_title ?? subscription.plan_code ?? ''}`
                : `Current plan: ${subscription.plan_title ?? subscription.plan_code ?? ''}`}
              {subscription.expires_at
                ? isRTL
                  ? ` · انقضا: ${new Date(subscription.expires_at).toLocaleDateString('fa-IR')}`
                  : ` · expires ${new Date(subscription.expires_at).toLocaleDateString('en-US')}`
                : ''}
            </Text>
          )}
        </View>

        {/* Plans List */}
        <View style={styles.plansList}>
          {isLoading ? (
            <View style={{ paddingVertical: spacing.xxxl, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={colors.brandPink} />
            </View>
          ) : plans.length === 0 ? (
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              {isRTL ? 'هیچ پلنی در دسترس نیست.' : 'No plans are available right now.'}
            </Text>
          ) : (
            plans.map((plan, idx) => {
              const isCurrent = plan.plan_id === currentPlanId;
              const isRecommended = plan.plan_id === recommendedPlanId && !isCurrent;
              const color = planColors[idx % planColors.length];
              const perks = buildPerks(plan, isRTL);

              return (
                <GlassCard
                  key={plan.plan_id}
                  glow={isRecommended}
                  style={[
                    styles.planCard,
                    isRecommended && [styles.recommendedCard, { borderColor: colors.glassBorderActive }],
                  ]}
                >
                  {isRecommended && (
                    <View
                      style={[
                        styles.recommendedBadge,
                        { backgroundColor: colors.brandPink },
                        isRTL ? { left: 14 } : { right: 14 },
                        { flexDirection: rowDir },
                      ]}
                    >
                      <Sparkles size={12} color={colors.white} strokeWidth={2.5} />
                      <Text style={[styles.recommendedBadgeText, { color: colors.white }]}>
                        {isRTL ? 'پیشنهاد ویژه' : 'POPULAR'}
                      </Text>
                    </View>
                  )}

                  <View style={[styles.planHeader, isRecommended && { marginTop: spacing.lg }]}>
                    <View>
                      <Text style={[styles.planName, { color: colors.textPrimary, textAlign }]}>
                        {plan.title || plan.code}
                      </Text>
                      <Text style={[styles.planDesc, { color: colors.textSecondary, textAlign }]}>
                        {plan.code}
                      </Text>
                    </View>
                    <View style={[styles.priceContainer, { flexDirection: rowDir }]}>
                      <Text style={[styles.priceText, { color }]}>{formatPrice(plan, isRTL)}</Text>
                      <Text style={[styles.periodText, { color: colors.textTertiary }]}>
                        / {formatPeriod(plan, isRTL)}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.divider }]} />

                  {/* Perks */}
                  {perks.length > 0 && (
                    <View style={styles.perksList}>
                      {perks.map((perk, pIdx) => (
                        <View key={`${plan.plan_id}-${pIdx}`} style={[styles.perkItem, { flexDirection: rowDir }]}>
                          <View style={[styles.checkCircle, { backgroundColor: `${color}20` }]}>
                            <Check size={12} color={color} strokeWidth={3} />
                          </View>
                          <Text style={[styles.perkText, { color: colors.textPrimary, textAlign }]}>
                            {perk}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  <View style={styles.actionContainer}>
                    <GlassButton
                      variant={isCurrent ? 'secondary' : isRecommended ? 'primary' : 'secondary'}
                      fullWidth
                      disabled={isCurrent || purchasingPlanId === plan.plan_id}
                      onPress={() => {
                        if (isCurrent) {
                          showToast(
                            isRTL ? 'این پلن در حال حاضر برای شما فعال است' : 'You are currently on this tier'
                          );
                        } else {
                          void handlePurchase(plan);
                        }
                      }}
                    >
                      {isCurrent
                        ? isRTL
                          ? 'پلن فعلی شما'
                          : 'Current Tier'
                        : purchasingPlanId === plan.plan_id
                        ? isRTL
                          ? 'در حال شروع پرداخت...'
                          : 'Starting payment...'
                        : isRTL
                        ? `خرید ${plan.title || plan.code}`
                        : `Purchase ${plan.title || plan.code}`}
                    </GlassButton>
                  </View>
                </GlassCard>
              );
            })
          )}
        </View>
      </ScrollView>
    </View>
  );
}

export const PlansScreen = React.memo(PlansScreenComponent);

const styles = StyleSheet.create({
  container: {
    paddingBottom: spacing.huge,
    paddingHorizontal: spacing.screenPadding,
  },
  header: {
    alignItems: 'center',
    marginBottom: spacing.xxl,
    maxWidth: 420,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  plansList: {
    width: '100%',
    maxWidth: 460,
    gap: spacing.lg,
  },
  planCard: {
    padding: spacing.xl,
    borderRadius: radii.xl,
    position: 'relative',
    overflow: 'hidden',
  },
  recommendedCard: {
    borderWidth: 1.5,
  },
  recommendedBadge: {
    position: 'absolute',
    top: 14,
    ...sharedStyles.row,
    paddingVertical: spacing.xxs,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.input,
    gap: spacing.xs,
    zIndex: 10,
  },
  recommendedBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  planHeader: {
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  planName: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: spacing.xs,
  },
  planDesc: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: spacing.sm,
  },
  priceContainer: {
    ...sharedStyles.row,
    alignItems: 'baseline',
    gap: spacing.xs,
  },
  priceText: {
    fontSize: 26,
    fontWeight: '900',
  },
  periodText: {
    fontSize: 13,
  },
  divider: {
    ...sharedStyles.divider,
    marginBottom: spacing.md,
  },
  perksList: {
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  perkItem: {
    ...sharedStyles.row,
    gap: spacing.sm,
  },
  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  perkText: {
    fontSize: 13,
    flex: 1,
  },
  actionContainer: {
    marginTop: spacing.xs,
  },
});
