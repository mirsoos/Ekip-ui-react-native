import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet } from 'react-native';
import { X } from 'lucide-react-native';
import { GlassSheet } from '@/src/components/common';
import { GlassButton } from '@/src/components/glass';
import { LiquidGlassToggle } from '@/src/components/common/LiquidGlassToggle';
import { useTheme, spacing, radii } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useChatStore } from '../../store/chatStore';

export function PollComposer({close,conversationId}:{close:()=>void;conversationId:string}) {
  const {colors} = useTheme();
  const {t,isRTL} = useI18n();
  const [question,ask] = useState('');
  const [options,change] = useState(['','']);
  const [multiple,toggle] = useState(false);
  const answers = options.map(s => s.trim()).filter(Boolean);
  const valid = question.trim() && answers.length >= 2 && new Set(answers).size === answers.length;
  const inputStyle = [styles.input,{backgroundColor:colors.glassInputBg,color:colors.textPrimary},
    isRTL ? styles.right : styles.left];
  const row = [styles.row,isRTL ? styles.reverse : styles.normal];
  return <GlassSheet open title={t('chat.poll')} onClose={close}>
    <ScrollView keyboardShouldPersistTaps="handled" style={styles.list}>
      <TextInput style={inputStyle} value={question} onChangeText={ask} maxLength={200}
        placeholder={t('chat.question')} placeholderTextColor={colors.textTertiary}/>
      {options.map((item,i) => <View key={i} style={row}>
        <TextInput value={item} style={inputStyle} onChangeText={value => change(options.map((v,j)=>j===i?value:v))}
          maxLength={90} placeholder={t('chat.option',{count:i+1})} placeholderTextColor={colors.textTertiary}/>
        {options.length>2 && <Pressable hitSlop={8} onPress={()=>change(options.filter((_,j)=>j!==i))}><X size={18} color={colors.textSecondary}/></Pressable>}
      </View>)}
      {options.length<8 && <GlassButton variant="secondary" onPress={()=>change([...options,''])}>{t('chat.addOption')}</GlassButton>}
    </ScrollView>
    <View style={row}><Text style={{color:colors.textPrimary}}>{t('chat.multiple')}</Text>
      <LiquidGlassToggle checked={multiple} onChange={toggle} size="sm"/></View>
    <Text style={[styles.note,{color:colors.textSecondary}]}>{t('chat.localPoll')}</Text>
    <GlassButton disabled={!valid} onPress={()=>{
      if(!valid) return;
      void useChatStore.getState().sendPollMessage(conversationId,question,answers,false,multiple);
      close();
    }}>{t('chat.createPoll')}</GlassButton>
  </GlassSheet>;
}
const styles=StyleSheet.create({
  row:{alignItems:'center',justifyContent:'space-between',gap:spacing.md,marginVertical:spacing.sm},
  reverse:{flexDirection:'row-reverse'},normal:{flexDirection:'row'},right:{textAlign:'right'},left:{textAlign:'left'},
  input:{flexGrow:1,flexShrink:1,padding:spacing.md,borderRadius:radii.md},list:{maxHeight:290},
  note:{textAlign:'center',marginVertical:spacing.sm},
});
