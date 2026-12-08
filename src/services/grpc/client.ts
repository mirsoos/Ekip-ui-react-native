import { createClient, type Client } from '@connectrpc/connect';
import { createGrpcWebTransport } from '@connectrpc/connect-web';
import type { DescService } from '@bufbuild/protobuf';
import { API_BASE_URL, DEFAULT_GRPC_TIMEOUT_MS } from './config';
import { createAuthInterceptor } from './authInterceptor';
import { authTokensResponseToSession, sessionStorage, type AuthSession } from './sessionStorage';

import { AdminGrpc } from './generated/admin_pb';
import { AiGrpc } from './generated/ai_pb';
import { BillingGrpc } from './generated/billing_pb';
import { BookmarkGrpc } from './generated/bookmark_pb';
import { ConfigurationGrpc } from './generated/Configuration_pb';
import { EkipApplicationGrpc } from './generated/ekip_application_pb';
import { EkipGrpc } from './generated/ekip_pb';
import { GamificationGrpc } from './generated/Gamification_pb';
import { LocationGrpc } from './generated/location_pb';
import { MediaGrpc } from './generated/media_pb';
import { MessagingGrpc } from './generated/messaging_pb';
import { ModerationGrpc } from './generated/moderation_pb';
import { NotificationGrpc } from './generated/notification_pb';
import { ProfileReviewGrpc } from './generated/profile_review_pb';
import { PromoCodeGrpc } from './generated/promo_code_pb';
import { SupportGrpc } from './generated/support_pb';
import { TrendGrpc } from './generated/trend_pb';
import { UserGrpc } from './generated/User_pb';
import { UserRelationGrpc } from './generated/user_relation_pb';

export interface AuthLifecycleHandlers {
  onSessionRefreshed?: (session: AuthSession) => void;
  onUnauthorized?: () => void;
}

let lifecycleHandlers: AuthLifecycleHandlers = {};

export function setAuthLifecycleHandlers(handlers: AuthLifecycleHandlers): void {
  lifecycleHandlers = handlers;
}

export const publicTransport = createGrpcWebTransport({
  baseUrl: API_BASE_URL,
  useBinaryFormat: true,
  defaultTimeoutMs: DEFAULT_GRPC_TIMEOUT_MS,
});

const refreshUserClient = createClient(UserGrpc, publicTransport);

const authInterceptor = createAuthInterceptor({
  getSession: () => sessionStorage.getCachedSession(),
  refreshSession: async (refreshToken) => {
    const response = await refreshUserClient.refreshToken({ refreshToken });
    return authTokensResponseToSession(response);
  },
  saveSession: (session) => sessionStorage.saveSession(session),
  clearSession: () => sessionStorage.clearSession(),
  onSessionRefreshed: (session) => lifecycleHandlers.onSessionRefreshed?.(session),
  onUnauthorized: () => lifecycleHandlers.onUnauthorized?.(),
});

export const authenticatedTransport = createGrpcWebTransport({
  baseUrl: API_BASE_URL,
  useBinaryFormat: true,
  defaultTimeoutMs: DEFAULT_GRPC_TIMEOUT_MS,
  interceptors: [authInterceptor],
});

export function createServiceClient<T extends DescService>(
  service: T,
  options?: { authenticated?: boolean }
): Client<T> {
  const transport = options?.authenticated === false ? publicTransport : authenticatedTransport;
  return createClient(service, transport);
}

export const grpcClients = {
  user: createServiceClient(UserGrpc),
  userRelation: createServiceClient(UserRelationGrpc),
  ekip: createServiceClient(EkipGrpc),
  ekipApplication: createServiceClient(EkipApplicationGrpc),
  bookmark: createServiceClient(BookmarkGrpc),
  messaging: createServiceClient(MessagingGrpc),
  ai: createServiceClient(AiGrpc),
  notification: createServiceClient(NotificationGrpc),
  gamification: createServiceClient(GamificationGrpc),
  profileReview: createServiceClient(ProfileReviewGrpc),
  support: createServiceClient(SupportGrpc),
  moderation: createServiceClient(ModerationGrpc),
  promoCode: createServiceClient(PromoCodeGrpc),
  location: createServiceClient(LocationGrpc),
  billing: createServiceClient(BillingGrpc),
  configuration: createServiceClient(ConfigurationGrpc),
  trend: createServiceClient(TrendGrpc),
  media: createServiceClient(MediaGrpc),
  admin: createServiceClient(AdminGrpc),
};
