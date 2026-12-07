import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AppText, Badge, Button, Card, EmptyState, ErrorState, OfflineBanner, Screen, SectionTitle, Skeleton } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useActiveRequest, useLatestCancelledRequest } from '@/features/passenger/requests';
import { usePickupPoints } from '@/features/passenger/data';
import { AppMap } from '@/features/map/AppMap';
import { useUserLocation } from '@/features/map/location';
import { getRoute, type RouteMode } from '@/services/getRoute';
import type { AppMapHandle, MapCoordinate, MapPin } from '@/features/map/types';
import { supabase } from '@/services/supabase';
import { formatDistance, formatTime } from '@/utils/format';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';
import { DOUALA_CENTER } from '@/features/map/points';
import { RatingPrompt } from '@/components/RatingPrompt';
import QRCode from 'react-native-qrcode-svg';
import { usePassengerPaymentDetails } from '@/features/payments/data';

const statuses = ['en_attente', 'confirmee', 'payee', 'en_cours', 'terminee'] as const;
export default function PassengerPointRoute() {
  const { t } = useTranslation(); const { colors,resolved } = useTheme(); const client = useQueryClient();
  const query = useActiveRequest(); const [busy, setBusy] = useState(false); const [confirmCancel,setConfirmCancel]=useState(false); const [cancelError,setCancelError]=useState(false); const [callError,setCallError]=useState(false);
  const cancelled=useLatestCancelledRequest();
  const request = query.data;
  const paid=Boolean(request&&['payee','en_cours'].includes(request.status)&&request.trip_id);
  const paymentDetails=usePassengerPaymentDetails(request?.id,paid);
  const tripState=useQuery({queryKey:['passenger-trip-state',request?.id],enabled:Boolean(request&&['confirmee','payee','en_cours'].includes(request.status)&&supabase),queryFn:async({signal})=>{if(!supabase||!request)throw new Error('supabase_configuration');const{data,error}=await supabase.rpc('passenger_trip_state',{p_request_id:request.id}).abortSignal(signal);if(error)throw error;return data?.[0]??null;}});
  const driverInfo=useQuery({queryKey:['paid-trip-driver',request?.id],enabled:paid&&Boolean(supabase),queryFn:async({signal})=>{if(!supabase||!request)throw new Error('supabase_configuration');const{data,error}=await supabase.rpc('get_paid_trip_driver_info',{p_request_id:request.id}).abortSignal(signal);if(error)throw error;return data?.[0]??null;}});
  const liveLocation=useQuery({queryKey:['driver-location',request?.trip_id],enabled:paid&&Boolean(supabase),queryFn:async({signal})=>{if(!supabase||!request?.trip_id)throw new Error('supabase_configuration');const{data,error}=await supabase.rpc('get_paid_driver_location',{p_trip_id:request.trip_id}).abortSignal(signal);if(error)throw error;const row=data?.[0];return row?{coordinate:{longitude:row.longitude,latitude:row.latitude},updated_at:row.updated_at}:null;},refetchInterval:10000,staleTime:5000});
  useEffect(()=>{if(!supabase||!request?.trip_id||!paid)return;const channel=supabase.channel(`driver-location-${request.trip_id}`).on('postgres_changes',{event:'*',schema:'public',table:'driver_locations',filter:`trip_id=eq.${request.trip_id}`},()=>{void client.invalidateQueries({queryKey:['driver-location',request.trip_id]});}).subscribe();return()=>{void supabase?.removeChannel(channel);};},[client,request?.trip_id,paid]);
  const [displayedDriverLocation,setDisplayedDriverLocation]=useState<{tripId:string;coordinate:MapCoordinate}|null>(null);const displayedLocationRef=useRef<{tripId:string;coordinate:MapCoordinate}|null>(null);
  const trackingTripId=request?.trip_id;const rawLiveCoordinate=liveLocation.data?.coordinate;const liveLatitude=rawLiveCoordinate?.latitude;const liveLongitude=rawLiveCoordinate?.longitude;
  useEffect(()=>{
    if(!trackingTripId||liveLatitude===undefined||liveLongitude===undefined)return;
    const target={latitude:liveLatitude,longitude:liveLongitude};
    const previous=displayedLocationRef.current;
    const start=previous?.tripId===trackingTripId?previous.coordinate:target;
    const began=Date.now();
    const timer=setInterval(()=>{
      const progress=Math.min((Date.now()-began)/1200,1);
      const eased=progress*(2-progress);
      const next={latitude:start.latitude+(target.latitude-start.latitude)*eased,longitude:start.longitude+(target.longitude-start.longitude)*eased};
      const displayed={tripId:trackingTripId,coordinate:next};displayedLocationRef.current=displayed;setDisplayedDriverLocation(displayed);
      if(progress>=1)clearInterval(timer);
    },100);
    return()=>clearInterval(timer);
  },[trackingTripId,liveLatitude,liveLongitude]);
  const points=usePickupPoints();const location=useUserLocation(Boolean(request&&['confirmee','payee','en_cours'].includes(request.status)));
  const [selectedMode,setSelectedMode]=useState<RouteMode|null>(null);const mode=selectedMode??(paid?'driving':'walking');
  const [currentTime,setCurrentTime]=useState(0);
  useEffect(()=>{const first=setTimeout(()=>setCurrentTime(Date.now()),0);const timer=setInterval(()=>setCurrentTime(Date.now()),10000);return()=>{clearTimeout(first);clearInterval(timer);};},[]);
  const point=points.data?.find(item=>item.id===request?.origin_point_id);
  const mapRef=useRef<AppMapHandle>(null);
  const pin=useMemo<MapPin[]>(()=>point?[{id:point.id,name:point.name,city:point.city,coordinate:point.coordinate}]:[],[point]);
  const currentDriverMarker=displayedDriverLocation&&displayedDriverLocation.tripId===trackingTripId?displayedDriverLocation.coordinate:rawLiveCoordinate;
  const routeOrigin=paid?(currentDriverMarker??null):location.coordinate;
  const routeQuery=useQuery({queryKey:['request-route',request?.trip_id??request?.id,mode,paid],enabled:Boolean(request&&['confirmee','payee','en_cours'].includes(request.status)&&routeOrigin&&point),queryFn:({signal})=>getRoute(routeOrigin!,point!.coordinate,mode,signal),refetchInterval:paid?45000:false,staleTime:45000,refetchOnWindowFocus:false});
  const fittedTripRef=useRef<string|null>(null);
  useEffect(()=>{fittedTripRef.current=null;},[request?.trip_id]);
  useEffect(()=>{if(!request?.trip_id||!point||fittedTripRef.current===request.trip_id)return;const coordinate=paid?rawLiveCoordinate:location.coordinate;if(paid&&!coordinate)return;if(!paid&&request.status!=='confirmee')return;const frame=requestAnimationFrame(()=>{if(coordinate)mapRef.current?.fitToCoordinates([coordinate,point.coordinate]);else mapRef.current?.recenter(point.coordinate);fittedTripRef.current=request.trip_id??null;});return()=>cancelAnimationFrame(frame);},[request?.trip_id,request?.status,paid,point,rawLiveCoordinate,location.coordinate]);
  const cancel = async () => { if (!supabase || !request) return;setBusy(true);setCancelError(false);const{error}=await supabase.rpc('cancel_request',{p_request_id:request.id});setBusy(false);setConfirmCancel(false);if(error)setCancelError(true);else{await client.invalidateQueries({queryKey:['passenger-active-request']});await client.invalidateQueries({queryKey:['passenger-history']});} };
  const callDriver=async()=>{if(!supabase||!request)return;setCallError(false);const{data,error}=await supabase.rpc('get_contact',{p_request_id:request.id});if(error||!data){setCallError(true);return;}try{await Linking.openURL(`tel:${String(data).replace(/[^+\d]/g,'')}`);}catch{setCallError(true);}};
  if (query.isLoading) return <Screen><ScreenHeader title={t('common.tabs.point')}/><View style={styles.content}><Skeleton height={160}/><Skeleton height={220}/></View></Screen>;
  if (query.isError) return <Screen><ScreenHeader title={t('common.tabs.point')}/><ErrorState title={t('requests.errorTitle')} onRetry={() => void query.refetch()}/>{query.error instanceof TypeError||/network|fetch/i.test(query.error instanceof Error?query.error.message:'')?<OfflineBanner/>:null}</Screen>;
  if (!request) return <Screen><ScreenHeader title={t('common.tabs.point')}/><ScrollView contentContainerStyle={styles.content}><RatingPrompt/>{cancelled.data?<><Card><SectionTitle>{t('requests.cancellationTitle')}</SectionTitle><AppText>{t(cancelled.data.cancellation_reason==='minimum_not_reached'?'requests.minimumSeatsCancelled':'requests.driverCancelled')}</AppText></Card><EmptyState title={t('common.map.emptyTripTitle')} description={t('common.map.emptyTripBody')}/></>:<EmptyState title={t('common.map.emptyTripTitle')} description={t('common.map.emptyTripBody')}/>}</ScrollView></Screen>;
  const current = statuses.indexOf(request.status as typeof statuses[number]);
  return <Screen><ScreenHeader title={t('common.tabs.point')}/><ScrollView contentContainerStyle={styles.content}>
    <Card style={{ borderColor: colors.blue }}><View style={styles.row}><SectionTitle>{t(`requests.status.${request.status}`)}</SectionTitle><Badge tone={request.status === 'en_attente' ? 'warning' : 'success'}>{t(`requests.status.${request.status}`)}</Badge></View><AppText variant="label">{t('requests.route',{ from: request.destination_city === 'Douala' ? 'Yaoundé' : 'Douala', to: request.destination_city })}</AppText><AppText>{t('requests.meetingAt',{ point: point?.name??request.origin_point_id, time: formatTime(request.depart_at) })}</AppText><AppText variant="caption" style={{ color: colors.textMuted }}>{t(`requests.message.${request.status}`)}</AppText>{request.status==='confirmee'?<AppText variant="label" style={{color:colors.blue}}>{t(tripState.data?.trip_status==='confirme'?'requests.departureConfirmed':'requests.waitingForPassengers')}</AppText>:null}</Card>
    <Card><SectionTitle>{t('requests.timeline')}</SectionTitle>{statuses.map((status,index)=><View key={status} style={styles.timeline}><View style={[styles.dot,{backgroundColor:index<=current?colors.orange:colors.border}]}/><AppText variant="label" style={{color:index<=current?colors.text:colors.textMuted}}>{t(`requests.timelineStatus.${status}`)}</AppText></View>)}</Card>
    {request.status === 'en_attente' ? <><Button variant="secondary" loading={busy} onPress={()=>setConfirmCancel(true)}>{t('requests.cancelAction')}</Button>{cancelError?<AppText accessibilityRole="alert" style={{color:colors.error}}>{t('requests.cancelError')}</AppText>:null}</> : null}
    {request.status === 'confirmee' || paid ? (
      <>
        <Card style={{height:280,padding:0,overflow:'hidden'}}>
          <AppMap ref={mapRef} initialCenter={point?.coordinate??DOUALA_CENTER} initialZoom={10} pins={pin} selectedPinId={point?.id??null} userLocation={paid?null:location.coordinate} driverLocation={currentDriverMarker} route={routeQuery.data?.coordinates??undefined} theme={resolved}/>
        </Card>
        {paid&&driverInfo.data?.driver_arrived_at?<Card><AppText variant="label">{t('tracking.driverArrived')}</AppText></Card>:null}
        {paid&&driverInfo.data?(
          <Card>
            <SectionTitle>{driverInfo.data.driver_name}</SectionTitle>
            <AppText>{t('tracking.vehicle',{model:driverInfo.data.vehicle_model??'',color:driverInfo.data.vehicle_color??'',plate:driverInfo.data.vehicle_plate??''})}</AppText>
            <AppText variant="caption" style={{color:colors.textMuted}}>{t('requests.rating',{rating:Number(driverInfo.data.rating_avg).toFixed(1),count:driverInfo.data.rating_count})}</AppText>
            {liveLocation.data?(
              <AppText variant="caption" style={{color:colors.textMuted}}>
                {t('tracking.lastLocation',{minutes:Math.max(0,Math.floor(((currentTime||new Date(liveLocation.data.updated_at).getTime())-new Date(liveLocation.data.updated_at).getTime())/60000))})}
                {routeQuery.data?.durationSeconds!=null?` · ${t(routeQuery.data.approximate?'tracking.etaApproximateMinutes':'tracking.etaMinutes',{minutes:Math.ceil(routeQuery.data.durationSeconds/60)})}`:''}
              </AppText>
            ):<AppText variant="caption" style={{color:colors.textMuted}}>{t('tracking.locationUnavailable')}</AppText>}
            {liveLocation.isError?<OfflineBanner/>:null}
            <Button variant="secondary" disabled={!request.trip_id} onPress={()=>void callDriver()}>{t('requests.callDriver')}</Button>
            {callError?<AppText accessibilityRole="alert" style={{color:colors.error}}>{t('requests.callError')}</AppText>:null}
          </Card>
        ):null}
        <AppText variant="caption" style={{color:colors.textMuted}}>{t('requests.routeToPoint')}{routeQuery.data?` · ${formatDistance(routeQuery.data.distanceMeters)}`:''}</AppText>
        <View style={styles.row}>
          <Button variant={mode==='walking'?'primary':'secondary'} onPress={()=>setSelectedMode('walking')}>{t('search.walking')}</Button>
          <Button variant={mode==='driving'?'primary':'secondary'} onPress={()=>setSelectedMode('driving')}>{t('search.driving')}</Button>
        </View>
        {request.status==='confirmee'?<><Button disabled={tripState.data?.trip_status!=='confirme'} onPress={()=>router.push(`/payment/${request.id}` as Href)}>{t('requests.pay')}</Button>{tripState.data?.trip_status!=='confirme'?<AppText variant="caption" style={{textAlign:'center',color:colors.textMuted}}>{t('requests.payLater')}</AppText>:null}</>:null}
      </>
    ) : null}
    {paid?<Card style={{alignItems:'center'}}>
      <SectionTitle>{t('requests.boardingTitle')}</SectionTitle>
      {paymentDetails.data?.boarding_code?<><QRCode value={paymentDetails.data.boarding_code} size={180} color={colors.text} backgroundColor={colors.surface}/><AppText variant="display" accessibilityLabel={t('driver.trips.codeLabel')}>{paymentDetails.data.boarding_code}</AppText><AppText style={{textAlign:'center'}}>{t('payment.boardingLine')}</AppText><Button variant="secondary" onPress={()=>router.push((`/payment/receipt/${paymentDetails.data!.payment_id}?requestId=${request!.id}`) as Href)}>{t('payment.receiptTitle')}</Button></>:<AppText variant="caption" style={{color:colors.textMuted}}>{paymentDetails.isError?t('payment.boardingUnavailable'):t('payment.boardingLoading')}</AppText>}
    </Card>:null}
    {request.status === 'payee' || request.status === 'en_cours' ? <Card><SectionTitle>{t('requests.boardingTitle')}</SectionTitle><AppText style={{color:colors.textMuted}}>{t('requests.boardingLater')}</AppText></Card> : null}
    {request.status === 'terminee' ? <><Button variant="secondary" onPress={()=>router.push(`/request/${request.id}` as Href)}>{t('requests.details')}</Button><RatingPrompt/></> : null}
  </ScrollView><Modal transparent visible={confirmCancel} animationType="fade" onRequestClose={()=>setConfirmCancel(false)}><View style={[styles.modalBackdrop,{backgroundColor:`${colors.text}66`}]}><Card><AppText variant="title">{t('requests.cancelTitle')}</AppText><AppText>{t('requests.cancelConfirm')}</AppText><Button loading={busy} onPress={()=>void cancel()}>{t('requests.cancelAction')}</Button><Button variant="ghost" onPress={()=>setConfirmCancel(false)}>{t('common.annuler')}</Button></Card></View></Modal></Screen>;
}
const styles=StyleSheet.create({content:{padding:spacing.x4,gap:spacing.x4},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:spacing.x2},timeline:{minHeight:40,flexDirection:'row',alignItems:'center',gap:spacing.x3},dot:{width:12,height:12,borderRadius:6},modalBackdrop:{flex:1,justifyContent:'center',padding:spacing.x5}});
