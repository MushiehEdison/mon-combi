import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AppText, Badge, Button, Card, EmptyState, ErrorState, OfflineBanner, Screen, SectionTitle, Skeleton, TextField } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useDriverTripPassengers, useDriverTrips, driverAction } from './data';
import { usePickupPoints } from '@/features/passenger/data';
import { useUserLocation } from '@/features/map/location';
import { AppMap } from '@/features/map/AppMap';
import { getOtherRouteOptions, getSelectedRoute, RouteGuidance } from '@/features/map/RouteGuidance';
import { MapUnavailable } from '@/features/map/MapUnavailable';
import { hasMapTilerKey } from '@/features/map/style-url';
import type { MapPin, AppMapHandle } from '@/features/map/types';
import { getRoute } from '@/services/getRoute';
import { supabase } from '@/services/supabase';
import { formatTime } from '@/utils/format';
import { useTheme } from '@/theme/provider';
import { mapTokens, spacing } from '@/theme/tokens';
import { startDriverTracking, subscribeToDriverPosition, type LiveDriverPosition } from '@/services/live-tracking';
import { distanceToRouteMeters, splitRouteAtCoordinate } from '@/services/route-geometry';
// DEV-BYPASS: remove before launch
import { useSession } from '@/providers/SessionProvider';
import { isDevBypassActive } from '@/dev/auth-bypass';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';

