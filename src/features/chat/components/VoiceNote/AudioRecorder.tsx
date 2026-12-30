import React, { useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { AudioModule, useAudioRecorder, useAudioRecorderState, RecordingPresets, setAudioModeAsync } from 'expo-audio';
import { Trash2, Check, Mic } from 'lucide-react-native';
import { useTheme, spacing } from '@/src/lib/theme';
import { useToast } from '@/src/lib/ToastContext';
import { useI18n } from '@/src/lib/i18n';
import type { Attachment } from '../../types/chat.types';

export function AudioRecorder({cancel, finish}:{cancel:()=>void;finish:(a:Attachment)=>void}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder,250);
  const { colors } = useTheme();
  const { t } = useI18n();
  const { showToast } = useToast();
  const [busy,setBusy] = useState(false);
  const alive = useRef(false);
  useEffect(() => {
    let disposed = false;
    alive.current = true;
    const start = async () => {
      if (!(await AudioModule.requestRecordingPermissionsAsync()).granted) throw Error();
      if (disposed) return;
      await setAudioModeAsync({allowsRecording:true,playsInSilentMode:true});
      if (disposed) return;
      await recorder.prepareToRecordAsync();
      if (!disposed) recorder.record();
    };
    void start().catch(() => {
      if (!disposed) { showToast(t('chat.micError'),'error'); cancel(); }
    });
    const sub = AppState.addEventListener('change',s => { if (s === 'background') cancel(); });
    return () => {
      disposed = true;
      alive.current = false;
      sub.remove();
      void setAudioModeAsync({allowsRecording:false}).catch(() => {});
    };
  },[recorder,cancel,showToast,t]);
  const stop = async () => {
    if (busy || !state.isRecording) return;
    setBusy(true);
    try {
      const duration = Math.max(1,Math.round(state.durationMillis/1000));
      await recorder.stop();
      if (!alive.current) return;
      if (!recorder.uri) throw Error();
      const web = Platform.OS === 'web';
      finish({id:'voice_'+Date.now(),type:'audio',url:recorder.uri,duration,
        fileName:web?'voice.webm':'voice.m4a',mimeType:web?'audio/webm':'audio/mp4'});
    } catch { if (alive.current) { showToast(t('chat.micError'),'error');cancel(); } }
  };
  const seconds = Math.floor(state.durationMillis/1000);
  return <View style={styles.row}>
    <Pressable accessibilityLabel={t('common.cancel')} onPress={cancel} hitSlop={10}><Trash2 size={21} color={colors.danger}/></Pressable>
    <Mic size={18} color={colors.brandPink}/>
    <Text style={[styles.time,{color:colors.textPrimary}]}>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</Text>
    <Pressable disabled={busy || !state.isRecording} accessibilityLabel={t('chat.doneRecording')} onPress={stop} hitSlop={10}>
      <Check size={24} color={colors.brandGreen}/>
    </Pressable>
  </View>;
}
const styles = StyleSheet.create({ row:{flexDirection:'row',flex:1,alignItems:'center',gap:spacing.lg,paddingHorizontal:spacing.md,height:46},
  time:{flex:1,fontVariant:['tabular-nums']} });
