import React, { useState } from 'react';
import { Pressable, Text, TextInput, StyleSheet, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { CheckCircle2, FileText, Link2, Pin, Images } from 'lucide-react-native';
import { GlassSheet } from '@/src/components/common';
import { GlassButton, GlassAvatar } from '@/src/components/glass';
import { useTheme, spacing, radii } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useConversationPages } from '../services/conversationQueries';
import { useChatStore, useConversationMessageIds } from '../store/chatStore';
import { useAuthStore } from '@/src/store/authStore';
import type { Message } from '../types/chat.types';

const tabs = { media: Images, links: Link2, files: FileText, pins: Pin };
type Tab = keyof typeof tabs;
const keys = Object.keys(tabs) as Tab[];
type Props = { conversationId: string; close: () => void };

function Filter({ value, change }: { value: string; change: (s: string) => void }) {
  const { colors } = useTheme();
  const { t, isRTL } = useI18n();
  return <TextInput value={value} onChangeText={change} placeholder={t('chat.searchPlaceholder')}
    placeholderTextColor={colors.textTertiary} style={[styles.input, { backgroundColor: colors.glassInputBg,
      color: colors.textPrimary, textAlign: isRTL ? 'right' : 'left' }]} />;
}

export function CollectionSheet({ conversationId, close }: Props) {
  const { colors } = useTheme();
  const { t, isRTL } = useI18n();
  const [tab, choose] = useState<Tab>('media');
  const ids = useConversationMessageIds(conversationId);
  const messages = useChatStore(s => s.messages);
  const rows = React.useMemo(() => ids.flatMap(id => {
    const m = messages[id];
    if (!m) return [];
    const file = m.attachments?.find(a => ['audio', 'document'].includes(a.type));
    const photo = m.attachments?.find(a => ['image','video','gif'].includes(a.type));
    const link = m.text.match(/https?:\/\/[^\s]+/i)?.[0];
    const match = { media: photo, links: link, files: file, pins: m.isPinned }[tab];
    if (!match) return [];
    return [{ id, name: m.sender.name, label: (tab === 'links' ? link : tab === 'files' ? file?.fileName : m.text)
      || photo?.fileName || t('chat.attachment'), uri: photo?.thumbnailUrl || (photo?.type === 'image' ? photo.url : undefined) }];
  }), [ids, messages, tab, t]);
  const Icon = tabs[tab];
  const row = isRTL ? styles.reverse : styles.normal;
  return <GlassSheet open onClose={close} title={t('chat.library')}>
    <View style={[styles.tabs, row]}>
      {keys.map(key => {
        const Glyph = tabs[key];
        const color = key === tab ? colors.brandPink : colors.textSecondary;
        return <Pressable key={key} accessibilityRole="tab" accessibilityState={{selected: key === tab}}
          onPress={() => choose(key)} style={[styles.tab, key === tab && {backgroundColor: colors.glassPillBg}]}>
          <Glyph size={18} color={color}/><Text style={{color}}>{t(`chat.${key}`)}</Text>
        </Pressable>;
      })}
    </View>
    <View style={styles.list}>
      <FlashList data={rows} keyExtractor={item => item.id} keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={[styles.empty,{color: colors.textSecondary}]}>{t('chat.emptyTab')}</Text>}
        renderItem={({item}: {item: typeof rows[number]}) => <Pressable style={[styles.row,row,{borderColor:colors.divider}]} onPress={() => {
          close();
          useChatStore.getState().requestJumpToMessage(conversationId,item.id);
        }}>
          {item.uri ? <Image recyclingKey={item.id} source={item.uri} cachePolicy="memory-disk" style={styles.thumb}/> :
            <Icon size={20} color={colors.brandPink}/>}
          <View style={styles.fill}>
            <Text numberOfLines={1} style={{color:colors.textSecondary,textAlign:isRTL?'right':'left'}}>{item.name}</Text>
            <Text numberOfLines={1} style={{color:colors.textPrimary,textAlign:isRTL?'right':'left'}}>{item.label}</Text>
          </View>
        </Pressable>}/>
    </View>
  </GlassSheet>;
}

export function ForwardSheet({ conversationId, close, ids }: Props & { ids: string[] }) {
  const { colors } = useTheme();
  const { t, isRTL } = useI18n();
  const user = useAuthStore(s => s.me.id);
  const [query, change] = useState('');
  const [selected, select] = useState<string[]>([]);
  const [cursors, setCursors] = useState<(string|undefined)[]>([undefined]);
  const pages = useConversationPages(user,cursors);
  const last = pages.at(-1);
  const next = last?.data?.nextCursor;
  const items = [...new Map(pages.flatMap(p => p.data?.items ?? []).map(c => [c.id,c])).values()]
    .filter(c => c.id !== conversationId && c.title.toLowerCase().includes(query.trim().toLowerCase()));
  const sending = React.useRef(false);
  const submit = () => {
    if (sending.current || !selected.length) return;
    sending.current = true;
    const state = useChatStore.getState();
    const messages = ids.map(id => state.messages[id]).filter((m): m is Message => !!m)
      .sort((a,b) => a.createdAt - b.createdAt);
    close();
    state.exitSelectionMode();
    void state.forwardMessages(selected,messages);
  };
  return <GlassSheet open onClose={close} title={t('chat.forward')}>
    <Filter value={query} change={change}/>
    <View style={styles.list}>
      <FlashList data={items} keyExtractor={item => item.id} keyboardShouldPersistTaps="handled"
        ListEmptyComponent={last?.isLoading ? null : <Text style={[styles.empty,{color:colors.textSecondary}]}>{t('chat.noTarget')}</Text>}
        ListFooterComponent={next && last?.data?.hasMore && !cursors.includes(next) ?
          <GlassButton variant="secondary" onPress={() => setCursors([...cursors,next])}>{t('chat.more')}</GlassButton> : null}
        renderItem={({item}: {item: typeof items[number]}) => {
          const active = selected.includes(item.id);
          return <Pressable accessibilityRole="checkbox" accessibilityState={{checked:active}}
            onPress={() => select(active ? selected.filter(id => id !== item.id) : [...selected,item.id])}
            style={[styles.row,isRTL ? styles.reverse : styles.normal,{borderColor:colors.divider}]}>
            <GlassAvatar name={item.title} src={item.avatar_url} size={38}/>
            <Text style={[styles.fill,{color:colors.textPrimary,textAlign:isRTL?'right':'left'}]} numberOfLines={1}>{item.title}</Text>
            <CheckCircle2 size={21} color={active ? colors.brandPink : colors.textTertiary}/>
          </Pressable>;
        }}/>
    </View>
    <GlassButton disabled={!selected.length} onPress={submit}>{t('chat.forwardConfirm',{count:selected.length})}</GlassButton>
  </GlassSheet>;
}

const styles = StyleSheet.create({
  row:{alignItems:'center',gap:spacing.md,paddingVertical:spacing.sm,borderBottomWidth:StyleSheet.hairlineWidth,minHeight:58},
  tabs:{gap:spacing.xs,marginBottom:spacing.sm}, tab:{flex:1,paddingVertical:spacing.sm,alignItems:'center',gap:spacing.xs,borderRadius:radii.md},
  thumb:{width:44,height:44,borderRadius:radii.md}, list:{height:280},fill:{flex:1},
  input:{padding:spacing.md,borderRadius:radii.lg},empty:{textAlign:'center',padding:spacing.xl},
  normal:{flexDirection:'row'},reverse:{flexDirection:'row-reverse'},
});
