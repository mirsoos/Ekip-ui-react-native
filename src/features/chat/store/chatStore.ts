import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { messagingService, MessageTypeCode } from '../services/messagingService';
import { mediaService, MediaUsageContext } from '@/src/services/media/mediaService';
import { parseGrpcError } from '@/src/services/grpc';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import {
  acquireMessageMutationLock,
  cacheSentMessage,
  captureCachedMessage,
  fetchConversationMessagePage,
  patchConversationMessagePages,
  releaseMessageMutationLock,
  removeMessageFromPages,
  restoreCachedMessage,
  serializeConversationSend,
} from '../services/messageQueries';
import {
  captureConversationUnreadCount,
  invalidateConversationSummaryAndList,
  markConversationReadInCache,
  patchConversationPreview,
  restoreConversationUnreadCount,
  rememberSentMessageId,
} from '../services/conversationQueries';
import type {
  ChatState,
  Message,
  MessageStatus,
  Attachment,
  Author,
  ReplyPreview,
  OutboxQueueItem,
  TypingAction,
  UserTypingState,
  SendMessageOptions,
  PollData,
  ConversationMeta,
  JumpToMessageRequest,
} from '../types/chat.types';

// Default current user profile for optimistic message authorship
export const CURRENT_USER: Author = {
  id: 'me',
  name: 'Me',
  username: 'current_user',
  avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
  isOnline: true,
  isVerified: true,
};

let audioInterval: ReturnType<typeof setInterval> | null = null;
let isProcessingOutbox = false;
let chatSessionVersion = 0;
const activeTimeouts = new Set<ReturnType<typeof setTimeout>>();
const conversationTimeouts = new Map<string, Set<ReturnType<typeof setTimeout>>>();

export const clearAudioInterval = () => {
  if (audioInterval) {
    clearInterval(audioInterval);
    audioInterval = null;
  }
};

export const registerTimeout = (fn: () => void, delayMs: number): ReturnType<typeof setTimeout> => {
  let timer: ReturnType<typeof setTimeout>;
  timer = setTimeout(() => {
    activeTimeouts.delete(timer);
    fn();
  }, delayMs);
  activeTimeouts.add(timer);
  return timer;
};

export const registerConversationTimeout = (
  conversationId: string,
  fn: () => void,
  delayMs: number
): ReturnType<typeof setTimeout> => {
  let timer: ReturnType<typeof setTimeout>;
  timer = setTimeout(() => {
    activeTimeouts.delete(timer);
    const set = conversationTimeouts.get(conversationId);
    if (set) {
      set.delete(timer);
      if (set.size === 0) conversationTimeouts.delete(conversationId);
    }
    fn();
  }, delayMs);
  activeTimeouts.add(timer);
  if (!conversationTimeouts.has(conversationId)) {
    conversationTimeouts.set(conversationId, new Set());
  }
  conversationTimeouts.get(conversationId)!.add(timer);
  return timer;
};

export const clearActiveTimeouts = () => {
  activeTimeouts.forEach((timer) => clearTimeout(timer));
  activeTimeouts.clear();
  conversationTimeouts.clear();
};

export const clearConversationTimeouts = (conversationId: string) => {
  const set = conversationTimeouts.get(conversationId);
  if (set) {
    set.forEach((t) => {
      clearTimeout(t);
      activeTimeouts.delete(t);
    });
    conversationTimeouts.delete(conversationId);
  }
};

