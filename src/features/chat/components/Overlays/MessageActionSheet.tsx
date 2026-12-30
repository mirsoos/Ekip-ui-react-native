import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, Share } from 'react-native';
import { CornerUpLeft, Copy, Trash2, RefreshCw, Pencil, Pin, Forward, CheckCircle2, Share2 } from 'lucide-react-native';
import { GlassSheet } from '@/src/components/common';
import { useTheme, spacing, radii } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import type { Message, BubbleLayout } from '../../types/chat.types';

export interface MessageActionSheetProps {
  visible: boolean;
  message: Message | null;
  bubbleLayout?: BubbleLayout | null;
  currentUserId?: string;
  onClose: () => void;
  onSelectReaction: (messageId: string, emoji: string) => void;
  onReply: (message: Message) => void;
  onCopyText: (text: string) => void;
  onRetry: (messageId: string) => void;
  onDelete: (messageId: string) => void;
  onEditMessage?: (message: Message) => void;
  onPinMessage?: (message: Message) => void;
  onForwardMessage?: (message: Message) => void;
  onSelectMessage?: (message: Message) => void;
  onDeleteForEveryone?: (messageId: string) => void;
}

const EDIT_TIME_LIMIT_MS = 15 * 60 * 1000;

export const MessageActionSheet = React.memo(function MessageActionSheet(props:MessageActionSheetProps) {
  const { t, isRTL } = useI18n();
  const { colors } = useTheme();
  const { message:m, onClose } = props;
  const [opened] = React.useState(() => Date.now());
  if (!m || !props.visible) return null;
  const editable = props.currentUserId === m.senderId && opened - m.createdAt <= EDIT_TIME_LIMIT_MS;
  const row = isRTL ? styles.reverse : styles.normal;
  const actions = [
    {icon:CornerUpLeft,label:t('chat.reply'),run:()=>props.onReply(m),hidden:!!m.poll},
    {icon:Copy,label:t('chat.copy'),run:()=>props.onCopyText(m.text),hidden:!m.text},
    {icon:Forward,label:t('chat.forward'),run:()=>props.onForwardMessage?.(m),hidden:!!m.poll},
    {icon:Pin,label:t(m.isPinned?'chat.unpinAction':'chat.pinAction'),run:()=>props.onPinMessage?.(m)},
    {icon:Pencil,label:t('chat.editAction'),run:()=>props.onEditMessage?.(m),hidden:!editable || !!m.poll || !m.text},
    {icon:CheckCircle2,label:t('chat.selectAction'),run:()=>props.onSelectMessage?.(m),hidden:!!m.poll},
    {icon:Share2,label:t('chat.shareText'),run:()=>void Share.share({message:m.text}).catch(()=>{}),hidden:!m.text},
    {icon:RefreshCw,label:t('chat.retry'),run:()=>props.onRetry(m.id),hidden:m.status!=='FAILED'},
    {icon:Trash2,label:t('chat.delete'),run:()=>props.onDelete(m.id),danger:true},
  ];
  return <GlassSheet open onClose={onClose} title={m.sender.name}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.emojis}>
      {['❤️','👍','🔥','😂','😍','👏','😢','😮','🙏','🎉'].map(emoji =>
        <Pressable key={emoji} style={[styles.emoji,m.reactions?.[emoji]?.includes(props.currentUserId ?? '') &&
          {backgroundColor:colors.glassPillBg}]} onPress={()=>{onClose();props.onSelectReaction(m.id,emoji);}}>
          <Text style={styles.symbol}>{emoji}</Text>
        </Pressable>)}
    </ScrollView>
    <View style={[styles.grid,row]}>
      {actions.filter(a=>!a.hidden).map(({icon:Icon,label,run,danger}) =>
        <Pressable key={label} onPress={()=>{onClose();run();}} style={({pressed})=>[styles.action,row,
          {backgroundColor:pressed?colors.glassCardHoverBg:colors.glassPillBg}]}>
          <Icon size={18} color={danger?colors.danger:colors.brandPink}/>
          <Text style={[styles.label,{color:danger?colors.danger:colors.textPrimary}]}>{label}</Text>
        </Pressable>)}
    </View>
  </GlassSheet>;
});
const styles=StyleSheet.create({
  grid:{flexWrap:'wrap',justifyContent:'space-between',rowGap:spacing.sm},
  normal:{flexDirection:'row'},reverse:{flexDirection:'row-reverse'},
  action:{width:'49%',alignItems:'center',gap:spacing.sm,minHeight:48,padding:spacing.md,borderRadius:radii.lg},
  label:{flexShrink:1},emojis:{paddingBottom:spacing.md},emoji:{padding:spacing.sm,borderRadius:radii.xl},symbol:{fontSize:26},
});