export function TripOperations({ tripId }: { tripId?: string }) {
  const {t}=useTranslation();const{colors,resolved}=useTheme();const client=useQueryClient();const trips=useDriverTrips(false);const pastTrips=useDriverTrips(true);const points=usePickupPoints();const{fakeSession}=useSession();
  const trip=(trips.data??[]).find(item=>item.id===tripId)??(pastTrips.data??[]).find(item=>item.id===tripId)??(tripId?undefined:trips.data?.[0]); const point=points.data?.find(item=>item.id===trip?.origin_point_id);
  // DEV-BYPASS: remove before launch
  const location=useUserLocation(Boolean(trip&&!fakeSession)); const passengers=useDriverTripPassengers(trip?.id);const [trackedPosition,setTrackedPosition]=useState<LiveDriverPosition|null>(null);const [busy,setBusy]=useState(false);const[error,setError]=useState(false);const[codeError,setCodeError]=useState('');const[scanModal,setScanModal]=useState(false);const[code,setCode]=useState('');const[success,setSuccess]=useState('');const[permission,requestPermission]=useCameraPermissions();const[scanned,setScanned]=useState(false);
  useUpdateReloadBlocker('driver-trip-operation', trips.isLoading || trip?.status === 'en_cours' || scanModal || busy);
  useEffect(()=>{if(trip?.status!=='en_cours'||fakeSession)return;return subscribeToDriverPosition(setTrackedPosition);},[trip?.id,trip?.status,fakeSession]);
  const driverCoordinate=trackedPosition?.coordinate??location.coordinate;
  const mapRef=useRef<AppMapHandle>(null);
  const pin=useMemo<MapPin[]>(()=>point?[{id:point.id,name:point.name,city:point.city,coordinate:point.coordinate}]:[],[point]);
  const destinationCoordinate=useMemo(()=>{
    if(!trip)return null;
    const destinationPoints=points.data?.filter(item=>item.city===trip.destination_city)??[];
    if(!destinationPoints.length)return null;
    return destinationPoints.reduce((center,item)=>({latitude:center.latitude+item.coordinate.latitude/destinationPoints.length,longitude:center.longitude+item.coordinate.longitude/destinationPoints.length}),{latitude:0,longitude:0});
  },[trip,points.data]);
  const routeTarget=trip?.status==='en_cours'?(destinationCoordinate??point?.coordinate):point?.coordinate;
  const routeOrigin=trip?.status==='en_cours'?point?.coordinate:driverCoordinate;
  const routeOriginRef=useRef(routeOrigin);
  useEffect(()=>{routeOriginRef.current=routeOrigin;},[routeOrigin]);
  const routeContext=`${trip?.id??''}:${trip?.status??''}`;
  const fittedPoint=useRef<string|null>(null);
  const route=useQuery({queryKey:['driver-route',trip?.id,trip?.status],enabled:Boolean(trip&&routeTarget&&routeOrigin),queryFn:({signal})=>{const current=routeOriginRef.current;if(!current||!routeTarget)throw new Error('location_required');return getRoute(current,routeTarget,'driving',signal);},staleTime:5*60_000});
  const [routeSelection,setRouteSelection]=useState({context:routeContext,index:0});
  const routeAlternative=routeSelection.context===routeContext?routeSelection.index:0;
  const selectRouteAlternative=(index:number)=>setRouteSelection({context:routeContext,index});
  const selectedRoute=getSelectedRoute(route.data??null,routeAlternative);
  const routeAlternatives=getOtherRouteOptions(route.data??null,routeAlternative).map(option=>option.coordinates);
  const completedRoute=useMemo(()=>{if(trip?.status!=='en_cours'||!driverCoordinate||!selectedRoute||distanceToRouteMeters(driverCoordinate,selectedRoute.coordinates)>mapTokens.offRouteThresholdMeters)return undefined;return splitRouteAtCoordinate(selectedRoute.coordinates,driverCoordinate).completed;},[trip?.status,driverCoordinate,selectedRoute]);
  const lastRouteRetryPosition=useRef<{latitude:number;longitude:number}|null>(null);
  useEffect(()=>{lastRouteRetryPosition.current=null;},[trip?.id]);
  // DEV-BYPASS: remove before launch
  useEffect(()=>{if(trip?.status!=='en_cours'||!driverCoordinate||!route.data||route.data.approximate||route.isFetching)return;if(distanceToRouteMeters(driverCoordinate,route.data.coordinates)<=mapTokens.offRouteThresholdMeters)return;const previousRetry=lastRouteRetryPosition.current;if(previousRetry&&distanceToRouteMeters(driverCoordinate,[previousRetry])<=mapTokens.offRouteThresholdMeters)return;lastRouteRetryPosition.current=driverCoordinate;routeOriginRef.current=driverCoordinate;void route.refetch();},[trip?.status,driverCoordinate,route]);
  useEffect(()=>{if(trip?.status==='en_cours'&&driverCoordinate)mapRef.current?.follow(driverCoordinate,trackedPosition?.heading??undefined);},[trip?.status,driverCoordinate,trackedPosition?.heading]);
  useEffect(()=>{if(!point||!location.coordinate||fittedPoint.current===point.id)return;fittedPoint.current=point.id;if(trip?.status==='en_cours'){mapRef.current?.follow(driverCoordinate!,trackedPosition?.heading??undefined);return;}const frame=requestAnimationFrame(()=>mapRef.current?.fitToCoordinates([location.coordinate!,point.coordinate]));return()=>cancelAnimationFrame(frame);},[point,location.coordinate,trip?.status,driverCoordinate,trackedPosition?.heading]);
  const invalidate=async()=>{await Promise.all([client.invalidateQueries({queryKey:['driver-trips']}),client.invalidateQueries({queryKey:['driver-passengers',trip?.id]}),client.invalidateQueries({queryKey:['driver-requests']})]);};
  // DEV-BYPASS: remove before launch
  const action=async(kind:'driver_arrived'|'start_trip'|'complete_trip')=>{if(!trip)return;setBusy(true);setError(false);setCodeError('');setSuccess('');try{if(!fakeSession&&kind==='start_trip')await startDriverTracking(trip.id);await driverAction(kind,{p_trip_id:trip.id});if(!fakeSession&&kind==='driver_arrived')await startDriverTracking(trip.id);if(fakeSession)setSuccess('Action effectuée (simulé).');await invalidate();}catch(caught){setError(true);setCodeError(caught instanceof Error&&caught.message==='location_permission_denied'?'driver.trips.locationPermission':'driver.trips.actionError');}finally{setBusy(false);}};
  // DEV-BYPASS: remove before launch
  const validate=async()=>{if(!trip||code.length!==6)return;setBusy(true);setError(false);setCodeError('');setSuccess('');try{const result=await driverAction('validate_boarding',{p_trip_id:trip.id,p_code:code}) as {passenger_first_name:string;seats:number}[];if(result?.[0])setSuccess(`${t('driver.trips.codeSuccess',{name:result[0].passenger_first_name,count:result[0].seats})}${fakeSession?' (simulé)':''}`);setCode('');setScanModal(false);await invalidate();}catch(caught){const message=caught instanceof Error?caught.message:'';setCodeError(message.includes('Code incorrect')?'driver.trips.codeIncorrect':message.includes('Paiement non confirmé')?'driver.trips.codeUnpaid':message.includes('déjà été validé')?'driver.trips.codeUsed':'driver.trips.actionError');setError(true);}finally{setBusy(false);}};
  // DEV-BYPASS: remove before launch
  const callPassenger=async(requestId:string)=>{if(isDevBypassActive())return;if(!supabase)return;try{const{data,error:contactError}=await supabase.rpc('get_contact',{p_request_id:requestId});if(contactError||!data)throw contactError??new Error('contact');await Linking.openURL(`tel:${data}`);}catch{setError(true);}};
  const canStart=Boolean(trip?.status==='confirme'&&passengers.data?.some(p=>p.boarded));const canValidate=Boolean(trip&&['confirme','en_cours'].includes(trip.status)&&passengers.data?.some(p=>p.paid&&!p.boarded));
  if(trips.isLoading||pastTrips.isLoading||points.isLoading)return <Screen style={styles.screen}><ScreenHeader back fallbackHref="/driver" title={t('common.tabs.map')}/><Skeleton height={280}/><Skeleton height={150}/></Screen>;
  if(trips.isError||pastTrips.isError||points.isError)return <Screen style={styles.screen}><ScreenHeader back fallbackHref="/driver" title={t('common.tabs.map')}/><ErrorState title={t('driver.trips.actionError')} onRetry={()=>{void trips.refetch();void pastTrips.refetch();void points.refetch();}}/><OfflineBanner/></Screen>;
  if(!trip)return <Screen style={styles.screen}><ScreenHeader back fallbackHref="/driver" title={t('common.tabs.map')}/><EmptyState title={t('driver.trips.emptyActive')} description={t('driver.trips.emptyTrips')}/></Screen>;
  return <Screen style={styles.screen}><ScrollView contentContainerStyle={styles.content}><ScreenHeader back fallbackHref="/driver" title={trip.point_name}/>{points.offline?<OfflineBanner/>:null}
    <Card style={styles.mapCard}>{hasMapTilerKey()?<AppMap ref={mapRef} initialCenter={point?.coordinate??{latitude:4.05,longitude:9.70}} initialZoom={11} pins={trip.status==='en_cours'?[]:pin} selectedPinId={trip.status==='en_cours'?null:point?.id??null} userLocation={trip.status==='en_cours'?null:location.coordinate} driverLocation={trip.status==='en_cours'?driverCoordinate:null} driverHeading={trackedPosition?.heading} navigationActive={trip.status==='en_cours'} route={selectedRoute?.coordinates} routeAlternatives={routeAlternatives} completedRoute={completedRoute} routeStops={trip.status==='en_cours'&&point&&routeTarget?[{coordinate:point.coordinate,label:point.name,order:1},{coordinate:routeTarget,label:trip.destination_city,destination:true}]:[]} fitRoute={trip.status!=='en_cours'} theme={resolved}/>:<MapUnavailable reason="missing-key"/>}</Card>
    {route.isLoading?<Skeleton height={112}/>:route.isError?<ErrorState title={t('driver.trips.actionError')} onRetry={()=>void route.refetch()}/>:<RouteGuidance route={route.data??null} selectedAlternative={routeAlternative} progressCoordinate={trip.status==='en_cours'?driverCoordinate:null} onSelectAlternative={selectRouteAlternative} onRetry={()=>void route.refetch()}/>}
    <Card><View style={styles.row}><SectionTitle>{t(`driver.trips.status.${trip.status}`)}</SectionTitle><Badge tone={trip.status==='ouvert'?'warning':'success'}>{t(`driver.trips.status.${trip.status}`)}</Badge></View><AppText>{trip.point_name} · {trip.city} → {trip.destination_city}</AppText><AppText variant="caption" style={{color:colors.textMuted}}>{formatTime(trip.depart_at)}</AppText></Card>
    {trip.status==='termine'?<Card><AppText variant="caption" style={{color:colors.textMuted}}>{t('driver.trips.earningsLater')}</AppText></Card>:null}
    {error?<AppText accessibilityRole="alert" style={{color:colors.error}}>{t(codeError||'driver.trips.actionError')}</AppText>:null}{success?<Card><AppText style={{color:colors.success}}>{success}</AppText></Card>:null}
    <SectionTitle>{t('driver.trips.passengers')}</SectionTitle>{passengers.isLoading?<Skeleton height={100}/>:passengers.isError?<ErrorState title={t('driver.trips.actionError')} onRetry={()=>void passengers.refetch()}/>:passengers.data?.length?passengers.data.map(p=><Card key={p.request_id}><View style={styles.row}><AppText variant="label">{p.passenger_first_name} · {t('driver.trips.seats',{count:p.seats})}</AppText><Badge tone={p.paid?'success':'warning'}>{t(p.paid?'driver.trips.paid':'driver.trips.unpaid')}</Badge></View><AppText variant="caption" style={{color:colors.textMuted}}>{t(p.boarded?'driver.trips.boarded':'driver.trips.notBoarded')}</AppText><Button variant="secondary" disabled={!p.paid||!p.phone} accessibilityLabel={t(p.paid?'driver.trips.call':'driver.trips.callLocked')} onPress={()=>void callPassenger(p.request_id)}>{t(p.paid?'driver.trips.call':'driver.trips.callLocked')}</Button></Card>):<EmptyState title={t('driver.trips.passengers')} description={t('driver.trips.noRequests')}/ >}
    {['ouvert','confirme','en_cours'].includes(trip.status)?<AppText variant="caption" style={{color:colors.textMuted}}>{t('driver.trips.locationPrivacy')}</AppText>:null}
    <Button disabled={Boolean(trip.driver_arrived_at)||!['ouvert','confirme'].includes(trip.status)} loading={busy} onPress={()=>void action('driver_arrived')}>{t('driver.trips.arrived')}</Button>{trip.driver_arrived_at?<AppText variant="caption" style={{color:colors.textMuted}}>{t('driver.trips.arrivedDone')}</AppText>:!['ouvert','confirme'].includes(trip.status)?<AppText variant="caption" style={{color:colors.textMuted}}>{t('driver.trips.arrivedHelp')}</AppText>:null}
    <Button variant="secondary" disabled={!canValidate||busy} onPress={()=>{setScanModal(true);setScanned(false);}}>{t('driver.trips.validate')}</Button>{!canValidate?<AppText variant="caption" style={{color:colors.textMuted}}>{trip&& !['confirme','en_cours'].includes(trip.status)?t('driver.trips.tripNotConfirmed'):t('driver.trips.validateHelp')}</AppText>:null}
    <Button disabled={!canStart||busy} loading={busy} onPress={()=>void action('start_trip')}>{t('driver.trips.start')}</Button>{!canStart?<AppText variant="caption" style={{color:colors.textMuted}}>{t('driver.trips.startHelp')}</AppText>:null}
    <Button disabled={trip.status!=='en_cours'||busy} loading={busy} onPress={()=>void action('complete_trip')}>{t('driver.trips.finish')}</Button>{trip.status!=='en_cours'?<AppText variant="caption" style={{color:colors.textMuted}}>{t('driver.trips.finishHelp')}</AppText>:null}
  </ScrollView>
  {scanModal?<View style={[styles.scanOverlay,{backgroundColor:`${colors.overlay}99`}]}><Card style={styles.scanCard}><SectionTitle>{t('driver.trips.codeTitle')}</SectionTitle>{Platform.OS!=='web'?<>{!permission?.granted?<><Button variant="secondary" onPress={()=>void requestPermission()}>{t('driver.trips.cameraPermission')}</Button>{permission?.status==='denied'?<AppText variant="caption" style={{color:colors.error}}>{t('driver.trips.cameraPermissionDenied')}</AppText>:null}</>:<CameraView style={styles.camera} facing="back" barcodeScannerSettings={{barcodeTypes:['qr']}} onBarcodeScanned={scanned?undefined:event=>{setScanned(true);const found=event.data.match(/\d{6}/);if(found)setCode(found[0]);}}/>}</>:null}{error?<AppText accessibilityRole="alert" style={{color:colors.error}}>{t(codeError||'driver.trips.actionError')}</AppText>:null}<TextField label={t('driver.trips.codeLabel')} value={code} onChangeText={value=>setCode(value.replace(/\D/g,'').slice(0,6))} keyboardType="number-pad" maxLength={6}/><Button loading={busy} disabled={code.length!==6} onPress={()=>void validate()}>{t('driver.trips.validate')}</Button><Button variant="ghost" onPress={()=>setScanModal(false)}>{t('common.annuler')}</Button></Card></View>:null}
  </Screen>;
}

const styles=StyleSheet.create({screen:{padding:spacing.x4},content:{gap:spacing.x4,paddingBottom:spacing.x8},row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:spacing.x2},mapCard:{height:280,padding:0,overflow:'hidden'},scanOverlay:{position:'absolute',inset:0,justifyContent:'center',padding:spacing.x4},scanCard:{gap:spacing.x3},camera:{width:'100%',height:220,borderRadius:16,overflow:'hidden'}});
