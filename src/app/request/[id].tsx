import { useLocalSearchParams, router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText, Badge, Button, Card, ErrorState, Screen, SectionTitle, Skeleton } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { supabase } from '@/services/supabase';
import { formatDate, formatMoney, formatTime } from '@/utils/format';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';
import { usePaymentContext, usePassengerPaymentDetails } from '@/features/payments/data';
import { RatingPrompt } from '@/components/RatingPrompt';
// DEV-BYPASS: remove before launch
import { getDemoHistoryItem } from '@/dev/auth-bypass';
import { useSession } from '@/providers/SessionProvider';
export default function RequestDetailsRoute(){
 const {id}=useLocalSearchParams<{id:string}>();const{t}=useTranslation();const{colors}=useTheme();const{fakeSession}=useSession();
 // DEV-BYPASS: remove before launch
 const q=useQuery({queryKey:['request-history-detail',id],enabled:Boolean(id&&(fakeSession||supabase)),queryFn:async({signal})=>{if(fakeSession)return getDemoHistoryItem(id);if(!supabase)throw new Error('supabase_configuration');const{data,error}=await supabase.rpc('get_my_request_history',{p_limit:100,p_offset:0}).abortSignal(signal);if(error)throw error;return(data??[]).find(row=>row.id===id)??null;}});
 const paymentContext=usePaymentContext(id);const paymentDetails=usePassengerPaymentDetails(id);
 // DEV-BYPASS: remove before launch
 const callDriver=async()=>{if(fakeSession||!supabase||!id)return;const{data,error}=await supabase.rpc('get_contact',{p_request_id:id});if(error||!data)return;const phone=String(data).replace(/[^+\d]/g,'');if(phone)await Linking.openURL(`tel:${phone}`);};
 if(q.isLoading)return <Screen style={styles.screen}><ScreenHeader back title={t('requests.details')}/><Skeleton height={220}/><Skeleton height={160}/></Screen>;
 if(q.isError||!q.data)return <Screen style={styles.screen}><ScreenHeader back title={t('requests.details')}/><ErrorState title={t('requests.errorTitle')} onRetry={()=>void q.refetch()}/></Screen>;
 const item=q.data;
 return <Screen style={styles.screen}><ScreenHeader back title={t('requests.details')}/><ScrollView contentContainerStyle={styles.body}><Card><View style={[styles.avatar,{backgroundColor:colors.blueTint}]}><AppText variant="title" style={{color:colors.blue}}>{(item.driver_name??t('requests.avatarFallback')).slice(0,1).toUpperCase()}</AppText></View><SectionTitle>{item.driver_name??t('requests.driverPending')}</SectionTitle><AppText>{item.vehicle_label??t('requests.vehicleUnknown')}</AppText>{item.rating_avg!==null?<AppText variant="caption" style={{color:colors.textMuted}}>{t('requests.rating',{rating:item.rating_avg,count:item.rating_count??0})}</AppText>:null}<Button variant="secondary" disabled={!item.payment_paid} onPress={()=>void callDriver()}>{t('requests.callDriver')}</Button>{!item.payment_paid?<AppText variant="caption" style={{color:colors.textMuted}}>{t('requests.callAfterPayment')}</AppText>:null}</Card><Card><SectionTitle>{t('requests.tripDetails')}</SectionTitle><AppText>{formatDate(item.depart_at)} · {formatTime(item.depart_at)}</AppText><AppText>{t('requests.pointLine',{point:item.point_name,landmark:item.landmark??''})}</AppText><AppText>{t('requests.route',{from:item.destination_city==='Douala'?'Yaoundé':'Douala',to:item.destination_city})}</AppText><AppText>{t('requests.seatsCount',{count:item.seats})}</AppText> <AppText variant="label">{paymentDetails.data?formatMoney(paymentDetails.data.amount):paymentContext.data?formatMoney(paymentContext.data.amount):item.total_amount!==null?formatMoney(item.total_amount):item.price_per_seat?`${formatMoney(item.price_per_seat)} / ${t('requests.seats')}`:t('requests.amountUnknown')}</AppText><Badge tone={item.status==='annulee'?'error':'success'}>{t(`requests.status.${item.status}`)}</Badge></Card>
 {item.status==='confirmee'&&paymentContext.data?.payment_eligible?<Button onPress={()=>router.push(`/payment/${id}` as Href)}>{t('requests.pay')}</Button>:null}
 {item.status==='terminee'&&item.payment_paid?<RatingPrompt requestId={id}/>:null}
 <Card><SectionTitle>{t('requests.receipt')}</SectionTitle>{paymentDetails.data?.status==='paye'?<><AppText>{formatMoney(paymentDetails.data.amount)}</AppText><Button variant="secondary" onPress={()=>router.push((`/payment/receipt/${paymentDetails.data!.payment_id}?requestId=${id}`) as Href)}>{t('payment.receiptTitle')}</Button></>:<AppText style={{color:colors.textMuted}}>{t('requests.receiptLater')}</AppText>}</Card>
 <Button variant="secondary" onPress={()=>router.push({pathname:'/request-report',params:{id,type:'probleme'}} as unknown as Href)}>{t('requests.reportProblem')}</Button><Button variant="secondary" onPress={()=>router.push({pathname:'/request-report',params:{id,type:'objet_perdu'}} as unknown as Href)}>{t('requests.lostItem')}</Button></ScrollView></Screen>;
}
const styles=StyleSheet.create({screen:{padding:spacing.x4,gap:spacing.x4},body:{gap:spacing.x3,paddingBottom:spacing.x6},avatar:{width:64,height:64,borderRadius:32,alignItems:'center',justifyContent:'center',alignSelf:'center'}});
