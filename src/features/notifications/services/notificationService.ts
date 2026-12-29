import { timestampDate } from '@bufbuild/protobuf/wkt';
import { grpcClients } from '@/src/services/grpc';
import type { NotificationItemGrpcDto } from '@/src/services/grpc/generated/notification_pb';
import type { Notification } from '@/src/types/database';

// Backend NotificationType enum integer mapping (Ekip.Domain.Enums.Notification.NotificationType)
export const NotificationTypeCode = {
  CompanionInviteReceived: 1,
  CompanionInviteResponded: 2,
  NewEkipApplicationReceived: 3,
  EkipApplicationApproved: 4,
  EkipApplicationRejected: 5,
  WaitlistPromoted: 6,
  QuorumPollStarted: 7,
  EkipCanceled: 8,
  EkipUpcomingReminder: 9,
  PostEkipReviewReminder: 10,
  FollowRequestReceived: 11,
  FollowRequestAccepted: 12,
  NewProfileReviewReceived: 13,
  AiEkipRecommendation: 14,
  CityTrendingAlert: 15,
  SubscriptionExpiringSoon: 16,
  PromoCodeGiftReceived: 17,
  SupportTicketReplied: 18,
  AbuseReportStatusUpdated: 19,
  SystemBroadcast: 20,
  NewDeviceLogin: 21,
  SecurityAlert: 22,
  PaymentSucceeded: 23,
  PaymentRefunded: 24,
  MediaModerationApproved: 25,
  MediaModerationRejected: 26,
  FaceVerificationApproved: 27,
  FaceVerificationRejected: 28,
  FaceVerificationRevoked: 29,
} as const;

interface UiTypeConfig {
  type: Notification['type'];
  icon: string;
}

function mapNotificationType(code: number): UiTypeConfig {
  switch (code) {
    case NotificationTypeCode.CompanionInviteReceived:
      return { type: 'group_request', icon: 'UserPlus' };
    case NotificationTypeCode.CompanionInviteResponded:
      return { type: 'group_request', icon: 'CheckCircle2' };
    case NotificationTypeCode.NewEkipApplicationReceived:
      return { type: 'group_request', icon: 'Users' };
    case NotificationTypeCode.EkipApplicationApproved:
      return { type: 'group_request', icon: 'CheckCircle2' };
    case NotificationTypeCode.EkipApplicationRejected:
      return { type: 'group_request', icon: 'XCircle' };
    case NotificationTypeCode.WaitlistPromoted:
      return { type: 'group_request', icon: 'Users' };
    case NotificationTypeCode.QuorumPollStarted:
      return { type: 'group_request', icon: 'Vote' };
    case NotificationTypeCode.EkipCanceled:
      return { type: 'group_request', icon: 'AlertCircle' };
    case NotificationTypeCode.EkipUpcomingReminder:
      return { type: 'group_request', icon: 'Clock' };
    case NotificationTypeCode.PostEkipReviewReminder:
      return { type: 'group_request', icon: 'Star' };
    case NotificationTypeCode.FollowRequestReceived:
    case NotificationTypeCode.FollowRequestAccepted:
      return { type: 'friend_request', icon: 'UserPlus' };
    case NotificationTypeCode.NewProfileReviewReceived:
      return { type: 'system', icon: 'Star' };
    case NotificationTypeCode.AiEkipRecommendation:
      return { type: 'system', icon: 'Sparkles' };
    case NotificationTypeCode.CityTrendingAlert:
      return { type: 'system', icon: 'TrendingUp' };
    case NotificationTypeCode.SubscriptionExpiringSoon:
      return { type: 'subscription', icon: 'ShieldCheck' };
    case NotificationTypeCode.PromoCodeGiftReceived:
      return { type: 'discount', icon: 'Tag' };
    case NotificationTypeCode.SupportTicketReplied:
      return { type: 'ticket', icon: 'LifeBuoy' };
    case NotificationTypeCode.AbuseReportStatusUpdated:
      return { type: 'report', icon: 'ShieldAlert' };
    case NotificationTypeCode.NewDeviceLogin:
    case NotificationTypeCode.SecurityAlert:
      return { type: 'admin', icon: 'Shield' };
    case NotificationTypeCode.PaymentSucceeded:
    case NotificationTypeCode.PaymentRefunded:
      return { type: 'subscription', icon: 'Wallet' };
    case NotificationTypeCode.MediaModerationApproved:
      return { type: 'admin', icon: 'CheckCircle2' };
    case NotificationTypeCode.MediaModerationRejected:
      return { type: 'admin', icon: 'XCircle' };
    case NotificationTypeCode.FaceVerificationApproved:
      return { type: 'achievement', icon: 'ShieldCheck' };
    case NotificationTypeCode.FaceVerificationRejected:
    case NotificationTypeCode.FaceVerificationRevoked:
      return { type: 'admin', icon: 'ShieldAlert' };
    case NotificationTypeCode.SystemBroadcast:
    default:
      return { type: 'system', icon: 'Bell' };
  }
}

export function mapNotificationDto(dto: NotificationItemGrpcDto): Notification {
  const { type, icon } = mapNotificationType(dto.type);
  return {
    id: dto.id,
    user_id: dto.recipientId,
    type,
    title: dto.title,
    body: dto.body,
    icon,
    is_read: dto.isRead,
    created_at: dto.createdAtUtc ? timestampDate(dto.createdAtUtc).toISOString() : new Date().toISOString(),
  };
}

export interface RealtimeNotificationPayload {
  id: string;
  type: number;
  title: string;
  body: string;
  actorId?: string | null;
  referenceEntityId?: string | null;
  deepLink?: string | null;
  createdAtUtc: string;
}

export function mapRealtimeNotification(payload: RealtimeNotificationPayload, userId: string): Notification {
  const { type, icon } = mapNotificationType(payload.type);
  const parsedDate = Date.parse(payload.createdAtUtc);
  return {
    id: payload.id,
    user_id: userId,
    type,
    title: payload.title,
    body: payload.body,
    icon,
    is_read: false,
    created_at: Number.isNaN(parsedDate) ? new Date().toISOString() : new Date(parsedDate).toISOString(),
  };
}

export const notificationService = {
  async getNotifications(params?: {
    unreadOnly?: boolean;
    cursor?: string;
    pageSize?: number;
  }): Promise<{ items: Notification[]; nextCursor?: string; hasMore: boolean }> {
    const res = await grpcClients.notification.getUserNotifications({
      unreadOnly: params?.unreadOnly ?? false,
      cursor: params?.cursor || undefined,
      pageSize: params?.pageSize ?? 20,
    });
    return {
      items: res.items.map(mapNotificationDto),
      nextCursor: res.nextCursor,
      hasMore: res.hasMore,
    };
  },

  async getUnreadCount(): Promise<number> {
    const res = await grpcClients.notification.getUnreadNotificationsCount({});
    return res.unreadCount;
  },

  async markAsRead(notificationId: string): Promise<boolean> {
    const res = await grpcClients.notification.markNotificationAsRead({ notificationId });
    return res.success;
  },

  async markAllAsRead(): Promise<number> {
    const res = await grpcClients.notification.markAllNotificationsAsRead({});
    return res.markedCount;
  },
};
