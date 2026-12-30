import React from 'react';
import { Pressable, Text, View, StyleSheet, Platform } from 'react-native';
import * as Photos from 'expo-image-picker';
import * as Documents from 'expo-document-picker';
import { Camera, Images, FileText, ChartColumn } from 'lucide-react-native';
import { GlassSheet } from '@/src/components/common';
import { useTheme, spacing, radii } from '@/src/lib/theme';
import { useI18n } from '@/src/lib/i18n';
import { useToast } from '@/src/lib/ToastContext';
import type { Attachment } from '../../types/chat.types';

export function AttachmentPicker({visible,onClose,onSelectAttachment,onCreatePoll}: {
  visible:boolean; onClose:()=>void; onSelectAttachment:(item:Attachment)=>void; onCreatePoll?:()=>void;
}) {
  const {colors} = useTheme();
  const {t,isRTL} = useI18n();
  const {showToast} = useToast();
  const pick = async (type:'gallery'|'camera'|'files'|'poll') => {
    onClose();
    if (type === 'poll') return onCreatePoll?.();
    try {

      if (type === 'files') {
        const result = await Documents.getDocumentAsync({copyToCacheDirectory:true});
        if (result.canceled) return;
        const file = result.assets[0];
        onSelectAttachment({id:file.uri,type:'document',url:file.uri,fileName:file.name,fileSize:file.size,mimeType:file.mimeType});
        return;
      }
      if (type === 'camera' && Platform.OS !== 'web' && !(await Photos.requestCameraPermissionsAsync()).granted) {
        showToast(t('chat.photoError'),'error');
        return;
      }
      const launch = type === 'gallery' ? Photos.launchImageLibraryAsync : Photos.launchCameraAsync;
      const result = await launch({mediaTypes:['images'],quality:0.82});
      if (result.canceled) return;
      const photo = result.assets[0];
      onSelectAttachment({id:photo.uri,type:'image',url:photo.uri,width:photo.width,height:photo.height,
        fileName:photo.fileName ?? 'photo.jpg',fileSize:photo.fileSize,mimeType:photo.mimeType});
    } catch { showToast(t('chat.fileError'),'error'); }
  };
  return <GlassSheet open={visible} onClose={onClose} title={t('chat.attachment')}>
    <View style={[styles.row,{flexDirection:isRTL?'row-reverse':'row'}]}>
      {([['gallery',Images,colors.brandPink],['camera',Camera,colors.brandBlue],
        ['files',FileText,colors.brandGreen],['poll',ChartColumn,colors.brandAmber]] as const).map(([key,Icon,color]) =>
        <Pressable key={key} style={styles.item} onPress={() => void pick(key)}>
          <View style={[styles.icon,{backgroundColor:colors.glassPillBg}]}><Icon size={24} color={color}/></View>
          <Text style={{color:colors.textPrimary,textAlign:'center'}}>{t(`chat.${key}`)}</Text>
        </Pressable>)}
    </View>
  </GlassSheet>;
}
const styles = StyleSheet.create({
  row:{paddingVertical:spacing.md},item:{flex:1,alignItems:'center',gap:spacing.sm},
  icon:{padding:spacing.md,borderRadius:radii.xl},
});
