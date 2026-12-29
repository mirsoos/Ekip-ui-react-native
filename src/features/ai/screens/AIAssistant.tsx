import React, { useState, useRef, useEffect } from 'react';
import { FlatList, ScrollView, StyleSheet, KeyboardAvoidingView, Platform, Keyboard, Text, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AIChatBubble } from '../components/AIChatBubble';
import { AITypingIndicator } from '../components/AITypingIndicator';
import { useI18n } from '@/src/lib/i18n';
import { spacing, sharedStyles } from '@/src/lib/theme';
import { getSinglePillContentPaddingTop } from '@/src/lib/headerLayout';
import { createIdempotencyKey, parseGrpcError } from '@/src/services/grpc';
import { aiService, AiContextMode, type AiConversationSummary, type AiQuotaStatus } from '../services/aiService';

interface AIMessage {
  id: string;
  role: 'user' | 'ai';
  body: string;
  chips?: string[];
}

export interface AIAssistantHandle {
  sendMessage: (text: string) => void;
}

const suggestionsEn = [
  'Ideas for weekend hangouts',
  'Recommend active Ekips in my city',
  'Best cafes and meeting spots',
  'How to create an attractive Ekip?',
];

const suggestionsFa = [
  'ایده برای دورهمی آخر هفته',
  'پیشنهاد اکیپ در شهر من',
  'بهترین کافه‌ها برای دورهمی',
  'چطور یک اکیپ پرطرفدار بسازم؟',
];

function getFallbackReply(isRTL: boolean): string {
  return isRTL
    ? 'متاسفانه در حال حاضر نمی‌توانم پاسخ دهم. لطفاً دوباره تلاش کنید.'
    : 'Sorry, I could not respond right now. Please try again.';
}

