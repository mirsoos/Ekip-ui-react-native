import { animationDurations } from '@/src/lib/animations';
import React, { useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Platform,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Check } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  FadeInDown,
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  cancelAnimation,
} from 'react-native-reanimated';

import type { Message, Attachment, ReplyPreview, BubbleLayout } from '../../types/chat.types';
import { TextMessage } from './TextMessage';
import { MediaMessage } from './MediaMessage';
import { SwipeToReplyContainer } from '../Overlays/SwipeToReplyContainer';
import { ReactionBadge } from '../Reactions/ReactionBadge';
import { useIsMessageHighlighted } from '../../store/chatStore';
import { CHAT_THEMES, darkColors, type ChatThemeConfig, type ThemeColors } from '../../../../lib/theme';

const HighlightPulseOverlay = React.memo(function HighlightPulseOverlay() {
  const highlightOpacity = useSharedValue(0);

  useEffect(() => {
    highlightOpacity.value = withSequence(
      withTiming(1, { duration: 180 }),
      withTiming(0, { duration: 1200 })
    );
    return () => {
      cancelAnimation(highlightOpacity);
    };
  }, [highlightOpacity]);

  const highlightStyle = useAnimatedStyle(() => {
    'worklet';
    return {
      opacity: highlightOpacity.value,
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.highlightOverlay,
        highlightStyle,
      ]}
    />
  );
});

// Mouse-only browsers use the context menu. Keep the gesture recognizer on touch devices.
const SwipeWrapper = Platform.OS === 'web' && typeof navigator !== 'undefined' && !navigator.maxTouchPoints
  ? ({children}: React.ComponentProps<typeof SwipeToReplyContainer>) => <>{children}</>
  : SwipeToReplyContainer;

export interface MessageBubbleProps {
  grouped?: boolean;
  message: Message;
  currentUserId?: string;
  isGroupChat?: boolean;
  isSelected?: boolean;
  isSelectionMode?: boolean;
  isSelectedInSelection?: boolean;
  themeConfig?: ChatThemeConfig;
  colors?: ThemeColors;
  onReply: (message: Message) => void;
  onLongPress: (message: Message, layout?: BubbleLayout) => void;
  onRetry: (messageId: string) => void;
  onPressMedia?: (attachment: Attachment, index?: number, allAttachments?: Attachment[]) => void;
  onPressReply?: (replyTo: ReplyPreview) => void;
  onToggleReaction?: (messageId: string, emoji: string) => void;
  onToggleSelect?: (messageId: string) => void;
}

