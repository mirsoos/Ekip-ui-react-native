import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { GlassSheet } from '@/src/components/common/Overlays';
import { GlassCard } from '@/src/components/glass';
import { useTheme } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { parseGrpcError } from '@/src/services/grpc';
import { queryClient } from '@/src/services/queryClient';
import { useAuthStore } from '@/src/store/authStore';
import { profileActivityQueries } from '../services/profileActivityQueries';
import type { ReputationHistoryItem } from '../services/profileService';

const EVENT_LABELS: Record<number, { fa: string; en: string }> = {
  1: { fa: 'ساخت اکیپ جدید', en: 'Ekip Created' },
  2: { fa: 'تکمیل اکیپ', en: 'Ekip Completed' },
  3: { fa: 'لغو دیرهنگام میزبان', en: 'Host Canceled Late' },
  4: { fa: 'خروج از اکیپ', en: 'Left Ekip' },
  5: { fa: 'حذف از اکیپ', en: 'Removed from Ekip' },
  6: { fa: 'جریمه عدم حضور', en: 'No-Show Penalty' },
  7: { fa: 'امتیاز از هم‌اکیپی', en: 'User Rated' },
  8: { fa: 'دعوت نامتعارف', en: 'Unwanted Companion Invite' },
  9: { fa: 'مسدود شدن توسط کاربر', en: 'Blocked by User' },
  10: { fa: 'تایید گزارش تخلف', en: 'Report Confirmed' },
  11: { fa: 'تخلف محتوایی', en: 'Content Violation' },
  12: { fa: 'تایید هویت چهره', en: 'Face Verified' },
  13: { fa: 'تایید کد ملی', en: 'National ID Verified' },
  14: { fa: 'پاداش معرفی دوست', en: 'Referral Bonus' },
  15: { fa: 'تکمیل چالش', en: 'Mission Completed' },
  16: { fa: 'خرید اشتراک ویژه', en: 'Subscription Purchased' },
  17: { fa: 'تعدیل دستی ادمین', en: 'Admin Adjustment' },
};

export function ReputationHistorySheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const { isRTL, language } = useI18n();
  const viewerId = useAuthStore((state) => state.me.id);

  const [items, setItems] = useState<ReputationHistoryItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadHistory = useCallback(
    async (cursor?: string) => {
      if (cursor) setIsLoadingMore(true);
      else {
        setIsLoading(true);
        setErrorMsg(null);
      }

      try {
        if (!viewerId) throw new Error('An authenticated user is required.');
        const res = await queryClient.fetchQuery(profileActivityQueries.reputationHistory(viewerId, {
          cursor,
          pageSize: 20,
        }));
        setItems((prev) => {
          const combined = cursor ? [...prev, ...res.items] : res.items;
          return [...new Map(combined.map((item) => [item.id, item])).values()];
        });
        setNextCursor(res.nextCursor);
        setHasMore(res.hasMore);
      } catch (err) {
        setErrorMsg(parseGrpcError(err, language).message);
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [language, viewerId]
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) {
        void loadHistory();
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, loadHistory]);

  return (
    <GlassSheet
      open={open}
      onClose={onClose}
      fullHeight
      title={isRTL ? 'تاریخچه امتیاز و اعتبار' : 'Reputation & XP History'}
    >
      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color="#ec4899" />
        </View>
      ) : errorMsg ? (
        <View style={styles.centerBox}>
          <Text style={[styles.emptyText, { color: '#ef4444' }]}>{errorMsg}</Text>
          <TouchableOpacity onPress={() => loadHistory()} style={styles.retryBtn}>
            <Text style={styles.retryText}>{isRTL ? 'تلاش مجدد' : 'Retry'}</Text>
          </TouchableOpacity>
        </View>
      ) : items.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            {isRTL ? 'هنوز رویدادی برای امتیاز شما ثبت نشده است.' : 'No reputation events recorded yet.'}
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {items.map((item) => {
            const labelObj = EVENT_LABELS[item.eventType];
            const title = labelObj ? labelObj[language] : `#${item.eventType}`;
            return (
              <GlassCard key={item.id} variant="thin" style={styles.rowCard}>
                <View style={[styles.rowTop, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                  <Text
                    style={[
                      styles.rowTitle,
                      { color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' },
                    ]}
                  >
                    {title}
                  </Text>
                  <View style={styles.deltas}>
                    {item.xpDelta !== 0 && (
                      <Text
                        style={[
                          styles.deltaPill,
                          { color: item.xpDelta > 0 ? '#10b981' : '#ef4444' },
                        ]}
                      >
                        {item.xpDelta > 0 ? `+${item.xpDelta}` : item.xpDelta} XP
                      </Text>
                    )}
                    {item.honorDelta !== 0 && (
                      <Text
                        style={[
                          styles.deltaPill,
                          { color: item.honorDelta > 0 ? '#3b82f6' : '#f59e0b' },
                        ]}
                      >
                        {item.honorDelta > 0 ? `+${item.honorDelta}` : item.honorDelta} Honor
                      </Text>
                    )}
                  </View>
                </View>

                {item.description ? (
                  <Text
                    style={[
                      styles.desc,
                      { color: colors.textSecondary, textAlign: isRTL ? 'right' : 'left' },
                    ]}
                  >
                    {item.description}
                  </Text>
                ) : null}
              </GlassCard>
            );
          })}

          {hasMore && nextCursor && (
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={isLoadingMore}
              onPress={() => loadHistory(nextCursor)}
              style={styles.retryBtn}
            >
              {isLoadingMore ? (
                <ActivityIndicator size="small" color="#ec4899" />
              ) : (
                <Text style={styles.retryText}>{isRTL ? 'نمایش موارد بیشتر' : 'Load more'}</Text>
              )}
            </TouchableOpacity>
          )}
        </View>
      )}
    </GlassSheet>
  );
}

const styles = StyleSheet.create({
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    gap: 10,
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
  },
  retryBtn: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(236, 72, 153, 0.14)',
  },
  retryText: {
    color: '#ec4899',
    fontSize: 12,
    fontWeight: '700',
  },
  list: {
    gap: 8,
    paddingBottom: 16,
  },
  rowCard: {
    borderRadius: 16,
    padding: 12,
    gap: 4,
  },
  rowTop: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  deltas: {
    flexDirection: 'row',
    gap: 8,
  },
  deltaPill: {
    fontSize: 11,
    fontWeight: '800',
  },
  desc: {
    fontSize: 11,
    lineHeight: 16,
  },
});