export const AIAssistant = React.memo(
  React.forwardRef<
    AIAssistantHandle,
    { onBack: () => void }
  >(function AIAssistant({ onBack }, ref) {
  const insets = useSafeAreaInsets();
  const { isRTL } = useI18n();
  const suggestions = isRTL ? suggestionsFa : suggestionsEn;

  const [messages, setMessages] = useState<AIMessage[]>([
    {
      id: 'init',
      role: 'ai',
      body: isRTL
        ? "سلام! من دستیار هوشمند اکیپ هستم. می‌تونم در پیدا کردن دورهمی‌های باحال، انتخاب کافه یا برنامه‌ریزی یک اکیپ جدید کمکت کنم. چه کمکی از دستم برمی‌آید؟"
        : "Hi! I'm your Ekip AI Assistant. I can help you discover exciting hangouts, pick the best cafes, or plan a new get-together with friends. How can I help you today?",
      chips: suggestions.slice(0, 2),
    },
  ]);
  const [typing, setTyping] = useState(false);
  const [quota, setQuota] = useState<AiQuotaStatus | null>(null);
  const [conversations, setConversations] = useState<AiConversationSummary[]>([]);
  const scrollRef = useRef<any>(null);
  const generation = useRef<symbol | null>(null);
  const keyboardScrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conversationIdRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([aiService.getQuotaStatus(), aiService.getConversations({ pageSize: 10 })])
      .then(([quotaStatus, conversationPage]) => {
        if (cancelled) return;
        setQuota(quotaStatus);
        setConversations(conversationPage.items);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      generation.current = Symbol();
      if (keyboardScrollTimeoutRef.current) {
        clearTimeout(keyboardScrollTimeoutRef.current);
        keyboardScrollTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [messages.length, typing]);

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const current = generation.current;
    const userMsg: AIMessage = { id: `u-${Date.now()}`, role: 'user', body: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setTyping(true);

    try {
      if (!conversationIdRef.current) {
        const started = await aiService.startConversation({
          contextMode: AiContextMode.GENERAL_COMPANION,
        });
        if (generation.current !== current) return;
        conversationIdRef.current = started;
      }
      const res = await aiService.sendMessage({
        conversationId: conversationIdRef.current,
        idempotencyKey: createIdempotencyKey(),
        content: trimmed,
      });
      if (generation.current !== current) return;
      conversationIdRef.current = res.conversationId || conversationIdRef.current;
      const aiMsg: AIMessage = {
        id: res.assistantMessageId || `a-${Date.now()}`,
        role: 'ai',
        body: res.replyContent,
      };
      setMessages((prev) => [...prev, aiMsg]);
      setQuota((prev) => prev ? { ...prev, remainingToday: res.remainingDailyQuota } : prev);
      void aiService.getConversations({ pageSize: 10 }).then((page) => {
        if (generation.current === current) setConversations(page.items);
      }).catch(() => {});
    } catch (err) {
      if (generation.current !== current) return;
      const errorMsg: AIMessage = {
        id: `a-err-${Date.now()}`,
        role: 'ai',
        body: parseGrpcError(err, isRTL ? 'fa' : 'en').message || getFallbackReply(isRTL),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      if (generation.current === current) setTyping(false);
    }
  };

  const handleSelectConversation = async (conversation: AiConversationSummary) => {
    const current = Symbol();
    generation.current = current;
    conversationIdRef.current = conversation.id;
    setTyping(true);
    try {
      const page = await aiService.getConversationMessages({ conversationId: conversation.id, pageSize: 50 });
      if (generation.current !== current) return;
      const restored = [...page.items]
        .sort((a, b) => Date.parse(a.createdAtIso) - Date.parse(b.createdAtIso))
        .map((item): AIMessage => ({
          id: item.id,
          role: item.sentByUser ? 'user' : 'ai',
          body: item.content,
        }));
      setMessages(restored);
    } catch (err) {
      if (generation.current !== current) return;
      setMessages((prev) => [...prev, {
        id: `history-error-${Date.now()}`,
        role: 'ai',
        body: parseGrpcError(err, isRTL ? 'fa' : 'en').message || getFallbackReply(isRTL),
      }]);
    } finally {
      if (generation.current === current) setTyping(false);
    }
  };

  const handleNewConversation = () => {
    generation.current = Symbol();
    setTyping(false);
    conversationIdRef.current = null;
    setMessages([{
      id: `init-${Date.now()}`,
      role: 'ai',
      body: isRTL
        ? 'سلام! من دستیار هوشمند اکیپ هستم. چه کمکی از دستم برمی‌آید؟'
        : "Hi! I'm your Ekip AI Assistant. How can I help you today?",
      chips: suggestions.slice(0, 2),
    }]);
  };

  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onShow = (e: any) => {
      setKeyboardHeight(e?.endCoordinates?.height ?? 0);
      if (keyboardScrollTimeoutRef.current) {
        clearTimeout(keyboardScrollTimeoutRef.current);
      }
      keyboardScrollTimeoutRef.current = setTimeout(() => {
        keyboardScrollTimeoutRef.current = null;
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 50);
    };
    const onHide = () => {
      setKeyboardHeight(0);
    };

    const showSub = Keyboard.addListener(showEvent, onShow);
    const hideSub = Keyboard.addListener(hideEvent, onHide);

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  React.useImperativeHandle(ref, () => ({
    sendMessage: (text: string) => send(text),
  }));

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      {quota && (
        <Text style={styles.quotaText}>
          {isRTL
            ? `سهمیه‌ی امروز: ${quota.remainingToday} از ${quota.dailyLimit}`
            : `AI quota today: ${quota.remainingToday} of ${quota.dailyLimit} remaining`}
        </Text>
      )}
      {conversations.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.historyRow}>
          <TouchableOpacity onPress={handleNewConversation} style={styles.historyChip}>
            <Text style={styles.historyText}>{isRTL ? 'گفتگوی جدید' : 'New chat'}</Text>
          </TouchableOpacity>
          {conversations.map((conversation) => (
            <TouchableOpacity key={conversation.id} onPress={() => void handleSelectConversation(conversation)} style={styles.historyChip}>
              <Text numberOfLines={1} style={styles.historyText}>
                {conversation.title || new Date(conversation.lastActivityAtIso || conversation.createdAtIso).toLocaleDateString(isRTL ? 'fa-IR' : 'en-US')}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
      <FlatList<AIMessage>
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.messagesContent,
          {
            paddingTop: getSinglePillContentPaddingTop(insets.top),
            paddingBottom: spacing.bottomNavClearance + insets.bottom + keyboardHeight,
          },
        ]}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
        data={messages}
        initialNumToRender={6}
        maxToRenderPerBatch={5}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        keyExtractor={messageKey}
        renderItem={({ item: m }) => (
          <AIChatBubble
            role={m.role}
            body={m.body}
            chips={m.chips}
            onSelectChip={(chip) => send(chip)}
          />
        )}
        ListFooterComponent={typing ? <AITypingIndicator /> : undefined}
      />
    </KeyboardAvoidingView>
  );
}));

const messageKey = (message: AIMessage) => message.id;

const styles = StyleSheet.create({
  container: {
    ...sharedStyles.screenContainer,
  },
  messagesContent: {
    paddingBottom: spacing.bottomNavClearance,
    paddingHorizontal: spacing.screenPadding,
  },
  quotaText: {
    paddingHorizontal: spacing.screenPadding,
    paddingVertical: spacing.xs,
    fontSize: 11,
    opacity: 0.75,
  },
  historyRow: {
    paddingHorizontal: spacing.screenPadding,
    gap: spacing.xs,
    paddingBottom: spacing.xs,
  },
  historyChip: {
    maxWidth: 180,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 14,
    backgroundColor: 'rgba(128, 128, 128, 0.16)',
  },
  historyText: {
    fontSize: 11,
    color: '#808080',
  },
});
