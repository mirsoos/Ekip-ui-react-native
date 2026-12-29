import { timestampDate } from '@bufbuild/protobuf/wkt';
import { grpcClients } from '@/src/services/grpc';

export const AiContextMode = {
  GENERAL_COMPANION: 1,
  EKIP_DISCOVERY: 2,
  EKIP_CREATION_ASSIST: 3,
} as const;

export type AiContextModeValue = (typeof AiContextMode)[keyof typeof AiContextMode];

export interface AiConversationSummary {
  id: string;
  title?: string;
  contextMode: number;
  totalTokensUsed: number;
  lastActivityAtIso: string;
  createdAtIso: string;
}

export interface AiMessageItem {
  id: string;
  conversationId: string;
  sentByUser: boolean;
  content: string;
  tokensUsed: number;
  suggestedEkipIds: string[];
  createdAtIso: string;
}

export interface AiQuotaStatus {
  usedToday: number;
  dailyLimit: number;
  remainingToday: number;
  resetAtIso: string;
}

export const aiService = {
  async startConversation(params: {
    contextMode?: AiContextModeValue;
    title?: string;
  }): Promise<string> {
    const res = await grpcClients.ai.startAiConversation({
      contextMode: params.contextMode ?? AiContextMode.GENERAL_COMPANION,
      title: params.title,
    });
    return res.conversationId;
  },

  async renameConversation(conversationId: string, title: string): Promise<boolean> {
    const res = await grpcClients.ai.renameAiConversation({ conversationId, title });
    return res.success;
  },

  async deleteConversation(conversationId: string): Promise<boolean> {
    const res = await grpcClients.ai.deleteAiConversation({ conversationId });
    return res.success;
  },

  async sendMessage(params: {
    conversationId: string;
    idempotencyKey: string;
    content: string;
  }): Promise<{
    conversationId: string;
    userMessageId: string;
    assistantMessageId: string;
    replyContent: string;
    tokensUsed: number;
    suggestedEkipIds: string[];
    remainingDailyQuota: number;
    createdAtIso: string;
  }> {
    const res = await grpcClients.ai.sendAiMessage({
      conversationId: params.conversationId,
      idempotencyKey: params.idempotencyKey,
      content: params.content,
    });
    return {
      conversationId: res.conversationId,
      userMessageId: res.userMessageId,
      assistantMessageId: res.assistantMessageId,
      replyContent: res.replyContent,
      tokensUsed: res.tokensUsed,
      suggestedEkipIds: [...res.suggestedEkipIds],
      remainingDailyQuota: res.remainingDailyQuota,
      createdAtIso: res.createdAtUtc ? timestampDate(res.createdAtUtc).toISOString() : new Date().toISOString(),
    };
  },

  async getConversations(params?: {
    cursor?: string;
    pageSize?: number;
  }): Promise<{ items: AiConversationSummary[]; nextCursor?: string; hasMore: boolean }> {
    const res = await grpcClients.ai.getUserAiConversations({
      cursor: params?.cursor || undefined,
      pageSize: params?.pageSize ?? 20,
    });
    return {
      items: res.items.map((item) => ({
        id: item.id,
        title: item.title,
        contextMode: item.contextMode,
        totalTokensUsed: item.totalTokensUsed,
        lastActivityAtIso: item.lastActivityAtUtc
          ? timestampDate(item.lastActivityAtUtc).toISOString()
          : '',
        createdAtIso: item.createdAtUtc ? timestampDate(item.createdAtUtc).toISOString() : '',
      })),
      nextCursor: res.nextCursor,
      hasMore: res.hasMore,
    };
  },

  async getConversationMessages(params: {
    conversationId: string;
    cursor?: string;
    pageSize?: number;
  }): Promise<{ items: AiMessageItem[]; nextCursor?: string; hasMore: boolean }> {
    const res = await grpcClients.ai.getAiConversationMessages({
      conversationId: params.conversationId,
      cursor: params.cursor || undefined,
      pageSize: params.pageSize ?? 30,
    });
    return {
      items: res.items.map((item) => ({
        id: item.id,
        conversationId: item.conversationId,
        sentByUser: item.sentByUser,
        content: item.content,
        tokensUsed: item.tokensUsed,
        suggestedEkipIds: [...item.suggestedEkipIds],
        createdAtIso: item.createdAtUtc ? timestampDate(item.createdAtUtc).toISOString() : '',
      })),
      nextCursor: res.nextCursor,
      hasMore: res.hasMore,
    };
  },

  async getQuotaStatus(): Promise<AiQuotaStatus> {
    const res = await grpcClients.ai.getAiQuotaStatus({});
    return {
      usedToday: res.usedToday,
      dailyLimit: res.dailyLimit,
      remainingToday: res.remainingToday,
      resetAtIso: res.resetAtUtc ? timestampDate(res.resetAtUtc).toISOString() : '',
    };
  },
};
