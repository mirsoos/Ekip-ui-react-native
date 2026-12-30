import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Pause, Play } from 'lucide-react-native';
import { useTheme, spacing } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useChatStore } from '../../store/chatStore';

type Props = {messageId:string;url?:string;duration?:number;waveform?:number[];isMe?:boolean};
const clock = (s:number) => Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');

export const AudioPlayer = React.memo(function AudioPlayer(props:Props) {
  const active = useChatStore(s => s.activeAudioMessageId === props.messageId);
  const { colors } = useTheme();
  const { t } = useI18n();
  const color = props.isMe ? colors.white : colors.textPrimary;
  if (active && props.url) return <Playback key={props.url} url={props.url} color={color}/>;
  return <Pressable style={styles.row} accessibilityLabel={t('chat.play')} disabled={!props.url}
    onPress={() => useChatStore.setState({activeAudioMessageId:props.messageId})}>
    <Play color={color} size={20}/>
    <View style={[styles.track,{backgroundColor:color,opacity:0.35}]}/>
    <Text style={{color}}>{props.duration ? clock(props.duration) : t('chat.play')}</Text>
  </Pressable>;
});

function Playback({url,color}:{url:string;color:string}) {
  const player = useAudioPlayer(url,{updateInterval:250});
  const status = useAudioPlayerStatus(player);
  const [speed, setSpeed] = useState(1);
  const {t} = useI18n();
  const [width, measure] = useState(0);
  React.useEffect(() => {
    if (status.isLoaded) player.play();
  },[player,status.isLoaded]);
  const toggle = async () => {
    if (status.playing) return player.pause();
    if (status.duration && status.currentTime >= status.duration - 0.1) await player.seekTo(0);
    player.play();
  };
  return <View style={styles.row}>
    <Pressable accessibilityLabel={t(status.playing?'chat.pause':'chat.play')} hitSlop={6} onPress={toggle}>
      {status.playing ? <Pause color={color} size={20}/> : <Play color={color} size={20}/>}
    </Pressable>
    <Pressable style={[styles.track,{backgroundColor:color}]} hitSlop={8} onLayout={e => measure(e.nativeEvent.layout.width)}
      onPress={e => { if(width) void player.seekTo(status.duration*Math.max(0,Math.min(1,e.nativeEvent.locationX/width))); }}>
      <View style={[styles.cursor,{backgroundColor:color,left:status.duration ? Math.min(width,status.currentTime/status.duration*width) : 0}]}/>
    </Pressable>
    <Text style={{color}}>{clock(status.currentTime || 0)}</Text>
    <Pressable hitSlop={5} onPress={() => {const next = speed===2?1:speed+0.5;player.setPlaybackRate(next);setSpeed(next);}}>
      <Text style={{color}}>{speed}×</Text>
    </Pressable>
  </View>;
}
const styles = StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:spacing.sm,minHeight:40,width:190,maxWidth:'100%'},
  track:{flex:1,height:2}, cursor:{position:'absolute',top:-4,width:10,height:10,borderRadius:5},
});
