import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, View, Text, TextInput, StyleSheet, Pressable, Platform, ScrollView } from 'react-native';
import Animated, { FadeInDown, FadeOut, ZoomIn, useSharedValue, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Smile, Paperclip, Mic, X, Check } from 'lucide-react-native';
import { Image } from 'expo-image';
import { useTheme, spacing, radii, useChatTheme, CHAT_THEMES } from '@/src/lib/theme';
import { animationDurations } from '@/src/lib/animations';
import { useI18n } from '@/src/lib/i18n';
import { useAuthStore } from '@/src/store/authStore';
import { useChatStore } from '../../store/chatStore';
import { draftStorage } from '../../lib/draftStorage';
import type { Message, Attachment } from '../../types/chat.types';
import { AudioRecorder } from '../VoiceNote/AudioRecorder';
import { AudioPlayer } from '../VoiceNote/AudioPlayer';
import { SendButton } from './SendButton';
import { AttachmentPicker } from './AttachmentPicker';

export interface ChatInputProps {
  conversationId?: string;
  onSendMessage: (text: string, attachments?: Attachment[]) => void;
  replyingTo: Message | null;
  onClearReply: () => void;
  editingMessage?: Message | null;
  onClearEdit?: () => void;
  onSaveEdit?: (id:string,text:string)=>void;
  onCreatePoll?:()=>void;
  placeholder?:string;
  onTyping?:(action:'typing'|null)=>void;
  bottomInsetAnimatedStyle?:unknown;
  isAttachmentPickerOpen?:boolean;
  onSetAttachmentPickerOpen?:(open:boolean)=>void;
}
const emoji = ['❤️','😂','🔥','👏','😍','👍','🥹','😅','😊','🙌','🎉','😎','🤝','✨','😢','🙏','🤣','💯'];
// A zero-height or fully transparent tray skips color glyph rasterization in Chrome.
// Prime it behind the composer once, below one 8-bit alpha step.
const initialTrayOpacity = Platform.OS === 'web' ? 0.001 : 0;
const enter = FadeInDown.duration(animationDurations.cardHover);
const zoom = ZoomIn.duration(animationDurations.pressFeedback);
const exit = FadeOut.duration(animationDurations.pressFeedback);

const EmojiTray = React.memo(function EmojiTray({open,insert}:{open:boolean;insert:(symbol:string)=>void}) {
  const action = useRef(insert);
  React.useLayoutEffect(() => { action.current = insert; },[insert]);
  const progress = useSharedValue(initialTrayOpacity);
  useEffect(() => {
    progress.value = withTiming(open ? 1 : 0, {duration:animationDurations.pressFeedback});
  },[open,progress]);
  const motion = useAnimatedStyle(() => ({
    opacity:progress.value, transform:[{translateY:(1-progress.value)*8}],
  }));
  const items = React.useMemo(() => emoji.map(symbol =>
    <Pressable key={symbol} disabled={!open} accessibilityLabel={symbol} style={styles.button} onPress={() => action.current(symbol)}>
      <Text style={styles.symbol}>{symbol}</Text>
    </Pressable>),[open]);
  return <Animated.View style={[open ? styles.expanded : styles.collapsed,motion]}
    accessibilityElementsHidden={!open} pointerEvents={open?'auto':'none'} aria-hidden={!open}>
    <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}>
      {items}
    </ScrollView>
  </Animated.View>;
});

