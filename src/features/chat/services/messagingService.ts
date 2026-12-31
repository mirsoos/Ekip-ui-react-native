import { timestampDate } from '@bufbuild/protobuf/wkt';
import { createIdempotencyKey, grpcClients } from '@/src/services/grpc';
import { mediaService } from '@/src/services/media/mediaService';
import type {
  ChatMessageItemGrpcDto,
  ConversationListItemGrpcDto,
} from '@/src/services/grpc/generated/messaging_pb';
import type { Attachment, Author, Message, ReplyPreview } from '../types/chat.types';

export const MessageTypeCode = {
  TEXT: 1,
  IMAGE: 2,
  VIDEO: 3,
  VOICE: 4,
  AUDIO: 5,
  FILE: 6,
  LOCATION: 7,
  POLL: 8,
  SHARED_EKIP: 9,
  SYSTEM_EVENT: 10,
} as const;

export interface ConversationSummary {
  id: string;
  type: 'direct' | 'group';
  ekipId: string | null;
  title: string;
  avatarUrl: string | null;
  lastMessage: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  isMuted: boolean;
  themeAssetId: string | null;
}

function mapConversationType(code: number): 'direct' | 'group' {
  return code === 2 ? 'group' : 'direct';
}

function mapAttachmentType(mimeType: string): Attachment['type'] {
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'document';
}

async function mapMessageDto(dto: ChatMessageItemGrpcDto, currentUserId: string): Promise<Message> {
  const isMine = dto.isMine || (currentUserId !== '' && dto.senderId === currentUserId);
  const avatarUrl = await mediaService.resolveMediaUrl(dto.senderAvatarAssetId);
  const sender: Author = {
    id: dto.senderId,
    name: `${dto.senderFirstName} ${dto.senderLastName}`.trim() || dto.senderUsername,
    username: dto.senderUsername,
    avatarUrl,
    isOnline: false,
    isVerified: false,
  };

  const attachments: Attachment[] = [];
  if (dto.attachment) {
    const att = dto.attachment;
    const url = (await mediaService.resolveMediaUrl(att.assetId)) ?? att.assetId;
    attachments.push({
      id: att.assetId,
      type: mapAttachmentType(att.mimeType),
      url,
      fileName: att.fileName || undefined,
      mimeType: att.mimeType || undefined,
      fileSize: Number(att.fileSizeBytes) || undefined,
      duration: att.durationSeconds ?? undefined,
      width: att.width ?? undefined,
      height: att.height ?? undefined,
    });
  }
  if (dto.latitude !== undefined && dto.longitude !== undefined) {
    attachments.push({
      id: `${dto.id}_loc`,
      type: 'location',
      url: '',
      latitude: dto.latitude,
      longitude: dto.longitude,
    });
  }

  const createdAt = dto.createdAtUtc ? timestampDate(dto.createdAtUtc).getTime() : Date.now();

  const replyTo: ReplyPreview | null = dto.replyToMessageId
    ? {
      id: dto.replyToMessageId,
      senderId: '',
      senderName: '',
      text: '',
    }
    : null;

  return {
    id: dto.id,
    conversationId: dto.conversationId,
    senderId: dto.senderId,
    sender,
    text: dto.contentText ?? '',
    status: isMine ? 'SENT' : 'DELIVERED',
    createdAt,
    updatedAt: createdAt,
    attachments: attachments.length > 0 ? attachments : undefined,
    replyTo,
    reactions: {},
    isPinned: dto.isPinned,
    isEdited: dto.isEdited,
  };
}

export const messagingService = {
  async getConversations(params?: {
    cursor?: string;
    pageSize?: number;
  }): Promise<{ items: ConversationSummary[]; nextCursor?: string; hasMore: boolean }> {
    const res = await grpcClients.messaging.getConversations({
      cursor: params?.cursor || undefined,
      pageSize: params?.pageSize ?? 20,
    });

    const items = await Promise.all(
      res.items.map(async (dto: ConversationListItemGrpcDto) => {
        const avatarUrl = await mediaService.resolveMediaUrl(dto.avatarAssetId);
        return {
          id: dto.id,
          type: mapConversationType(dto.conversationType),
          ekipId: dto.ekipId ?? null,
          title: dto.displayName || '',
          avatarUrl,
          lastMessage: dto.lastMessagePreview ?? null,
          lastMessageAt: dto.lastMessageAtUtc
            ? timestampDate(dto.lastMessageAtUtc).toISOString()
            : dto.lastActivityAtUtc
              ? timestampDate(dto.lastActivityAtUtc).toISOString()
              : null,
          unreadCount: dto.unreadCount,
          isMuted: dto.isMuted,
          themeAssetId: dto.themeAssetId ?? null,
        };
      })
    );

    return { items, nextCursor: res.nextCursor, hasMore: res.hasMore };
  },

  async getConversationMessages(params: {
    conversationId: string;
    cursor?: string;
    pageSize?: number;
    currentUserId: string;
  }): Promise<{ items: Message[]; nextCursor?: string; hasMore: boolean }> {
    const res = await grpcClients.messaging.getConversationMessages({
      conversationId: params.conversationId,
      cursor: params.cursor || undefined,
      pageSize: params.pageSize ?? 30,
    });

    const items = await Promise.all(
      res.items.map((dto) => mapMessageDto(dto, params.currentUserId))
    );

    return { items, nextCursor: res.nextCursor, hasMore: res.hasMore };
  },

  async startDirectConversation(targetUserId: string): Promise<string> {
    const res = await grpcClients.messaging.startDirectConversation({ targetUserId });
    return res.conversationId;
  },

  async setConversationTheme(params: {
    conversationId: string;
    themeAssetId?: string | null;
  }): Promise<boolean> {
    const response = await grpcClients.messaging.setConversationTheme({
      conversationId: params.conversationId,
      themeAssetId: params.themeAssetId ?? undefined,
      clearTheme: params.themeAssetId === null,
    });
    return response.success;
  },

  async sendMessage(params: {
    conversationId: string;
    type: number;
    contentText?: string;
    attachment?: {
      assetId: string;
      fileName: string;
      mimeType: string;
      fileSizeBytes: bigint;
      durationSeconds?: number;
      width?: number;
      height?: number;
    };
    location?: { latitude: number; longitude: number };
    referencedEntityId?: string;
    replyToMessageId?: string;
  }): Promise<string> {
    const res = await grpcClients.messaging.sendMessage({
      idempotencyKey: createIdempotencyKey(),
      conversationId: params.conversationId,
      type: params.type,
      contentText: params.contentText,
      attachment: params.attachment,
      location: params.location,
      referencedEntityId: params.referencedEntityId,
      replyToMessageId: params.replyToMessageId,
    });
    return res.messageId;
  },

  async markAsRead(params: { conversationId: string; lastReadMessageId: string }): Promise<boolean> {
    const res = await grpcClients.messaging.markAsRead({
      conversationId: params.conversationId,
      lastReadMessageId: params.lastReadMessageId,
    });
    return res.success;
  },

  async editMessage(params: { messageId: string; newContentText: string }): Promise<boolean> {
    const res = await grpcClients.messaging.editChatMessage({
      messageId: params.messageId,
      newContentText: params.newContentText,
    });
    return res.success;
  },

  async deleteMessage(messageId: string): Promise<boolean> {
    const res = await grpcClients.messaging.deleteChatMessage({ messageId });
    return res.success;
  },
};