export const useChatStore = create<ChatState>((set, get) => ({
  currentUser: CURRENT_USER,
  messages: {},
  conversationMessageIds: {},
  activeConversationId: null,
  replyingTo: null,
  editingMessage: null,
  selectedMessage: null,
  isActionSheetOpen: false,
  isAttachmentPickerOpen: false,
  isChatInfoOpen: false,
  isSelectionMode: false,
  selectedMessageIds: [],
  pinnedMessageIds: {},
  activePinnedIndex: {},
  conversationMeta: {},
  clearedConversations: {},
  jumpToMessageRequest: null,
  customBackgroundUri: null,
  setCustomBackgroundUri: (uri: string | null) => set({ customBackgroundUri: uri }),
  isLoadingHistory: {},
  hasMoreHistory: {},
  isLoadingNewer: {},
  hasMoreNewer: {},
  historyCursorMap: {},
  loadedConversations: {},
  typingUsers: {},
  userTypingStates: {},

  // Atomized Audio Playback Engine
  activeAudioMessageId: null,
  audioPlaybackProgress: 0,
  audioPlaybackSpeed: 1.0,

  // Targeted Quote-Jumping & Flash Highlight
  highlightedMessageId: null,

  // Search Engine
  isSearchBarOpen: false,
  setSearchBarOpen: (isOpen: boolean) => {
    set({ isSearchBarOpen: isOpen });
    if (!isOpen) {
      get().clearSearch();
    }
  },
  searchState: {
    query: '',
    isActive: false,
    matchingMessageIds: [],
    currentIndex: -1,
  },

  // Offline Outbox Engine
  isOnline: true,
  outboxQueue: [],

  resetChatSession: () => {
    chatSessionVersion++;
    clearAudioInterval();
    clearActiveTimeouts();
    set({
      currentUser: CURRENT_USER,
      messages: {},
      conversationMessageIds: {},
      activeConversationId: null,
      replyingTo: null,
      editingMessage: null,
      selectedMessage: null,
      selectedMessageIds: [],
      isSelectionMode: false,
      pinnedMessageIds: {},
      activePinnedIndex: {},
      conversationMeta: {},
      clearedConversations: {},
      jumpToMessageRequest: null,
      isLoadingHistory: {},
      hasMoreHistory: {},
      isLoadingNewer: {},
      hasMoreNewer: {},
      historyCursorMap: {},
      loadedConversations: {},
      typingUsers: {},
      userTypingStates: {},
      activeAudioMessageId: null,
      audioPlaybackProgress: 0,
      outboxQueue: [],
      isActionSheetOpen: false,
      isAttachmentPickerOpen: false,
      isChatInfoOpen: false,
      highlightedMessageId: null,
      isSearchBarOpen: false,
      searchState: { query: '', isActive: false, matchingMessageIds: [], currentIndex: -1 },
    });
  },

  setCurrentUser: (user: Author) => {
    set({ currentUser: user });
  },

  playAudio: (messageId: string, duration: number = 15) => {
    clearAudioInterval();
    const currentProgress =
      get().activeAudioMessageId === messageId ? get().audioPlaybackProgress : 0;
    set({ activeAudioMessageId: messageId, audioPlaybackProgress: currentProgress });

    const speed = get().audioPlaybackSpeed || 1.0;
    const intervalMs = 100;
    const totalSteps = Math.max(10, Math.round((duration * 1000) / (intervalMs * speed)));
    let currentStep = Math.round(currentProgress * totalSteps);

    audioInterval = setInterval(() => {
      currentStep++;
      const progress = Math.min(1, currentStep / totalSteps);
      if (progress >= 1) {
        clearAudioInterval();
        set({ activeAudioMessageId: null, audioPlaybackProgress: 0 });
      } else {
        set({ audioPlaybackProgress: progress });
      }
    }, intervalMs);
  },

  pauseAudio: (messageId: string) => {
    if (get().activeAudioMessageId === messageId) {
      clearAudioInterval();
      set({ activeAudioMessageId: null });
    }
  },

  stopAudio: () => {
    clearAudioInterval();
    set({ activeAudioMessageId: null, audioPlaybackProgress: 0 });
  },

  seekAudio: (messageId: string, progress: number) => {
    const clamped = Math.max(0, Math.min(1, progress));
    const isCurrentActive = get().activeAudioMessageId === messageId;
    if (isCurrentActive) {
      clearAudioInterval();
      set({ audioPlaybackProgress: clamped });
      const msg = get().messages[messageId];
      const duration = msg?.attachments?.[0]?.duration || 15;
      const speed = get().audioPlaybackSpeed || 1.0;
      const intervalMs = 100;
      const totalSteps = Math.max(10, Math.round((duration * 1000) / (intervalMs * speed)));
      let currentStep = Math.round(clamped * totalSteps);
      audioInterval = setInterval(() => {
        currentStep++;
        const p = Math.min(1, currentStep / totalSteps);
        if (p >= 1) {
          clearAudioInterval();
          set({ activeAudioMessageId: null, audioPlaybackProgress: 0 });
        } else {
          set({ audioPlaybackProgress: p });
        }
      }, intervalMs);
    } else {
      set({ activeAudioMessageId: messageId, audioPlaybackProgress: clamped });
    }
  },

  setAudioPlaybackSpeed: (speed: number) => {
    set({ audioPlaybackSpeed: speed });
    const activeId = get().activeAudioMessageId;
    if (activeId && audioInterval) {
      const msg = get().messages[activeId];
      const duration = msg?.attachments?.[0]?.duration || 15;
      const progress = get().audioPlaybackProgress;
      clearAudioInterval();
      const intervalMs = 100;
      const totalSteps = Math.max(10, Math.round((duration * 1000) / (intervalMs * speed)));
      let currentStep = Math.round(progress * totalSteps);
      audioInterval = setInterval(() => {
        currentStep++;
        const p = Math.min(1, currentStep / totalSteps);
        if (p >= 1) {
          clearAudioInterval();
          set({ activeAudioMessageId: null, audioPlaybackProgress: 0 });
        } else {
          set({ audioPlaybackProgress: p });
        }
      }, intervalMs);
    }
  },

  setHighlightedMessageId: (messageId: string | null) => {
    set({ highlightedMessageId: messageId });
  },

  requestJumpToMessage: (conversationId: string, messageId: string) => {
    set({
      jumpToMessageRequest: {
        conversationId,
        messageId,
        nonce: Date.now(),
      },
      highlightedMessageId: messageId,
    });
  },

  clearJumpRequest: () => {
    set({ jumpToMessageRequest: null });
  },

  setSearchQuery: (query: string, conversationId: string) => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      set({
        highlightedMessageId: null,
        searchState: {
          query: '',
          isActive: false,
          matchingMessageIds: [],
          currentIndex: -1,
        },
      });
      return;
    }

    const ids = get().conversationMessageIds[conversationId] || [];
    const messages = get().messages;
    const matches: string[] = [];

    ids.forEach((id) => {
      const msg = messages[id];
      if (msg && msg.text && msg.text.toLowerCase().includes(trimmed)) {
        matches.push(id);
      }
    });

    const currentIndex = matches.length > 0 ? 0 : -1;
    set({
      searchState: {
        query,
        isActive: true,
        matchingMessageIds: matches,
        currentIndex,
      },
      highlightedMessageId: matches.length > 0 ? matches[0] : null,
    });
  },

  goToSearchMatch: (direction: 'next' | 'prev') => {
    const { matchingMessageIds, currentIndex } = get().searchState;
    if (matchingMessageIds.length === 0) return;

    let newIndex = currentIndex;
    if (direction === 'next') {
      newIndex = (currentIndex + 1) % matchingMessageIds.length;
    } else {
      newIndex = (currentIndex - 1 + matchingMessageIds.length) % matchingMessageIds.length;
    }

    const targetId = matchingMessageIds[newIndex];
    set((state) => ({
      searchState: {
        ...state.searchState,
        currentIndex: newIndex,
      },
      highlightedMessageId: targetId,
    }));
  },

  clearSearch: () => {
    set({
      isSearchBarOpen: false,
      searchState: {
        query: '',
        isActive: false,
        matchingMessageIds: [],
        currentIndex: -1,
      },
      highlightedMessageId: null,
    });
  },

  setIsOnline: (online: boolean) => {
    set({ isOnline: online });
    if (online) {
      get().processOutboxQueue();
    }
  },

  enqueueOutboxMessage: (
    conversationId: string,
    text: string,
    attachments?: Attachment[],
    replyTo?: Message | null,
    author?: Author,
    options?: SendMessageOptions
  ): string => {
    const tempId = `temp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = Date.now();
    const activeAuthor = author || get().currentUser || CURRENT_USER;

    const replyPreview: ReplyPreview | null = replyTo
      ? {
          id: replyTo.id,
          senderId: replyTo.senderId,
          senderName: replyTo.sender?.name || 'User',
          text: replyTo.text,
          mediaUrl: replyTo.attachments?.[0]?.url || null,
          type: replyTo.attachments?.[0]?.type || 'text',
        }
      : null;

    const optimisticMessage: Message = {
      id: tempId,
      tempId,
      conversationId,
      senderId: activeAuthor.id,
      sender: activeAuthor,
      text: text.trim(),
      status: 'QUEUED',
      createdAt: now,
      updatedAt: now,
      attachments: attachments && attachments.length > 0 ? attachments : undefined,
      replyTo: replyPreview,
      forwardedFrom: options?.forwardedFrom ?? null,
      poll: options?.poll ?? null,
      isSilent: options?.isSilent ?? false,
      reactions: {},
      isOptimistic: true,
      error: null,
    };

    const queueItem: OutboxQueueItem = {
      id: tempId,
      conversationId,
      text: text.trim(),
      attachments,
      replyTo,
      author: activeAuthor,
      createdAt: now,
      attempts: 0,
      nextRetryAt: now,
      forwardedFrom: options?.forwardedFrom ?? null,
      poll: options?.poll ?? null,
      isSilent: options?.isSilent ?? false,
    };

    set((state) => {
      const prevIds = state.conversationMessageIds[conversationId] || [];
      return {
        messages: {
          ...state.messages,
          [tempId]: optimisticMessage,
        },
        conversationMessageIds: {
          ...state.conversationMessageIds,
          [conversationId]: [tempId, ...prevIds],
        },
        outboxQueue: [...state.outboxQueue, queueItem],
        replyingTo: null,
      };
    });

    if (get().isOnline) {
      get().processOutboxQueue();
    }

    return tempId;
  },

  processOutboxQueue: async (): Promise<void> => {
    if (!get().isOnline || isProcessingOutbox) return;
    const requestSessionVersion = chatSessionVersion;
    isProcessingOutbox = true;

    try {
      while (get().isOnline && get().outboxQueue.length > 0) {
        const item = get().outboxQueue[0];
        if (!item) break;

        // Transition from QUEUED to SENDING
        set((state) => {
          const msg = state.messages[item.id];
          if (!msg) return state;
          return {
            messages: {
              ...state.messages,
              [item.id]: { ...msg, status: 'SENDING', updatedAt: Date.now() },
            },
          };
        });

        // Exponential backoff delay based on previous attempts
        const backoffDelay = Math.min(800, 100 * Math.pow(1.5, item.attempts));
        await new Promise((r) => setTimeout(r, backoffDelay));
        if (requestSessionVersion !== chatSessionVersion) break;

        // Re-check network connectivity after delay
        if (!get().isOnline) {
          // If went offline during wait, revert back to QUEUED safely
          set((state) => {
            const msg = state.messages[item.id];
            if (!msg) return state;
            return {
              messages: {
                ...state.messages,
                [item.id]: { ...msg, status: 'QUEUED', updatedAt: Date.now() },
              },
            };
          });
          break;
        }

        const serverId = `srv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        set((state) => {
          const msg = state.messages[item.id];
          if (!msg) return state;

          const updatedIds = (state.conversationMessageIds[item.conversationId] || []).map((id) =>
            id === item.id ? serverId : id
          );

          const newMessages = { ...state.messages };
          delete newMessages[item.id];
          newMessages[serverId] = {
            ...msg,
            id: serverId,
            tempId: item.id,
            status: 'SENT',
            isOptimistic: false,
            updatedAt: Date.now(),
          };

          const updatedQueue = state.outboxQueue.filter((q) => q.id !== item.id);

          return {
            messages: newMessages,
            conversationMessageIds: {
              ...state.conversationMessageIds,
              [item.conversationId]: updatedIds,
            },
            outboxQueue: updatedQueue,
          };
        });

        // Schedule DELIVERED and READ transitions
        registerConversationTimeout(item.conversationId, () => {
          set((state) => {
            const msg = state.messages[serverId];
            if (!msg || msg.status === 'FAILED') return state;
            return {
              messages: {
                ...state.messages,
                [serverId]: { ...msg, status: 'DELIVERED', updatedAt: Date.now() },
              },
            };
          });
        }, 400);

        registerConversationTimeout(item.conversationId, () => {
          set((state) => {
            const msg = state.messages[serverId];
            if (!msg || msg.status === 'FAILED') return state;
            return {
              messages: {
                ...state.messages,
                [serverId]: { ...msg, status: 'READ', updatedAt: Date.now() },
              },
            };
          });
        }, 1000);
      }
    } finally {
      isProcessingOutbox = false;
    }
  },

  setActiveConversation: (conversationId: string | null) => {
    set(state => {
      const previous = state.activeConversationId;
      const ids = previous ? state.conversationMessageIds[previous] : undefined;
      if (!previous || previous === conversationId || !ids?.length || state.isLoadingHistory[previous]) {
        return { activeConversationId: conversationId };
      }
      // Release reloadable history. Keep pending sends, local content and pins.
      const messages = { ...state.messages };
      const retained = ids.filter((id,index) => {
        const msg = messages[id];
        if (!msg) return false;
        if ((index < 12 && !msg.attachments?.length) || msg.isOptimistic || msg.isPinned || msg.poll || Object.keys(msg.reactions ?? {}).length || ['QUEUED', 'SENDING', 'FAILED'].includes(msg.status)) return true;
        delete messages[id];
        return false;
      });
      return {
        activeConversationId: conversationId, messages,
        conversationMessageIds: { ...state.conversationMessageIds, [previous]: retained },
        loadedConversations: { ...state.loadedConversations, [previous]: false },
        historyCursorMap: { ...state.historyCursorMap, [previous]: undefined },
      };
    });
  },

  setReplyingTo: (message: Message | null) => {
    set({ replyingTo: message });
  },

  setSelectedMessage: (message: Message | null) => {
    set({ selectedMessage: message });
  },

  setActionSheetOpen: (isOpen: boolean) => {
    set({ isActionSheetOpen: isOpen });
    if (!isOpen) {
      set({ selectedMessage: null });
    }
  },

  setAttachmentPickerOpen: (isOpen: boolean) => {
    set({ isAttachmentPickerOpen: isOpen });
  },

  updateMessageStatus: (messageId: string, status: MessageStatus) => {
    set((state) => {
      const existing = state.messages[messageId];
      if (!existing) return state;
      return {
        messages: {
          ...state.messages,
          [messageId]: {
            ...existing,
            status,
            updatedAt: Date.now(),
          },
        },
      };
    });
  },

  sendMessage: async (
    conversationId: string,
    text: string,
    attachments?: Attachment[],
    replyTo?: Message | null,
    author?: Author,
    options?: SendMessageOptions
  ): Promise<string> => {
    const requestSessionVersion = chatSessionVersion;
    if (!get().isOnline && !options?.poll) {
      return get().enqueueOutboxMessage(conversationId, text, attachments, replyTo, author, options);
    }

    const tempId = `temp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = Date.now();
    const activeAuthor = author || get().currentUser || CURRENT_USER;
    const sendUserId = sessionStorage.getCachedSession()?.userId || activeAuthor.id;

    const replyPreview: ReplyPreview | null = replyTo
      ? {
          id: replyTo.id,
          senderId: replyTo.senderId,
          senderName: replyTo.sender?.name || 'User',
          text: replyTo.text,
          mediaUrl: replyTo.attachments?.[0]?.url || null,
          type: replyTo.attachments?.[0]?.type || 'text',
        }
      : null;

    const optimisticMessage: Message = {
      id: tempId,
      tempId,
      conversationId,
      senderId: activeAuthor.id,
      sender: activeAuthor,
      text: text.trim(),
      status: 'SENDING',
      createdAt: now,
      updatedAt: now,
      attachments: attachments && attachments.length > 0 ? attachments : undefined,
      replyTo: replyPreview,
      forwardedFrom: options?.forwardedFrom ?? null,
      poll: options?.poll ?? null,
      isSilent: options?.isSilent ?? false,
      reactions: {},
      isOptimistic: true,
      error: null,
    };

    // Atomic optimistic insertion at the beginning of the inverted list
    set((state) => {
      const prevIds = state.conversationMessageIds[conversationId] || [];
      return {
        messages: {
          ...state.messages,
          [tempId]: optimisticMessage,
        },
        conversationMessageIds: {
          ...state.conversationMessageIds,
          [conversationId]: [tempId, ...prevIds],
        },
        replyingTo: null, // Clear reply after sending
      };
    });

    if (options?.poll) {
      // Poll votes live in this session until the backend supports polls.
      set(state => ({messages: {...state.messages, [tempId]: {
        ...optimisticMessage, status: 'SENT', isOptimistic: false, metadata: { localPoll: true },
      }}}));
      return tempId;
    }

    // Dispatch through the backend gRPC messaging API and reflect the server result.
    void serializeConversationSend(sendUserId, conversationId, async () => {
      try {
        // Upload any non-location attachments first to obtain backend media asset IDs.
        let uploadedAttachment:
          | {
              assetId: string;
              fileName: string;
              mimeType: string;
              fileSizeBytes: bigint;
              durationSeconds?: number;
              width?: number;
              height?: number;
            }
          | undefined;
        const firstAttachment = attachments?.find((a) => a.type !== 'location');
        if (firstAttachment?.url) {
          const uploaded = await mediaService.uploadMedia({
            uri: firstAttachment.url,
            usageContext: MediaUsageContext.CHAT_ATTACHMENT,
            mimeType: firstAttachment.mimeType,
            fileName: firstAttachment.fileName,
          });
          if (requestSessionVersion !== chatSessionVersion) return;
          uploadedAttachment = {
            assetId: uploaded.asset.id,
            fileName: firstAttachment.fileName || `${uploaded.asset.id}`,
            mimeType: firstAttachment.mimeType || 'application/octet-stream',
            fileSizeBytes: BigInt(firstAttachment.fileSize || 0),
            durationSeconds: firstAttachment.duration,
            width: firstAttachment.width,
            height: firstAttachment.height,
          };
        }

        const locationAttachment = attachments?.find((a) => a.type === 'location');
        let messageType: number = MessageTypeCode.TEXT;
        if (locationAttachment) messageType = MessageTypeCode.LOCATION;
        else if (firstAttachment) {
          const typeByAttachment: Record<string, number> = {
            image: MessageTypeCode.IMAGE,
            video: MessageTypeCode.VIDEO,
            audio: MessageTypeCode.AUDIO,
            document: MessageTypeCode.FILE,
          };
          messageType = typeByAttachment[firstAttachment.type] ?? MessageTypeCode.TEXT;
        }

        const serverId = await messagingService.sendMessage({
          conversationId,
          type: messageType,
          contentText: text.trim() || undefined,
          attachment: uploadedAttachment,
          location:
            locationAttachment &&
            locationAttachment.latitude !== undefined &&
            locationAttachment.longitude !== undefined
              ? {
                  latitude: locationAttachment.latitude,
                  longitude: locationAttachment.longitude,
                }
              : undefined,
          replyToMessageId: replyTo && !replyTo.isOptimistic ? replyTo.id : undefined,
        });
        if (requestSessionVersion !== chatSessionVersion) return;
        rememberSentMessageId(sendUserId, serverId);

        let sentMessage: Message | undefined;
        set((state) => {
          const current = state.messages[tempId];
          if (!current) return state;

          const updatedIds = [...new Set((state.conversationMessageIds[conversationId] || []).map(id =>
            id === tempId ? serverId : id
          ))];

          const newMessages = { ...state.messages };
          delete newMessages[tempId];
          sentMessage = {
            ...current,
            id: serverId,
            tempId,
            status: 'SENT',
            isOptimistic: false,
            updatedAt: Date.now(),
          };
          newMessages[serverId] = sentMessage;

          return {
            messages: newMessages,
            conversationMessageIds: {
              ...state.conversationMessageIds,
              [conversationId]: updatedIds,
            },
          };
        });
        if (sentMessage) {
          const userId = sendUserId;
          const canUseLocalPayload = !sentMessage.attachments?.length && !sentMessage.poll && !sentMessage.forwardedFrom;
          const cached = canUseLocalPayload && cacheSentMessage(userId, sentMessage);
          if (cached) {
            patchConversationPreview(userId, conversationId, sentMessage.text, new Date(sentMessage.createdAt).toISOString());
          } else {
            void get().refreshConversationMessages(conversationId, userId).catch(() => {});
            void invalidateConversationSummaryAndList(userId, conversationId).catch(() => {});
          }
        }
      } catch (err) {
        if (requestSessionVersion !== chatSessionVersion) return;
        const parsed = parseGrpcError(err);
        set((state) => {
          const current = state.messages[tempId];
          if (!current) return state;
          return {
            messages: {
              ...state.messages,
              [tempId]: {
                ...current,
                status: 'FAILED',
                error: parsed.message,
                updatedAt: Date.now(),
              },
            },
          };
        });
      }
    });

    return tempId;
  },

  retryMessage: async (messageId: string): Promise<void> => {
    const message = get().messages[messageId];
    if (!message || message.status !== 'FAILED') return;
    const convId = message.conversationId;

    // Set to SENDING immediately without modifying list order
    set((state) => ({
      messages: {
        ...state.messages,
        [messageId]: {
          ...message,
          status: 'SENDING',
          error: null,
          updatedAt: Date.now(),
        },
      },
    }));

    registerConversationTimeout(convId, () => {
      const serverId = `srv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

      set((state) => {
        const current = state.messages[messageId];
        if (!current) return state;

        const updatedIds = (state.conversationMessageIds[convId] || []).map((id) =>
          id === messageId ? serverId : id
        );

        const newMessages = { ...state.messages };
        delete newMessages[messageId];
        newMessages[serverId] = {
          ...current,
          id: serverId,
          status: 'SENT',
          isOptimistic: false,
          updatedAt: Date.now(),
        };

        return {
          messages: newMessages,
          conversationMessageIds: {
            ...state.conversationMessageIds,
            [convId]: updatedIds,
          },
        };
      });

      registerConversationTimeout(convId, () => {
        set((state) => {
          const current = state.messages[serverId];
          if (!current) return state;
          return {
            messages: {
              ...state.messages,
              [serverId]: {
                ...current,
                status: 'DELIVERED',
                updatedAt: Date.now(),
              },
            },
          };
        });
      }, 500);
    }, 300);
  },

  receiveIncomingMessage: (conversationId: string, message: Message) => {
    set((state) => {
      const prevIds = state.conversationMessageIds[conversationId] || [];

      // 1. Reconcile optimistic tempId message from socket upgrade
      if (message.tempId && state.messages[message.tempId]) {
        const oldTempId = message.tempId;
        const existingOptimistic = state.messages[oldTempId];
        const newMessages = { ...state.messages };
        delete newMessages[oldTempId];
        newMessages[message.id] = {
          ...existingOptimistic,
          ...message,
          isOptimistic: false,
          updatedAt: Date.now(),
        };

        const updatedIds = prevIds.map((id) => (id === oldTempId ? message.id : id));

        return {
          messages: newMessages,
          conversationMessageIds: {
            ...state.conversationMessageIds,
            [conversationId]: updatedIds,
          },
        };
      }

      // 2. Check if permanent ID already exists (deduplication)
      const existing = state.messages[message.id];
      if (existing) {
        return {
          messages: {
            ...state.messages,
            [message.id]: {
              ...existing,
              ...message,
              updatedAt: Date.now(),
            },
          },
        };
      }

      if (prevIds.includes(message.id)) {
        return {
          messages: {
            ...state.messages,
            [message.id]: message,
          },
        };
      }

      // 3. New message dispatch: prepend to inverted list (0 is newest)
      return {
        messages: {
          ...state.messages,
          [message.id]: message,
        },
        conversationMessageIds: {
          ...state.conversationMessageIds,
          [conversationId]: [message.id, ...prevIds],
        },
      };
    });
  },

  addReaction: (messageId: string, emoji: string, userId: string) => {
    set((state) => {
      const msg = state.messages[messageId];
      if (!msg) return state;

      const currentReactions = msg.reactions || {};
      const currentUsers = currentReactions[emoji] || [];

      if (currentUsers.includes(userId)) {
        // Toggle off if already reacted with this emoji
        const filtered = currentUsers.filter((u) => u !== userId);
        const updated = { ...currentReactions };
        if (filtered.length === 0) {
          delete updated[emoji];
        } else {
          updated[emoji] = filtered;
        }
        return {
          messages: {
            ...state.messages,
            [messageId]: {
              ...msg,
              reactions: updated,
              updatedAt: Date.now(),
            },
          },
        };
      }

      // Add reaction
      return {
        messages: {
          ...state.messages,
          [messageId]: {
            ...msg,
            reactions: {
              ...currentReactions,
              [emoji]: [...currentUsers, userId],
            },
            updatedAt: Date.now(),
          },
        },
      };
    });
  },

  removeReaction: (messageId: string, emoji: string, userId: string) => {
    set((state) => {
      const msg = state.messages[messageId];
      if (!msg || !msg.reactions?.[emoji]) return state;

      const filtered = msg.reactions[emoji].filter((u) => u !== userId);
      const updated = { ...msg.reactions };
      if (filtered.length === 0) {
        delete updated[emoji];
      } else {
        updated[emoji] = filtered;
      }

      return {
        messages: {
          ...state.messages,
          [messageId]: {
            ...msg,
            reactions: updated,
            updatedAt: Date.now(),
          },
        },
      };
    });
  },

  deleteMessage: (conversationId: string, messageId: string) => {
    const requestSessionVersion = chatSessionVersion;
    const original = get().messages[messageId];
    const userId = sessionStorage.getCachedSession()?.userId || get().currentUser?.id || CURRENT_USER.id;
    const mutationKey = `${userId}:${conversationId}:${messageId}`;
    if (!messageId.startsWith('temp_') && !acquireMessageMutationLock(mutationKey)) return;
    const cacheSnapshot = messageId.startsWith('temp_') ? [] : captureCachedMessage(userId, conversationId, messageId);
    const previousIds = get().conversationMessageIds[conversationId] || [];
    const previousPinned = get().pinnedMessageIds[conversationId] || [];

    set((state) => {
      const newMessages = { ...state.messages };
      delete newMessages[messageId];

      const prevIds = state.conversationMessageIds[conversationId] || [];
      const filteredIds = prevIds.filter((id) => id !== messageId);
      const currentPinned = state.pinnedMessageIds[conversationId] || [];
      const updatedPinned = currentPinned.filter((id) => id !== messageId);

      return {
        messages: newMessages,
        conversationMessageIds: {
          ...state.conversationMessageIds,
          [conversationId]: filteredIds,
        },
        pinnedMessageIds: {
          ...state.pinnedMessageIds,
          [conversationId]: updatedPinned,
        },
        selectedMessage: state.selectedMessage?.id === messageId ? null : state.selectedMessage,
        editingMessage: state.editingMessage?.id === messageId ? null : state.editingMessage,
      };
    });
    if (messageId.startsWith('temp_')) return;
    void (async () => {
      try {
        const success = await messagingService.deleteMessage(messageId);
        if (requestSessionVersion !== chatSessionVersion) return;
        if (!success) throw new Error('Message delete was not accepted.');
        removeMessageFromPages(userId, conversationId, messageId);
        await invalidateConversationSummaryAndList(userId, conversationId);
      } catch {
        if (requestSessionVersion !== chatSessionVersion) return;
        if (original) {
          set((state) => ({
            messages: { ...state.messages, [messageId]: original },
            conversationMessageIds: {
              ...state.conversationMessageIds,
              [conversationId]: state.conversationMessageIds[conversationId]?.includes(messageId)
                ? state.conversationMessageIds[conversationId]
                : previousIds,
            },
            pinnedMessageIds: { ...state.pinnedMessageIds, [conversationId]: previousPinned },
          }));
        }
        restoreCachedMessage(cacheSnapshot, messageId);
      } finally {
        releaseMessageMutationLock(mutationKey);
      }
    })();
  },

  deleteMessagesBatch: (conversationId: string, messageIds: string[]) => {
    set((state) => {
      const newMessages = { ...state.messages };
      messageIds.forEach((id) => {
        delete newMessages[id];
      });
      const prevIds = state.conversationMessageIds[conversationId] || [];
      const filteredIds = prevIds.filter((id) => !messageIds.includes(id));
      const currentPinned = state.pinnedMessageIds[conversationId] || [];
      const updatedPinned = currentPinned.filter((id) => !messageIds.includes(id));

      return {
        messages: newMessages,
        conversationMessageIds: {
          ...state.conversationMessageIds,
          [conversationId]: filteredIds,
        },
        pinnedMessageIds: {
          ...state.pinnedMessageIds,
          [conversationId]: updatedPinned,
        },
        selectedMessageIds: [],
        isSelectionMode: false,
        selectedMessage: null,
      };
    });
  },

  editMessage: (messageId: string, newText: string) => {
    const original = get().messages[messageId];
    if (!original) return;
    const requestSessionVersion = chatSessionVersion;
    const nextText = newText.trim();
    const userId = sessionStorage.getCachedSession()?.userId || get().currentUser?.id || CURRENT_USER.id;
    const mutationKey = `${userId}:${original.conversationId}:${messageId}`;
    if (!messageId.startsWith('temp_') && !acquireMessageMutationLock(mutationKey)) return;
    const cacheSnapshot = messageId.startsWith('temp_')
      ? []
      : captureCachedMessage(userId, original.conversationId, messageId);
    set((state) => {
      const msg = state.messages[messageId];
      if (!msg) return state;
      return {
        messages: {
          ...state.messages,
          [messageId]: {
            ...msg,
            text: nextText,
            isEdited: true,
            updatedAt: Date.now(),
          },
        },
        editingMessage: state.editingMessage?.id === messageId ? null : state.editingMessage,
      };
    });
    if (messageId.startsWith('temp_')) return;
    patchConversationMessagePages(userId, original.conversationId, (message) => message.id === messageId
      ? { ...message, text: nextText, isEdited: true, updatedAt: Date.now() }
      : message);
    void (async () => {
      try {
        const success = await messagingService.editMessage({ messageId, newContentText: nextText });
        if (requestSessionVersion !== chatSessionVersion) return;
        if (!success) throw new Error('Message edit was not accepted.');
        patchConversationPreview(userId, original.conversationId, nextText, undefined, original.text);
        await invalidateConversationSummaryAndList(userId, original.conversationId);
      } catch {
        if (requestSessionVersion !== chatSessionVersion) return;
        set((state) => {
          const current = state.messages[messageId];
          if (!current || current.text !== nextText) return state;
          return { messages: { ...state.messages, [messageId]: original } };
        });
        restoreCachedMessage(cacheSnapshot, messageId);
      } finally {
        releaseMessageMutationLock(mutationKey);
      }
    })();
  },

  setEditingMessage: (message: Message | null) => {
    set({ editingMessage: message });
  },

  pinMessage: (conversationId: string, messageId: string) => {
    set((state) => {
      const msg = state.messages[messageId];
      if (!msg) return state;
      const newIsPinned = !msg.isPinned;
      const currentPinned = state.pinnedMessageIds[conversationId] || [];
      const updatedPinned = newIsPinned
        ? [messageId, ...currentPinned.filter((id) => id !== messageId)]
        : currentPinned.filter((id) => id !== messageId);

      return {
        messages: {
          ...state.messages,
          [messageId]: {
            ...msg,
            isPinned: newIsPinned,
            updatedAt: Date.now(),
          },
        },
        pinnedMessageIds: {
          ...state.pinnedMessageIds,
          [conversationId]: updatedPinned,
        },
      };
    });
  },

  cyclePinnedMessage: (conversationId: string): string | null => {
    const pinned = get().pinnedMessageIds[conversationId] || [];
    if (pinned.length === 0) return null;
    const currentIndex = get().activePinnedIndex[conversationId] ?? 0;
    const nextIndex = (currentIndex + 1) % pinned.length;
    set((state) => ({
      activePinnedIndex: {
        ...state.activePinnedIndex,
        [conversationId]: nextIndex,
      },
    }));
    return pinned[nextIndex];
  },

  unpinAllMessages: (conversationId: string) => {
    set((state) => {
      const pinned = state.pinnedMessageIds[conversationId] || [];
      const updatedMessages = { ...state.messages };
      pinned.forEach((id) => {
        if (updatedMessages[id]) {
          updatedMessages[id] = { ...updatedMessages[id], isPinned: false, updatedAt: Date.now() };
        }
      });
      return {
        messages: updatedMessages,
        pinnedMessageIds: {
          ...state.pinnedMessageIds,
          [conversationId]: [],
        },
        activePinnedIndex: {
          ...state.activePinnedIndex,
          [conversationId]: 0,
        },
      };
    });
  },

  forwardMessages: async (
    targetConversationIds: string[],
    messagesToForward: Message[],
    author?: Author
  ): Promise<void> => {
    const activeAuthor = author || get().currentUser || CURRENT_USER;
    for (const targetConvId of targetConversationIds) {
      for (const msg of messagesToForward) {
        if (msg.poll || get().currentUser?.id !== activeAuthor.id) continue;
        await get().sendMessage(
          targetConvId,
          msg.text,
          msg.attachments,
          null,
          activeAuthor,
          {
            forwardedFrom: {
              fromName: msg.sender?.name || 'Unknown',
              fromId: msg.senderId,
              originalMessageId: msg.id,
            },
          }
        );
      }
    }
  },

  sendPollMessage: async (
    conversationId: string,
    question: string,
    options: string[],
    isAnonymous: boolean = false,
    allowsMultiple: boolean = false,
    author?: Author
  ): Promise<string> => {
    const activeAuthor = author || get().currentUser || CURRENT_USER;
    const pollData: PollData = {
      id: `poll_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      question: question.trim(),
      options: options.map((opt, idx) => ({
        id: `opt_${idx}_${Date.now()}`,
        text: opt.trim(),
        voterIds: [],
      })),
      isAnonymous,
      allowsMultiple,
      isClosed: false,
      creatorId: activeAuthor.id,
    };
    return get().sendMessage(
      conversationId,
      `📊 ${question.trim()}`,
      undefined,
      null,
      activeAuthor,
      { poll: pollData }
    );
  },

  votePoll: (messageId: string, optionId: string, userId: string) => {
    set((state) => {
      const msg = state.messages[messageId];
      if (!msg || !msg.poll || msg.poll.isClosed) return state;

      const allowsMultiple = msg.poll.allowsMultiple;
      const updatedOptions = msg.poll.options.map((opt) => {
        const hasVoted = opt.voterIds.includes(userId);
        if (opt.id === optionId) {
          return {
            ...opt,
            voterIds: hasVoted
              ? opt.voterIds.filter((id) => id !== userId)
              : [...opt.voterIds, userId],
          };
        }
        if (!allowsMultiple && hasVoted) {
          return {
            ...opt,
            voterIds: opt.voterIds.filter((id) => id !== userId),
          };
        }
        return opt;
      });

      return {
        messages: {
          ...state.messages,
          [messageId]: {
            ...msg,
            poll: {
              ...msg.poll,
              options: updatedOptions,
            },
            updatedAt: Date.now(),
          },
        },
      };
    });
  },

  closePoll: (messageId: string) => {
    set((state) => {
      const msg = state.messages[messageId];
      if (!msg || !msg.poll) return state;
      return {
        messages: {
          ...state.messages,
          [messageId]: {
            ...msg,
            poll: {
              ...msg.poll,
              isClosed: true,
            },
            updatedAt: Date.now(),
          },
        },
      };
    });
  },

  setChatInfoOpen: (isOpen: boolean) => set({ isChatInfoOpen: isOpen }),

  enterSelectionMode: (initialMessageId?: string) => {
    set({
      isSelectionMode: true,
      selectedMessageIds: initialMessageId ? [initialMessageId] : [],
      selectedMessage: null,
      isActionSheetOpen: false,
    });
  },

  exitSelectionMode: () => {
    set({
      isSelectionMode: false,
      selectedMessageIds: [],
    });
  },

  toggleMessageSelection: (messageId: string) => {
    set((state) => {
      const exists = state.selectedMessageIds.includes(messageId);
      const updated = exists
        ? state.selectedMessageIds.filter((id) => id !== messageId)
        : [...state.selectedMessageIds, messageId];
      return {
        selectedMessageIds: updated,
        isSelectionMode: updated.length > 0,
      };
    });
  },

  togglePinConversation: (conversationId: string) => {
    set((state) => {
      const prev = state.conversationMeta[conversationId] || {};
      return {
        conversationMeta: {
          ...state.conversationMeta,
          [conversationId]: {
            ...prev,
            isPinned: !prev.isPinned,
          },
        },
      };
    });
  },

  toggleMuteConversation: (conversationId: string) => {
    set((state) => {
      const prev = state.conversationMeta[conversationId] || {};
      return {
        conversationMeta: {
          ...state.conversationMeta,
          [conversationId]: {
            ...prev,
            isMuted: !prev.isMuted,
          },
        },
      };
    });
  },

  toggleBlockConversation: (conversationId: string) => {
    set((state) => {
      const prev = state.conversationMeta[conversationId] || {};
      return {
        conversationMeta: {
          ...state.conversationMeta,
          [conversationId]: {
            ...prev,
            isBlocked: !prev.isBlocked,
          },
        },
      };
    });
  },

  markConversationUnread: (conversationId: string, unread?: boolean) => {
    set((state) => {
      const prev = state.conversationMeta[conversationId] || {};
      const newUnread = unread !== undefined ? unread : !prev.isMarkedUnread;
      return {
        conversationMeta: {
          ...state.conversationMeta,
          [conversationId]: {
            ...prev,
            isMarkedUnread: newUnread,
          },
        },
      };
    });
  },

  setTypingAction: (conversationId: string, author: Author, action: TypingAction | null) => {
    set((state) => {
      const currentList = state.userTypingStates[conversationId] || [];
      if (!action) {
        const filtered = currentList.filter((item) => item.author.id !== author.id);
        return {
          userTypingStates: {
            ...state.userTypingStates,
            [conversationId]: filtered,
          },
        };
      }

      const existingIndex = currentList.findIndex((item) => item.author.id === author.id);
      const newItem: UserTypingState = { author, action, timestamp: Date.now() };
      let updated: UserTypingState[];
      if (existingIndex >= 0) {
        updated = [...currentList];
        updated[existingIndex] = newItem;
      } else {
        updated = [...currentList, newItem];
      }

      return {
        userTypingStates: {
          ...state.userTypingStates,
          [conversationId]: updated,
        },
      };
    });
  },

  loadConversationMessages: async (conversationId: string, currentUserId: string): Promise<void> => {
    if (!conversationId || get().loadedConversations[conversationId]) return;
    await get().refreshConversationMessages(conversationId, currentUserId);
  },

  refreshConversationMessages: async (conversationId: string, currentUserId: string): Promise<void> => {
    if (!conversationId || get().isLoadingHistory[conversationId]) return;
    const requestSessionVersion = chatSessionVersion;
    set((state) => ({ isLoadingHistory: { ...state.isLoadingHistory, [conversationId]: true } }));
    try {
      const res = await fetchConversationMessagePage(currentUserId, { conversationId, currentUserId, pageSize: 30 }, true);
      if (requestSessionVersion !== chatSessionVersion) return;
      const ordered = [...res.items].sort((a, b) => b.createdAt - a.createdAt);
      set((state) => {
        const messages = { ...state.messages };
        ordered.forEach(message => {
          const old = state.messages[message.id];
          messages[message.id] = old ? {
            ...message,
            status: old.status === 'READ' ? old.status : message.status,
            reactions: old.reactions ?? message.reactions,
            isPinned: old.isPinned ?? message.isPinned,
            forwardedFrom: old.forwardedFrom ?? message.forwardedFrom,
          } : message;
        });
        const existingIds = state.conversationMessageIds[conversationId] || [];
        const latestIds = new Set(ordered.map((message) => message.id));
        const retained = existingIds.filter(id => !latestIds.has(id));
        const keepCursor = !!state.loadedConversations[conversationId] && retained.some(id =>
          messages[id]?.createdAt < (ordered.at(-1)?.createdAt ?? 0)
        ) && ordered.some(message => state.messages[message.id]);
        const merged = [...latestIds, ...retained].sort((a, b) => (messages[b]?.createdAt ?? 0) - (messages[a]?.createdAt ?? 0));
        return {
          messages,
          conversationMessageIds: {
            ...state.conversationMessageIds,
            [conversationId]: merged,
          },
          historyCursorMap: keepCursor ? state.historyCursorMap : { ...state.historyCursorMap, [conversationId]: res.nextCursor },
          hasMoreHistory: keepCursor ? state.hasMoreHistory : { ...state.hasMoreHistory, [conversationId]: res.hasMore },
          loadedConversations: { ...state.loadedConversations, [conversationId]: true },
        };
      });
      if (get().activeConversationId === conversationId && get().currentUser?.id === currentUserId) {
        get().markConversationAsRead(conversationId);
      }
    } finally {
      if (requestSessionVersion === chatSessionVersion) {
        set((state) => ({ isLoadingHistory: { ...state.isLoadingHistory, [conversationId]: false } }));
      }
    }
  },

  loadHistoricalMessages: async (conversationId: string, limit: number = 20): Promise<number> => {
    const state = get();
    const requestSessionVersion = chatSessionVersion;
    if (state.isLoadingHistory[conversationId]) return 0;
    if (state.hasMoreHistory[conversationId] === false) return 0;
    const cursor = state.historyCursorMap[conversationId];
    if (!cursor) return 0;

    set((s) => ({
      isLoadingHistory: { ...s.isLoadingHistory, [conversationId]: true },
    }));

    try {
      const currentUserId = sessionStorage.getCachedSession()?.userId || state.currentUser?.id || CURRENT_USER.id;
      const res = await fetchConversationMessagePage(currentUserId, {
        conversationId,
        cursor,
        pageSize: limit,
        currentUserId,
      });
      if (requestSessionVersion !== chatSessionVersion) return 0;

      const ordered = [...res.items].sort((a, b) => b.createdAt - a.createdAt);
      const newMessages = { ...get().messages };
      const newIds: string[] = [];
      ordered.forEach((msg) => {
        newMessages[msg.id] ??= msg;
        newIds.push(msg.id);
      });

      set((s) => {
        const existingIds = s.conversationMessageIds[conversationId] || [];
        const known = new Set(existingIds);
        const filteredNew = [...new Set(newIds)].filter(id => !known.has(id));
        return {
          messages: newMessages,
          conversationMessageIds: {
            ...s.conversationMessageIds,
            [conversationId]: [...existingIds, ...filteredNew],
          },
          historyCursorMap: { ...s.historyCursorMap, [conversationId]: res.nextCursor },
          isLoadingHistory: { ...s.isLoadingHistory, [conversationId]: false },
          hasMoreHistory: { ...s.hasMoreHistory, [conversationId]: res.hasMore && !!res.nextCursor && res.nextCursor !== cursor },
        };
      });

      return ordered.length;
    } catch {
      if (requestSessionVersion !== chatSessionVersion) return 0;
      set((s) => ({
        isLoadingHistory: { ...s.isLoadingHistory, [conversationId]: false },
        hasMoreHistory: { ...s.hasMoreHistory, [conversationId]: false },
      }));
      return 0;
    }
  },


  loadNewerMessages: async (conversationId: string, limit: number = 20): Promise<number> => {
    const state = get();
    const requestSessionVersion = chatSessionVersion;
    if (state.isLoadingNewer[conversationId]) return 0;
    if (state.hasMoreNewer[conversationId] === false) return 0;

    set((s) => ({
      isLoadingNewer: { ...s.isLoadingNewer, [conversationId]: true },
    }));

    await new Promise((resolve) => setTimeout(resolve, 250));
    if (requestSessionVersion !== chatSessionVersion) return 0;

    // Optimistic boundary: mark newer history complete when reaching latest
    set((s) => ({
      isLoadingNewer: { ...s.isLoadingNewer, [conversationId]: false },
      hasMoreNewer: { ...s.hasMoreNewer, [conversationId]: false },
    }));

    return 0;
  },

  seedConversation: (conversationId: string, seedMessages: Message[]) => {
    set((state) => {
      const newMessages = { ...state.messages };
      const ids: string[] = [];

      seedMessages.forEach((msg) => {
        newMessages[msg.id] = msg;
        ids.push(msg.id);
      });

      return {
        messages: newMessages,
        conversationMessageIds: {
          ...state.conversationMessageIds,
          [conversationId]: ids,
        },
        hasMoreHistory: {
          ...state.hasMoreHistory,
          [conversationId]: true,
        },
        hasMoreNewer: {
          ...state.hasMoreNewer,
          [conversationId]: false,
        },
      };
    });
  },

  markConversationAsRead: (conversationId: string) => {
    const ids = get().conversationMessageIds[conversationId] || [];
    const latestIncoming = ids
      .map((id) => get().messages[id])
      .find((msg) => msg && msg.senderId !== (get().currentUser?.id || CURRENT_USER.id) && !msg.isOptimistic);

    if (!latestIncoming) return;
    const requestSessionVersion = chatSessionVersion;
    const userId = sessionStorage.getCachedSession()?.userId || get().currentUser?.id || CURRENT_USER.id;
    const mutationKey = `${userId}:${conversationId}:read`;
    if (!acquireMessageMutationLock(mutationKey)) return;
    const unreadIncoming = ids
      .map((id) => get().messages[id])
      .filter((msg): msg is Message => Boolean(msg && msg.senderId !== userId && msg.status !== 'READ' && !msg.isOptimistic));
    if (unreadIncoming.length === 0) {
      releaseMessageMutationLock(mutationKey);
      return;
    }
    const cacheSnapshots = unreadIncoming.flatMap((message) => captureCachedMessage(userId, conversationId, message.id));
    const unreadCountSnapshot = captureConversationUnreadCount(userId, conversationId);

    set((state) => {
      const myId = userId;
      const msgIds = state.conversationMessageIds[conversationId] || [];
      let hasChanges = false;
      const updatedMessages = { ...state.messages };

      msgIds.forEach((id) => {
        const msg = updatedMessages[id];
        if (msg && msg.senderId !== myId && msg.status !== 'READ') {
          updatedMessages[id] = { ...msg, status: 'READ', updatedAt: Date.now() };
          hasChanges = true;
        }
      });

      if (!hasChanges) return state;
      return { messages: updatedMessages };
    });
    const unreadIncomingIds = new Set(unreadIncoming.map((message) => message.id));
    patchConversationMessagePages(userId, conversationId, (message) =>
      unreadIncomingIds.has(message.id) ? { ...message, status: 'READ', updatedAt: Date.now() } : message
    );
    markConversationReadInCache(userId, conversationId);
    void (async () => {
      try {
        const success = await messagingService.markAsRead({ conversationId, lastReadMessageId: latestIncoming.id });
        if (!success) throw new Error('Mark-as-read was not accepted.');
      } catch {
        if (requestSessionVersion !== chatSessionVersion) return;
        set((state) => {
          const messages = { ...state.messages };
          unreadIncoming.forEach((message) => { messages[message.id] = message; });
          return { messages };
        });
        cacheSnapshots.forEach((entry) => {
          patchConversationMessagePages(userId, conversationId, (message) => message.id === entry.message.id ? entry.message : message);
        });
        restoreConversationUnreadCount(userId, conversationId, unreadCountSnapshot);
      } finally {
        releaseMessageMutationLock(mutationKey);
      }
    })();
  },

  clearConversation: (conversationId: string) => {
    clearAudioInterval();
    clearConversationTimeouts(conversationId);
    set((state) => {
      const ids = state.conversationMessageIds[conversationId] || [];
      const newMessages = { ...state.messages };
      ids.forEach((id) => {
        delete newMessages[id];
      });
      return {
        messages: newMessages,
        conversationMessageIds: {
          ...state.conversationMessageIds,
          [conversationId]: [],
        },
        pinnedMessageIds: {
          ...state.pinnedMessageIds,
          [conversationId]: [],
        },
        activePinnedIndex: {
          ...state.activePinnedIndex,
          [conversationId]: 0,
        },
        clearedConversations: {
          ...state.clearedConversations,
          [conversationId]: true,
        },
        replyingTo: state.replyingTo?.conversationId === conversationId ? null : state.replyingTo,
        editingMessage: state.editingMessage?.conversationId === conversationId ? null : state.editingMessage,
        selectedMessage: state.selectedMessage?.conversationId === conversationId ? null : state.selectedMessage,
        selectedMessageIds: [],
        isSelectionMode: false,
        jumpToMessageRequest: state.jumpToMessageRequest?.conversationId === conversationId ? null : state.jumpToMessageRequest,
      };
    });
  },

  clearConversationTimeouts: (conversationId: string) => {
    clearConversationTimeouts(conversationId);
  },
}));

// ============================================================================
// Fine-Grained Selectors (Zero Redundant Re-Renders)
// ============================================================================

export const useConversationMessageIds = (conversationId: string): string[] => {
  return useChatStore(
    useShallow((state) => state.conversationMessageIds[conversationId] || [])
  );
};

export const useChatMessage = (messageId: string): Message | undefined => {
  return useChatStore((state) => state.messages[messageId]);
};

export const useChatCurrentUser = (): Author => {
  return useChatStore((state) => state.currentUser);
};

export const useChatReplyingTo = (): Message | null => {
  return useChatStore((state) => state.replyingTo);
};

export const useChatEditingMessage = (): Message | null => {
  return useChatStore((state) => state.editingMessage);
};

export const useChatSelectedMessage = (): Message | null => {
  return useChatStore((state) => state.selectedMessage);
};

export const useChatIsSelectionMode = (): boolean => {
  return useChatStore((state) => state.isSelectionMode);
};

export const useChatSelectedMessageIds = (): string[] => {
  return useChatStore(useShallow((state) => state.selectedMessageIds));
};

export const useChatPinnedMessageIds = (conversationId: string): string[] => {
  return useChatStore(
    useShallow((state) => state.pinnedMessageIds[conversationId] || [])
  );
};

export const useChatActivePinnedIndex = (conversationId: string): number => {
  return useChatStore((state) => state.activePinnedIndex[conversationId] ?? 0);
};

export const useChatConversationMeta = (conversationId: string): ConversationMeta | undefined => {
  return useChatStore((state) => state.conversationMeta[conversationId]);
};

export const useChatJumpToMessageRequest = (): JumpToMessageRequest | null => {
  return useChatStore((state) => state.jumpToMessageRequest);
};

export const useChatIsChatInfoOpen = (): boolean => {
  return useChatStore((state) => state.isChatInfoOpen);
};

export const useChatActionSheetOpen = (): boolean => {
  return useChatStore((state) => state.isActionSheetOpen);
};

export const useChatAttachmentPickerOpen = (): boolean => {
  return useChatStore((state) => state.isAttachmentPickerOpen);
};

export const useChatIsLoadingHistory = (conversationId: string): boolean => {
  return useChatStore((state) => !!state.isLoadingHistory[conversationId]);
};

export const useChatHasMoreHistory = (conversationId: string): boolean => {
  return useChatStore((state) => state.hasMoreHistory[conversationId] !== false);
};

export const useChatIsLoadingNewer = (conversationId: string): boolean => {
  return useChatStore((state) => !!state.isLoadingNewer[conversationId]);
};

export const useChatHasMoreNewer = (conversationId: string): boolean => {
  return useChatStore((state) => state.hasMoreNewer[conversationId] === true);
};

const stablePlayAudio = (messageId: string, duration?: number) =>
  useChatStore.getState().playAudio(messageId, duration);
const stablePauseAudio = (messageId: string) =>
  useChatStore.getState().pauseAudio(messageId);
const stableStopAudio = () =>
  useChatStore.getState().stopAudio();
const stableSeekAudio = (messageId: string, progress: number) =>
  useChatStore.getState().seekAudio(messageId, progress);
const stableSetPlaybackSpeed = (speed: number) =>
  useChatStore.getState().setAudioPlaybackSpeed(speed);

export const useChatAudioPlayback = (messageId: string) => {
  const isPlaying = useChatStore((state) => state.activeAudioMessageId === messageId);
  const progress = useChatStore((state) =>
    state.activeAudioMessageId === messageId ? state.audioPlaybackProgress : 0
  );
  const speed = useChatStore((state) => state.audioPlaybackSpeed);

  return {
    isPlaying,
    progress,
    speed,
    playAudio: stablePlayAudio,
    pauseAudio: stablePauseAudio,
    stopAudio: stableStopAudio,
    seekAudio: stableSeekAudio,
    setPlaybackSpeed: stableSetPlaybackSpeed,
  };
};

export const useChatHighlightedMessageId = (): string | null => {
  return useChatStore((state) => state.highlightedMessageId);
};

export const useChatSearchState = () => {
  return useChatStore(useShallow((state) => state.searchState));
};

export const useChatSearchBarOpen = (): boolean => {
  return useChatStore((state) => state.isSearchBarOpen);
};

export const useChatIsOnline = (): boolean => {
  return useChatStore((state) => state.isOnline);
};

export const useChatOutboxQueue = (): OutboxQueueItem[] => {
  return useChatStore(useShallow((state) => state.outboxQueue));
};

export const useChatTypingStates = (conversationId: string): UserTypingState[] => {
  return useChatStore(
    useShallow((state) => state.userTypingStates[conversationId] || [])
  );
};

export const useChatCustomBackgroundUri = (): string | null => {
  return useChatStore((state) => state.customBackgroundUri);
};

// Only the active result needs a rich highlighted text tree.
export const useIsMessageSearchMatching = (messageId: string): boolean =>
  useChatStore(({searchState}) => searchState.isActive &&
    searchState.matchingMessageIds[searchState.currentIndex] === messageId);

export const useChatSearchQuery = (): string => {
  return useChatStore((state) => state.searchState.query);
};

export const useIsMessageHighlighted = (messageId: string): boolean => {
  return useChatStore((state) => state.highlightedMessageId === messageId);
};

const unreadCounts = new WeakMap<ChatState['messages'], WeakMap<string[], Map<string, number>>>();

export const useChatUnreadCount = (conversationId: string, currentUserId: string = 'me'): number => {
  return useChatStore((state) => {
    const ids = state.conversationMessageIds[conversationId];
    if (!ids?.length) return 0;
    let byList = unreadCounts.get(state.messages);
    if (!byList) {
      byList = new WeakMap();
      unreadCounts.set(state.messages,byList);
    }
    const byViewer = byList.get(ids) ?? new Map<string, number>();
    const cached = byViewer.get(currentUserId);
    if (cached !== undefined) return cached;
    let count = 0;
    for (const id of ids) {
      const msg = state.messages[id];
      if (msg && msg.senderId !== currentUserId && msg.status !== 'READ') {
        count++;
      }
    }
    byViewer.set(currentUserId,count);
    byList.set(ids,byViewer);
    return count;
  });
};