export const ChatInput = React.memo(function ChatInput(props:ChatInputProps) {
  const {conversationId, editingMessage: edit, replyingTo: reply, onTyping} = props;
  const {colors} = useTheme();
  const {chatTheme} = useChatTheme();
  const accent = (CHAT_THEMES[chatTheme] ?? CHAT_THEMES.default).accentHex;
  const {t,isRTL} = useI18n();
  const bottom = useSafeAreaInsets().bottom;
  const user = useAuthStore(s => s.me.id);
  const key = user + ':' + conversationId;
  const [draft,setDraft] = useState(() => draftStorage.getDraft(key));
  const pendingDraft = useRef<string | null>(null);
  const [height,setHeight] = useState(44);
  const [editing,setEditing] = useState('');
  const [attachment,attach] = useState<Attachment>();
  const [trayReady,prepareTray] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (typeof requestIdleCallback !== 'function') {
      const timer = setTimeout(() => prepareTray(true), animationDurations.sceneEntrance);
      return () => clearTimeout(timer);
    }
    const id = requestIdleCallback(() => prepareTray(true));
    return () => cancelIdleCallback(id);
  }, []);
  const [mode,show] = useState<'emoji'|'record'|'attach'>();
  const field = useRef<React.ElementRef<typeof TextInput>>(null);
  const typing = useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const selection = useRef({start:draft.length,end:draft.length});
  const text = edit ? editing : draft;
  const file = edit ? undefined : attachment;
  const ready = !!text.trim() || !!file;
  const row = isRTL ? styles.reverse : styles.normal;
  const align = isRTL ? styles.right : styles.left;
  const cancel = useCallback(() => show(undefined),[]);
  useEffect(() => {
    if (edit) setEditing(edit.text);
    if (edit || reply) { cancel(); field.current?.focus(); }
  },[edit,reply,cancel]);
  useEffect(() => () => {clearTimeout(typing.current);},[]);
  useEffect(() => {
    const timer = setTimeout(() => draftStorage.saveDraft(key,draft),300);
    return () => clearTimeout(timer);
  },[draft,key]);
  useEffect(() => () => {
    if (pendingDraft.current !== null) draftStorage.saveDraft(key,pendingDraft.current);
  },[key]);
  const change = (value:string) => {
    if (edit) return setEditing(value);
    pendingDraft.current = value;
    setDraft(value);

    if (!typing.current) onTyping?.('typing');
    clearTimeout(typing.current);
    typing.current = setTimeout(() => {typing.current = undefined;onTyping?.(null);},1800);
  };
  const submit = () => {
    if (!ready) return;
    if (edit) {
      props.onSaveEdit?.(edit.id,text.trim());
      props.onClearEdit?.();
      return;
    }
    clearTimeout(typing.current);
    typing.current = undefined;
    pendingDraft.current = null;
    draftStorage.clearDraft(key);
    if (file?.type === 'audio') useChatStore.getState().stopAudio();
    props.onSendMessage(text.trim(),file?[file]:undefined);
    onTyping?.(null);
    props.onClearReply();
    setDraft('');
    attach(undefined);
    cancel();
  };
  const insert = (symbol:string) => {
    const {start,end} = selection.current;
    const pos = Math.min(start,text.length) + symbol.length;
    change(text.slice(0,start)+symbol+text.slice(end));
    selection.current = {start:pos,end:pos};
    requestAnimationFrame(() => field.current?.setSelection(pos,pos));
  };
  return <View style={[styles.shell,{paddingBottom:Math.max(bottom,spacing.sm)}]}>
    <View style={[styles.card,{backgroundColor:colors.glassThickBg,borderColor:colors.glassBorderStrong}]}>
      {(edit || reply) && <Animated.View entering={enter} exiting={exit} style={[styles.preview,row,{borderColor:accent}]}>
        <View style={styles.fill}>
          <Text style={[align,{color:accent}]} numberOfLines={1}>{edit?t('chat.editAction'):t('chat.replyingTo',{name:reply?.sender.name ?? ''})}</Text>
          <Text style={[align,{color:colors.textSecondary}]} numberOfLines={1}>{(edit || reply)?.text || t('chat.attachment')}</Text>
        </View>
        <Pressable hitSlop={10} onPress={edit?props.onClearEdit:props.onClearReply}><X size={18} color={colors.textSecondary}/></Pressable>
      </Animated.View>}
      {file && <Animated.View entering={enter} style={[styles.preview,row,{borderColor:accent}]}>
        {file.type==='image' && <Image source={file.url} style={styles.thumb}/>}
        {file.type==='audio'? <AudioPlayer messageId={file.id} url={file.url} duration={file.duration}/> :
          <Text numberOfLines={1} style={[styles.fill,align,{color:colors.textPrimary}]}>{file.fileName}</Text>}
        <Pressable hitSlop={10} onPress={() => {useChatStore.getState().stopAudio();attach(undefined);}}><X size={18} color={colors.textPrimary}/></Pressable>
      </Animated.View>}
      {trayReady && <EmojiTray open={mode==='emoji'} insert={insert}/>}
      <View style={[styles.dock,row]}>
        {mode==='record' ? <AudioRecorder cancel={cancel} finish={a => {attach(a);cancel();}}/> : <>
          {!edit && !file && <Pressable style={styles.button} accessibilityLabel={t('chat.attachment')} onPress={() => {Keyboard.dismiss();show('attach');}}>
            <Paperclip color={colors.textSecondary} size={21}/></Pressable>}
          <TextInput ref={field} multiline onContentSizeChange={e => setHeight(Math.ceil(Math.min(124,Math.max(44,e.nativeEvent.contentSize.height))))} value={text} onChangeText={change} placeholder={props.placeholder ?? t('chat.typeMessage')}
            placeholderTextColor={colors.textTertiary} onSelectionChange={e => {selection.current=e.nativeEvent.selection;}}
            onKeyPress={e => {
              const event=e.nativeEvent as typeof e.nativeEvent & {shiftKey?:boolean;isComposing?:boolean};
              if(Platform.OS==='web' && event.key==='Enter' && !event.shiftKey && !event.isComposing){e.preventDefault();submit();}
            }}
            style={[styles.input,align,{height:text?height:44,color:colors.textPrimary,writingDirection:'auto'}]}/>
          <Pressable style={styles.button} accessibilityLabel={t('chat.emoji')} onPress={() => {prepareTray(true);show(mode==='emoji'?undefined:'emoji');}}>
            <Smile size={22} color={mode==='emoji'?accent:colors.textSecondary}/></Pressable>
          <Animated.View key={ready?'send':'idle'} entering={zoom}>
            {edit ? <Pressable disabled={!ready} style={styles.button} onPress={submit}><Check size={23} color={ready?accent:colors.textTertiary}/></Pressable> :
              ready ? <SendButton onPress={submit} accentColor={accent}/> :
              <Pressable style={[styles.button,{backgroundColor:colors.glassPillBg}]} accessibilityLabel={t('chat.record')}
                onPress={() => {Keyboard.dismiss();useChatStore.getState().stopAudio();show('record');}}>
                <Mic size={22} color={accent}/></Pressable>}
          </Animated.View>
        </>}
      </View>
    </View>
    {mode==='attach' && <AttachmentPicker visible onClose={cancel} onSelectAttachment={attach} onCreatePoll={props.onCreatePoll}/>}
  </View>;
});
const styles = StyleSheet.create({
  expanded: {height:44},
  collapsed: Platform.OS === 'web'
    ? {height:44,position:'absolute',bottom:0,left:spacing.xs,right:spacing.xs}
    : {height:0,overflow:'hidden'},
  shell:{paddingHorizontal:spacing.md,paddingTop:spacing.xs},card:{borderWidth:1,borderRadius:radii.xl,padding:spacing.xs},
  normal:{flexDirection:'row'},reverse:{flexDirection:'row-reverse'},left:{textAlign:'left'},right:{textAlign:'right'},
  dock:{alignItems:'flex-end'},button:{alignItems:'center',justifyContent:'center',width:42,height:44,borderRadius:22},
  preview:{gap:spacing.sm,alignItems:'center',paddingHorizontal:spacing.md,paddingVertical:spacing.sm,borderStartWidth:2,margin:spacing.sm},
  thumb:{width:44,height:44,borderRadius:radii.md},fill:{flex:1},symbol:{fontSize:24},
  input:{flex:1,minHeight:44,maxHeight:124,fontSize:16,lineHeight:22,paddingVertical:11,paddingHorizontal:spacing.xs,textAlignVertical:'center'},
});
