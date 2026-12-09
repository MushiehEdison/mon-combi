import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';
import { useTheme } from '@/theme/provider';
import { AppText, Button, Screen, TextField } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useSession } from '@/providers/SessionProvider';
import { supabase } from '@/services/supabase';
import { spacing } from '@/theme/tokens';
export default function RequestReportRoute(){const{id,type}=useLocalSearchParams<{id:string;type?:string}>();const{user,fakeSession}=useSession();const{t}=useTranslation();const{colors}=useTheme();const[message,setMessage]=useState('');const[busy,setBusy]=useState(false);useUpdateReloadBlocker('request-report-form', busy || Boolean(message.trim()));const reportType=type==='objet_perdu'?'objet_perdu':'probleme';
 // DEV-BYPASS: remove before launch
 const submit=async()=>{if(!id||!message.trim())return;if(fakeSession){setBusy(true);setBusy(false);Alert.alert(`${t('requests.reportSent')} (simulé)`);router.back();return;}if(!supabase||!user)return;setBusy(true);const{error}=await supabase.from('reports').insert({user_id:user.id,request_id:id,type:reportType,message:message.trim()});setBusy(false);if(error)Alert.alert(t('requests.errorTitle'),t('requests.reportError'));else{Alert.alert(t('requests.reportSent'));router.back();}};
 return <Screen style={styles.screen}><ScreenHeader back title={t(reportType==='probleme'?'requests.reportProblem':'requests.lostItem')}/><ScrollView contentContainerStyle={styles.body}><AppText style={{color:colors.textMuted}}>{t('requests.reportHint')}</AppText><TextField label={t('requests.reportMessage')} value={message} onChangeText={setMessage} multiline maxLength={2000} textAlignVertical="top" style={{minHeight:140,paddingTop:spacing.x3}}/><Button loading={busy} disabled={!message.trim()} onPress={()=>void submit()}>{t('requests.sendReport')}</Button></ScrollView></Screen>;
}
const styles=StyleSheet.create({screen:{padding:spacing.x4,gap:spacing.x4},body:{gap:spacing.x4}});