export const MessageBubble = React.memo(function MessageBubble({
  message,
  grouped = false,
  currentUserId = 'me',
  isGroupChat = false,
  isSelected = false,
  isSelectionMode = false,
  isSelectedInSelection = false,
  themeConfig = CHAT_THEMES.default,
  colors = darkColors,
  onReply,
  onLongPress,
  onRetry,
  onPressMedia,
  onPressReply,
  onToggleReaction,
  onToggleSelect,
}: MessageBubbleProps) {
  const isMe = message.senderId === currentUserId;

  // Targeted Quote-Jumping & Search Highlight Pulse (mounts Animated.View only when highlighted)
  const isHighlighted = useIsMessageHighlighted(message.id);


  const handleLongPress = useCallback(() => {
    if (isSelectionMode) {
      if (Platform.OS !== 'web') {
        try {
          Haptics.selectionAsync();
        } catch {}
      }
      onToggleSelect?.(message.id);
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    onLongPress(message);
  }, [message, onLongPress, isSelectionMode, onToggleSelect]);

  const lastTap = React.useRef<{ id: string; at: number } | null>(null);
  const handlePress = useCallback(() => {
    if (!isSelectionMode) {
      const now = Date.now();
      if (lastTap.current?.id === message.id && now - lastTap.current.at < 290) {
        lastTap.current = null;
        onToggleReaction?.(message.id, '❤️');
      } else lastTap.current = { id: message.id, at: now };
      return;
    }
    if (isSelectionMode) {
      if (Platform.OS !== 'web') {
        try {
          Haptics.selectionAsync();
        } catch {}
      }
      onToggleSelect?.(message.id);
    }
  }, [isSelectionMode, onToggleSelect, message.id, onToggleReaction]);

  const handleRetry = useCallback(() => {
    onRetry(message.id);
  }, [message.id, onRetry]);

  const handleReactionPress = useCallback(
    (emoji: string) => {
      onToggleReaction?.(message.id, emoji);
    },
    [message.id, onToggleReaction]
  );

  const hasMedia = message.attachments && message.attachments.length > 0;
  const primaryAttachment = hasMedia ? message.attachments![0] : null;

  // Reaction entries computation
  const reactionEntries = React.useMemo(() => {
    if (!message.reactions) return [];
    return Object.entries(message.reactions).filter(([_, users]) => users.length > 0);
  }, [message.reactions]);

  return (
    <SwipeWrapper message={message} onReply={onReply} enabled={!isSelectionMode}>
      <View
        style={[
          styles.rowContainer,
          grouped && styles.grouped,
          isMe ? styles.rowMe : styles.rowOther,
          isSelected && styles.elevatedRow,
          isSelectedInSelection && styles.rowSelectedInSelection,
        ]}
      >
        {/* Telegram Multi-Selection Checkbox Pill */}
        {isSelectionMode && (
          <Pressable
            onPress={handlePress}
            style={[
              styles.selectionIndicator,
              isSelectedInSelection && {
                backgroundColor: themeConfig.accentHex,
                borderColor: themeConfig.accentHex,
              },
            ]}
            hitSlop={8}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isSelectedInSelection }}
          >
            {isSelectedInSelection && <Check size={13} color="#ffffff" strokeWidth={3} />}
          </Pressable>
        )}

        {/* Partner Avatar for Group Chats */}
        {!isMe && isGroupChat && (
          <View style={styles.avatarContainer}>
            {grouped ? <View style={styles.avatarImage}/> : message.sender.avatarUrl ? (
              <Image
                source={{ uri: message.sender.avatarUrl }}
                style={styles.avatarImage}
                contentFit="cover"
                cachePolicy="memory-disk"
                recyclingKey={message.sender.id}
              />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitial}>
                  {(message.sender.name || 'U').charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Message Bubble Content */}
        <View style={styles.bubbleCol}>
          {/* Sender Name in Group Chat */}
          {!isMe && isGroupChat && !grouped && (
            <Text style={[styles.groupSenderName, { color: themeConfig.accentHex }]} numberOfLines={1}>
              {message.sender.name}
            </Text>
          )}

          <Animated.View entering={message.isOptimistic ? FadeInDown.duration(animationDurations.cardHover) : undefined} style={isSelected ? styles.bubbleFocused : undefined}>
            <Pressable
              {...(Platform.OS === 'web' ? {onContextMenu:(e:{preventDefault:()=>void}) => {
                e.preventDefault();
                handleLongPress();
              }} : {})}
              onPress={handlePress}
              onLongPress={handleLongPress}
              delayLongPress={300}
              style={[
                styles.bubbleBase,
                isMe ? styles.bubbleMe : styles.bubbleOther,
                grouped && (isMe ? styles.joinMe : styles.joinOther),
                isSelected && styles.bubbleSelectedElevation,
                !isMe && {
                  backgroundColor: themeConfig.theirBubbleBg,
                  borderColor: themeConfig.theirBubbleBorder,
                  borderWidth: 1,
                },
              ]}
            >
              {/* Animated Highlight Pulse Overlay for Quote-Jumping & Search Focus */}
              {isHighlighted && <HighlightPulseOverlay />}

              {isMe ? (
                <LinearGradient
                  colors={themeConfig.myBubbleGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.gradientFill}
                >
                  {primaryAttachment ? (
                    <MediaMessage
                      message={message}
                      attachment={primaryAttachment}
                      isMe={isMe}
                      themeConfig={themeConfig}
                      onRetry={handleRetry}
                      onPressMedia={onPressMedia}
                    />
                  ) : (
                    <TextMessage
                      message={message}
                      isMe={isMe}
                      currentUserId={currentUserId}
                      themeConfig={themeConfig}
                      colors={colors}
                      onRetry={handleRetry}
                      onPressReply={onPressReply}
                      textColor={themeConfig.myBubbleText}
                    />
                  )}
                </LinearGradient>
              ) : (
                <View style={[styles.otherFill, { backgroundColor: themeConfig.theirBubbleBg }]}>
                  {primaryAttachment ? (
                    <MediaMessage
                      message={message}
                      attachment={primaryAttachment}
                      isMe={isMe}
                      themeConfig={themeConfig}
                      onRetry={handleRetry}
                      onPressMedia={onPressMedia}
                    />
                  ) : (
                    <TextMessage
                      message={message}
                      isMe={isMe}
                      currentUserId={currentUserId}
                      themeConfig={themeConfig}
                      colors={colors}
                      onRetry={handleRetry}
                      onPressReply={onPressReply}
                      textColor={themeConfig.theirBubbleText}
                    />
                  )}
                </View>
              )}
            </Pressable>
          </Animated.View>

          {/* Emoji Reaction Badges Pill Row */}
          {reactionEntries.length > 0 && (
            <View
              style={[
                styles.reactionsContainer,
                isMe ? styles.reactionsMe : styles.reactionsOther,
              ]}
            >
              {reactionEntries.map(([emoji, users]) => {
                const reactedByMe = users.includes(currentUserId);
                return (
                  <ReactionBadge
                    key={emoji}
                    emoji={emoji}
                    count={users.length}
                    hasReacted={reactedByMe}
                    onPress={handleReactionPress}
                    isMe={isMe}
                  />
                );
              })}
            </View>
          )}
        </View>
      </View>
    </SwipeWrapper>
  );
});

const styles = StyleSheet.create({
  grouped: { paddingTop: 0 },
  rowContainer: {
    width: '100%',
    paddingHorizontal: 12,
    paddingVertical: 3,
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowSelectedInSelection: {
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderRadius: 8,
  },
  selectionIndicator: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  elevatedRow: {
    zIndex: 9999,
    elevation: 9999,
  },
  elevatedBubble: {
    zIndex: 9999,
    elevation: 9999,
  },
  rowMe: {
    justifyContent: 'flex-end',
  },
  rowOther: {
    justifyContent: 'flex-start',
  },
  avatarContainer: {
    marginRight: 8,
    alignSelf: 'flex-end',
    marginBottom: 4,
  },
  avatarImage: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  avatarFallback: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#334155',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitial: {
    fontSize: 12,
    fontWeight: '600',
    color: '#cbd5e1',
  },
  bubbleCol: {
    maxWidth: '82%',
  },
  groupSenderName: {
    fontSize: 12,
    fontWeight: '600',
    color: '#38bdf8',
    marginBottom: 2,
    marginLeft: 6,
  },
  bubbleBase: {
    borderRadius: 21,
    overflow: 'hidden',
    position: 'relative',

  },
  bubbleFocused: {
    transform: [{ scale: 1.02 }],
    zIndex: 9999,
  },
  bubbleSelectedElevation: {
    ...Platform.select({
      web: {
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
      },
      default: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.45,
        shadowRadius: 16,
        elevation: 12,
      },
    }),
  },
  joinMe: { borderTopRightRadius: 6 },
  joinOther: { borderTopLeftRadius: 6 },
  bubbleMe: {
    borderBottomRightRadius: 4,
  },
  bubbleOther: {
    borderBottomLeftRadius: 4,
  },
  highlightOverlay: {
    backgroundColor: 'rgba(250, 204, 21, 0.45)', // Golden flash pulse
    zIndex: 99,
  },
  gradientFill: {
    width: '100%',
  },
  otherFill: {
    width: '100%',
    backgroundColor: '#1e293b',
  },
  reactionsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
  },
  reactionsMe: {
    justifyContent: 'flex-end',
  },
  reactionsOther: {
    justifyContent: 'flex-start',
  },
});
