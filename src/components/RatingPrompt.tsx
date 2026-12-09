import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Star } from 'lucide-react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AppText, Button, Card, ErrorState, TextField } from '@/components/base';
import { supabase } from '@/services/supabase';
import { useSession } from '@/providers/SessionProvider';
import { useTheme } from '@/theme/provider';

export function RatingPrompt() {
 const {t}=useTranslation();const {user,fakeSession}=useSession();const{colors}=useTheme();const client=useQueryClient();const[stars,setStars]=useState(0);const[comment,setComment]=useState('');const[hidden,setHidden]=useState(false);const[busy,setBusy]=useState(false);const[error,setError]=useState(false);const[laterError,setLaterError]=useState(false);
 // DEV-BYPASS: remove before launch
 const targets=useQuery({queryKey:['rating-targets',user?.id],enabled:Boolean(!fakeSession&&user&&supabase),queryFn:async({signal})=>{if(fakeSession) return [];if(!supabase)throw new Error('supabase_configuration');const{data,error}=await supabase.rpc('get_my_rating_targets').abortSignal(signal);if(error)throw error;return data??[];}});
 const target=targets.data?.[0];
 const targetTripId=target?.trip_id;const targetUserId=target?.to_user_id;const userId=user?.id;
 useEffect(()=>{let active=true;if(targetTripId&&targetUserId&&userId)void AsyncStorage.getItem(`mon-combi.rating-later.${userId}.${targetTripId}.${targetUserId}`).then(value=>{if(active){setHidden(value==='true');setStars(0);setComment('');setError(false);setLaterError(false);}}).catch(readError=>console.error('Impossible de lire le rappel d’évaluation.',readError));return()=>{active=false;};},[targetTripId,targetUserId,userId]);
 if(targets.isError)return <ErrorState title={t('ratings.loadError')} onRetry={()=>void targets.refetch()}/>;
 if(!target||hidden)return null;
 const later=async()=>{try{if(user)await AsyncStorage.setItem(`mon-combi.rating-later.${user.id}.${target.trip_id}.${target.to_user_id}`,'true');setHidden(true);}catch(saveError){console.error('Impossible de différer le rappel d’évaluation.',saveError);setLaterError(true);}};
 // DEV-BYPASS: remove before launch
 const submit=async()=>{if(fakeSession)return;if(!supabase||!stars)return;setBusy(true);setError(false);const{error:saveError}=await supabase.rpc('submit_rating',{p_trip_id:target.trip_id,p_to_user:target.to_user_id,p_stars:stars,p_comment:comment.trim()||null});setBusy(false);if(saveError)setError(true);else{await client.invalidateQueries({queryKey:['rating-targets',user?.id]});await client.invalidateQueries({queryKey:['driver-profile']});}};
 return <Card><AppText variant="section">{t('ratings.title',{name:target.display_name})}</AppText><View style={{flexDirection:'row',gap:8}}>{[1,2,3,4,5].map(value=><Pressable key={value} accessibilityRole="button" accessibilityLabel={t('ratings.starLabel',{count:value})} onPress={()=>setStars(value)} style={{minWidth:48,minHeight:48,alignItems:'center',justifyContent:'center'}}><Star size={26} color={value<=stars?colors.warning:colors.textMuted} fill={value<=stars?colors.warning:'transparent'}/></Pressable>)}</View><TextField label={t('ratings.comment')} value={comment} onChangeText={setComment} multiline/><Button loading={busy} disabled={!stars} onPress={()=>void submit()}>{t('ratings.send')}</Button>{error?<AppText accessibilityRole="alert" style={{color:colors.error}}>{t('ratings.error')}</AppText>:null}{laterError?<AppText accessibilityRole="alert" style={{color:colors.error}}>{t('ratings.laterError')}</AppText>:null}<Button variant="ghost" onPress={()=>void later()}>{t('ratings.later')}</Button></Card>;
}
