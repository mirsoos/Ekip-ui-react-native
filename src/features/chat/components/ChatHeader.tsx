import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Search, MoreHorizontal, Images, Trash2, Bell, BellOff } from 'lucide-react-native';
import { GlassAvatar, GlassButton } from '@/src/components/glass';
import { FloatingGlassHeader } from '@/src/components/common/FloatingGlassHeader';
import { GlassSheet } from '@/src/components/common';
import { useTheme, spacing, radii } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import type { Conversation } from '@/src/types/database';
import { useChatStore } from '../store/chatStore';
import { CollectionSheet } from './ConversationTools';

export const ChatHeader = React.memo(function ChatHeader({ conversation, onBack, onOpenMenu }: {
  conversation: Conversation; onBack: () => void; onOpenMenu?: () => void;
}) {
  const { colors } = useTheme();
  const { t, isRTL } = useI18n();
  const [panel, setPanel] = useState<'menu'|'library'|'clear'>();
  const [muted, mute] = useState(false);
  const close = () => setPanel(undefined);
  const search = () => useChatStore.getState().setSearchBarOpen(true);
  const direction = isRTL ? styles.reverse : styles.normal;
  const online = conversation.type === 'direct' && !!conversation.user?.is_online;
  const actions = [
    { icon: Images, name: t('chat.library'), run: () => setPanel('library') },
    { icon: muted ? Bell : BellOff, name: t(muted ? 'chat.unmuteLocal' : 'chat.muteLocal'),
      run: () => { mute(!muted); close(); } },
    { icon: Trash2, name: t('chat.clearLocal'), run: () => setPanel('clear'), danger: true },
  ];
  return <>
    <FloatingGlassHeader onBack={onBack}
      leading={<Pressable onPress={() => setPanel('library')} accessibilityLabel={t('chat.library')}>
        <GlassAvatar user={conversation.user} src={conversation.avatar_url} name={conversation.title} size={38} online={online}/>
      </Pressable>}
      title={conversation.title}
      subtitle={conversation.type === 'group' ? t('chat.channel') : online ? t('chat.online') : conversation.user?.username ? '@' + conversation.user.username : undefined}
      trailing={<View style={[styles.tools,direction,{backgroundColor:colors.glassPillBg,borderColor:colors.glassBorder}]}>
        <Pressable style={styles.button} accessibilityLabel={t('chat.find')} onPress={search}>
          <Search size={19} color={colors.textPrimary}/>
        </Pressable>
        <Pressable style={styles.button} accessibilityLabel={t('chat.more')} onPress={onOpenMenu ?? (() => setPanel('menu'))}>
          {muted ? <BellOff size={18} color={colors.textSecondary}/> : <MoreHorizontal size={22} color={colors.textPrimary}/>}
        </Pressable>
      </View>}/>
    {panel === 'library' && <CollectionSheet conversationId={conversation.id} close={close}/>}
    <GlassSheet open={panel === 'menu' || panel === 'clear'} onClose={() => setPanel(current => current === 'library' ? current : undefined)} title={conversation.title}>
      {panel === 'clear' ? <View style={styles.confirm}>
        <Text style={{color:colors.textPrimary,textAlign:'center'}}>{t('chat.confirmClear')}</Text>
        <GlassButton onPress={() => { useChatStore.getState().clearConversation(conversation.id); close(); }}>{t('chat.delete')}</GlassButton>
        <GlassButton variant="secondary" onPress={close}>{t('common.cancel')}</GlassButton>
      </View> : actions.map(({icon: Icon,name,run,danger}) => <Pressable key={name}
        style={[styles.item,direction,{borderColor:colors.divider}]} onPress={run}>
        <Icon size={20} color={danger ? colors.danger : colors.brandPink}/>
        <Text style={{color:danger ? colors.danger : colors.textPrimary}}>{name}</Text>
      </Pressable>)}
    </GlassSheet>
  </>;
});

const styles = StyleSheet.create({
  tools:{alignItems:'center',borderRadius:radii.xl,borderWidth:StyleSheet.hairlineWidth},
  button:{width:38,height:38,alignItems:'center',justifyContent:'center'},
  normal:{flexDirection:'row'},reverse:{flexDirection:'row-reverse'},
  item:{alignItems:'center',paddingVertical:spacing.lg,gap:spacing.md,borderBottomWidth:StyleSheet.hairlineWidth},
  confirm:{gap:spacing.md},
});
