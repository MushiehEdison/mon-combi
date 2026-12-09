import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Dimensions, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, EmptyState } from '@/components/base';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/theme/provider';
import { elevation, mapTokens, spacing } from '@/theme/tokens';
import { COMBI_POINTS, DOUALA_CENTER, distanceInKilometers } from './points';
import { AppMap } from './AppMap';
import { MapBottomSheet } from './MapBottomSheet';
import { MapBottomSheetContent } from './MapBottomSheetContent';
import { MapFloatingControls } from './MapFloatingControls';
import { MapUnavailable } from './MapUnavailable';
import { hasMapTilerKey } from './style-url';
import { useUserLocation } from './location';
import type { MapCoordinate, AppMapHandle, MapPin } from './types';
import { useConfig, useNearestPoints, usePickupPoints, type NearestResult, type PickupPoint } from '@/features/passenger/data';
import { usePassengerSearch, type City } from '@/features/passenger/search-state';
import { PassengerSearchSheet } from '@/features/passenger/PassengerSearchSheet';
import { getDoualaDay, formatDistance, formatDuration } from '@/utils/format';
import { getRoute, type RouteMode } from '@/services/getRoute';
import { createPassengerRequest } from '@/features/passenger/requests';
import { NotificationBell } from '@/components/NotificationBell';
import { getOtherRouteOptions, getSelectedRoute } from './RouteGuidance';

const CITY_CENTERS: Record<City, MapCoordinate> = { Douala: DOUALA_CENTER, 'Yaoundé': { latitude:3.866, longitude:11.517 } };
function closestCity(coordinate: MapCoordinate): City { return distanceInKilometers(coordinate,CITY_CENTERS.Douala)<=distanceInKilometers(coordinate,CITY_CENTERS['Yaoundé'])?'Douala':'Yaoundé'; }

export function MapExperience({ variant }: { variant: 'passenger-home' | 'passenger-point' | 'driver-map' }) {
  const { t }=useTranslation(); const { colors,resolved }=useTheme(); const insets=useSafeAreaInsets();
  const queryClient=useQueryClient(); const [requestBusy,setRequestBusy]=useState(false);
  const isPassengerHome=variant==='passenger-home'; const hasMapKey=hasMapTilerKey();
  const {coordinate:userLocation,state:locationState,requestLocation}=useUserLocation(hasMapKey);
  const mapRef=useRef<AppMapHandle>(null); const [sheetIndex,setSheetIndex]=useState(0); const [searchStarted,setSearchStarted]=useState(false);
  const fittedPassengerHome=useRef(false);
  const mapBottomPadding=useCallback((index:number)=>{const safeIndex=Math.max(0,Math.min(mapTokens.sheetSnapFractions.length-1,index));return Math.round(Dimensions.get('window').height*mapTokens.sheetSnapFractions[safeIndex]+insets.bottom+spacing.x3);},[insets.bottom]);
  const userLocationRef=useRef(userLocation);
  useEffect(()=>{userLocationRef.current=userLocation;},[userLocation]);
  const [selectedResult,setSelectedResult]=useState<NearestResult|null>(null); const [selectedPin,setSelectedPin]=useState<MapPin|null>(null); const [routeMode,setRouteMode]=useState<RouteMode>('walking');
  const [routeAlternative,setRouteAlternative]=useState(0);
  const origin=usePassengerSearch(s=>s.origin); const originLabel=usePassengerSearch(s=>s.originLabel); const originCity=usePassengerSearch(s=>s.originCity);
  const destinationCity=usePassengerSearch(s=>s.destinationCity); const destinationLabel=usePassengerSearch(s=>s.destinationLabel); const dayOffset=usePassengerSearch(s=>s.dayOffset); const seats=usePassengerSearch(s=>s.seats); const selectingOrigin=usePassengerSearch(s=>s.selectingOrigin);
  const storeOrigin=usePassengerSearch(s=>s.setOrigin); const storeDestination=usePassengerSearch(s=>s.setDestination); const storeDay=usePassengerSearch(s=>s.setDayOffset); const storeSeats=usePassengerSearch(s=>s.setSeats); const setSelectingOrigin=usePassengerSearch(s=>s.setSelectingOrigin);
  const pickupQuery=usePickupPoints(); const configQuery=useConfig();
  useEffect(()=>{if(!isPassengerHome||!userLocation)return;const city=closestCity(userLocation);if(!origin)storeOrigin(userLocation,t('search.myPosition'),city);if(!destinationCity)storeDestination(city==='Douala'?'Yaoundé':'Douala');},[isPassengerHome,userLocation,origin,destinationCity,storeOrigin,storeDestination,t]);
  const day=useMemo(()=>getDoualaDay(dayOffset),[dayOffset]);
  const nearestQuery=useNearestPoints({origin,destinationCity,from:day.from,to:day.to,seats,enabled:isPassengerHome&&searchStarted});
  const results=useMemo(()=>[...(nearestQuery.data??[])].sort((a,b)=>a.distance_meters-b.distance_meters),[nearestQuery.data]);
  const selected=selectedResult&&results.some(row=>row.trip_id===selectedResult.trip_id)?selectedResult:null;
  const resultPoints=useMemo(()=>new Set(results.map(result=>result.point_id)),[results]);
  const mapPins=useMemo<MapPin[]>(()=>{
    if(pickupQuery.data?.length){return pickupQuery.data.map(point=>({id:point.id,name:point.name,city:point.city,coordinate:point.coordinate,muted:searchStarted&&!resultPoints.has(point.id)}));}
    return COMBI_POINTS.map(point=>({...point,muted:searchStarted&&!results.some(result=>result.point_name===point.name&&result.city===point.city)}));
  },[pickupQuery.data,searchStarted,resultPoints,results]);
  useEffect(()=>{
    if(!isPassengerHome||fittedPassengerHome.current||pickupQuery.isLoading||locationState==='requesting')return;
    const city=userLocation?closestCity(userLocation):originCity??'Douala';
    const cityPins=mapPins.filter(pin=>pin.city===city).map(pin=>pin.coordinate);
    const coordinates:MapCoordinate[]=[...(userLocation?[userLocation]:[]),...cityPins];
    const uniqueCoordinates=coordinates.filter((coordinate,index)=>coordinates.findIndex(candidate=>candidate.latitude===coordinate.latitude&&candidate.longitude===coordinate.longitude)===index);
    if(uniqueCoordinates.length>1)mapRef.current?.fitToCoordinates(uniqueCoordinates,mapBottomPadding(sheetIndex));
    else if(uniqueCoordinates.length===1)mapRef.current?.recenter(uniqueCoordinates[0],mapBottomPadding(sheetIndex));
    fittedPassengerHome.current=true;
  },[isPassengerHome,locationState,mapBottomPadding,mapPins,originCity,pickupQuery.isLoading,sheetIndex,userLocation]);
  const originForRoute=origin??userLocation;
  const routeQuery=useQuery({queryKey:['route',originForRoute?.latitude,originForRoute?.longitude,selected?.latitude,selected?.longitude,routeMode],enabled:isPassengerHome&&Boolean(originForRoute&&selected),staleTime:5*60_000,queryFn:({signal})=>getRoute(originForRoute!,{latitude:selected!.latitude,longitude:selected!.longitude},routeMode,signal)});
  const selectedRoute = getSelectedRoute(routeQuery.data??null,routeAlternative);
  const route=selectedRoute?.coordinates;
  const routeAlternatives = getOtherRouteOptions(routeQuery.data??null,routeAlternative).map((option)=>option.coordinates);
  const distanceLabel=selected&&selectedRoute
    ?routeQuery.data?.approximate
      ?`${formatDistance(selectedRoute.distanceMeters)} · ${t('routing.straightDistanceLabel')}`
      :t('search.routeDistance',{distance:formatDistance(selectedRoute.distanceMeters)})
    :undefined;
  const selectedPinId=selected?.point_id??selectedPin?.id;
  const onPinPress=useCallback((pin:MapPin)=>{
    if(isPassengerHome&&selectingOrigin){const city=pin.city as City;storeOrigin(pin.coordinate,pin.name,city);setSelectingOrigin(false);setSheetIndex(1);return;}
    setSelectedPin(pin);
    const match=isPassengerHome?results.find(item=>item.point_id===pin.id):undefined;
    const currentLocation=userLocationRef.current;
    if(match){setSelectedResult(match);if(origin??currentLocation)mapRef.current?.fitToCoordinates([origin??currentLocation!,pin.coordinate],mapBottomPadding(1));else mapRef.current?.recenter(pin.coordinate,mapBottomPadding(1));}
    else mapRef.current?.recenter(pin.coordinate,mapBottomPadding(1));
    setSheetIndex(1);
  },[isPassengerHome,selectingOrigin,storeOrigin,setSelectingOrigin,results,origin,mapBottomPadding]);
  const onMapPress=useCallback((coordinate:MapCoordinate)=>{if(!isPassengerHome||!selectingOrigin)return;let nearest:PickupPoint|null=null;for(const point of pickupQuery.data??[]){if(!nearest||distanceInKilometers(point.coordinate,coordinate)<distanceInKilometers(nearest.coordinate,coordinate))nearest=point;}if(nearest){storeOrigin(nearest.coordinate,nearest.name,nearest.city);setSelectingOrigin(false);setSheetIndex(1);}},[isPassengerHome,selectingOrigin,pickupQuery.data,storeOrigin,setSelectingOrigin]);
  const clearSelection=()=>{setSelectedResult(null);setSelectedPin(null);};
  const startSearch=()=>{clearSelection();setSearchStarted(true);setSheetIndex(1);};
  useEffect(()=>{if(!isPassengerHome||!nearestQuery.data)return;const frame=requestAnimationFrame(()=>{if(!nearestQuery.data?.length)return;const coords:MapCoordinate[]=[...(origin?[origin]:[]),...nearestQuery.data.map(row=>({latitude:row.latitude,longitude:row.longitude}))];mapRef.current?.fitToCoordinates(coords,mapBottomPadding(sheetIndex));});return()=>cancelAnimationFrame(frame);},[isPassengerHome,nearestQuery.dataUpdatedAt,origin,nearestQuery.data,mapBottomPadding,sheetIndex]);
  const selectResult=(result:NearestResult)=>{setRouteAlternative(0);setSelectedResult(result);setSelectedPin(null);setSheetIndex(1);const destination={latitude:result.latitude,longitude:result.longitude};if(origin??userLocation)mapRef.current?.fitToCoordinates([origin??userLocation!,destination],mapBottomPadding(1));else mapRef.current?.recenter(destination,mapBottomPadding(1));};
  const chooseOriginOnMap=()=>{setSelectingOrigin(true);setSheetIndex(1);};
  const chooseCity=(city:City)=>{storeOrigin(CITY_CENTERS[city],city,city);storeDestination(city==='Douala'?'Yaoundé':'Douala');setSelectingOrigin(false);};
  const setDestination=(city:City,label?:string,coordinate?:MapCoordinate)=>{storeDestination(city,label,coordinate);clearSelection();};
  const setDayOffset=(offset:number)=>{storeDay(offset);clearSelection();};
  const setSeatCount=(count:number)=>{storeSeats(count);clearSelection();};
  const locate=useCallback(async()=>{const coordinate=await requestLocation();if(coordinate){mapRef.current?.recenter(coordinate,mapBottomPadding(sheetIndex));if(isPassengerHome){const city=closestCity(coordinate);storeOrigin(coordinate,t('search.myPosition'),city);if(!destinationCity)storeDestination(city==='Douala'?'Yaoundé':'Douala');}}},[requestLocation,isPassengerHome,storeOrigin,t,destinationCity,storeDestination,mapBottomPadding,sheetIndex]);
  const config=useMemo(()=>configQuery.data??{},[configQuery.data]);
  const nearestPickup=useMemo(()=>{if(!origin||!pickupQuery.data?.length)return null;return pickupQuery.data.reduce((best,point)=>distanceInKilometers(point.coordinate,origin)<distanceInKilometers(best.coordinate,origin)?point:best);},[origin,pickupQuery.data]);
  const submitRequest=useCallback(async(input:{pointId:string;city:string;departAt:string;tripId?:string|null;destination?:string|null})=>{if(!input.pointId){Alert.alert(t('requests.errorTitle'),t('requests.noPickup'));return;}setRequestBusy(true);try{await createPassengerRequest({originPointId:input.pointId,destinationCity:input.city,departAt:input.departAt,seats,tripId:input.tripId,destinationLabel:input.destination??destinationLabel});await queryClient.invalidateQueries({queryKey:['passenger-active-request']});await queryClient.invalidateQueries({queryKey:['passenger-history']});router.push(`/passenger/point` as Href);}catch{Alert.alert(t('requests.errorTitle'),t('requests.createError'));}finally{setRequestBusy(false);}},[seats,destinationLabel,queryClient,t]);
  const createFromTrip=useCallback((result:NearestResult)=>submitRequest({pointId:result.point_id,city:destinationCity??result.city,departAt:result.next_departure_at,tripId:result.trip_id,destination:destinationLabel}),[submitRequest,destinationCity,destinationLabel]);
  const publishOpenRequest=useCallback((departAt:string)=>submitRequest({pointId:nearestPickup?.id??'',city:destinationCity??'',departAt,tripId:null,destination:destinationLabel}),[submitRequest,nearestPickup,destinationCity,destinationLabel]);
  const distance=selected?formatDistance(selected.distance_meters):undefined;
  const offline=pickupQuery.offline||configQuery.offline||nearestQuery.error instanceof TypeError||/network|fetch/i.test(nearestQuery.error instanceof Error?nearestQuery.error.message:'');
  const pointEmptyTitle=t('common.map.emptyTripTitle');
  if(!hasMapKey)return <View style={[styles.container,{backgroundColor:colors.background}]}><MapUnavailable reason="missing-key"/></View>;
  return <View style={[styles.container,{backgroundColor:colors.background}]}>
    <AppMap ref={mapRef} initialCenter={DOUALA_CENTER} initialZoom={isPassengerHome?11:6.5} pins={selected?mapPins.filter(pin=>pin.id!==selected.point_id):mapPins} selectedPinId={selected?null:selectedPinId} userLocation={userLocation} route={route} routeAlternatives={routeAlternatives} routeStops={selected?[{coordinate:{latitude:selected.latitude,longitude:selected.longitude},label:selected.point_name,destination:true}]:[]} routeFitPadding={mapBottomPadding(sheetIndex)} theme={resolved} onPinPress={onPinPress} onMapPress={onMapPress}/>
    <MapFloatingControls topInset={insets.top} locationState={locationState} onSearch={()=>router.push('/search' as Href)} onZoomIn={()=>mapRef.current?.zoomIn()} onZoomOut={()=>mapRef.current?.zoomOut()} onLocate={()=>void locate()} onCompass={()=>mapRef.current?.resetNorth()}/>
    {isPassengerHome?<View style={[styles.notificationBell,{top:insets.top+spacing.x3+4}]}><NotificationBell/></View>:null}
    {selectingOrigin?<View style={[styles.selectHint,elevation.sm,{top:insets.top+84,backgroundColor:colors.orange,borderColor:colors.orange,shadowColor:colors.shadow}]}><AppText variant="label" style={{color:colors.onOrange,textAlign:'center'}}>{t('search.tapPickupPoint')}</AppText></View>:null}
    {selected&&distanceLabel?<View style={[styles.distanceChip,elevation.sm,{bottom:'23%',backgroundColor:colors.surface,borderColor:colors.border,shadowColor:colors.shadow}]}><AppText variant="label" style={{color:colors.blue}}>{distanceLabel}{routeQuery.data&&!routeQuery.data.approximate&&routeQuery.data.durationSeconds>0?` · ${t('search.routeDuration',{duration:formatDuration(routeQuery.data.durationSeconds)})}`:''}</AppText></View>:null}
    <MapBottomSheet index={sheetIndex} onIndexChange={setSheetIndex}>
      {isPassengerHome?<PassengerSearchSheet origin={origin??userLocation} originLabel={originLabel??(userLocation?t('search.myPosition'):null)} originCity={originCity} destinationCity={destinationCity} destinationLabel={destinationLabel} locationState={locationState} dayOffset={dayOffset} seats={seats} searchStarted={searchStarted} isLoading={nearestQuery.isFetching} isError={nearestQuery.isError} offline={offline} results={results} selected={selected} mode={routeMode} route={routeQuery.data??null} routeAlternative={routeAlternative} routeLoading={routeQuery.isFetching} config={config} onSelectOriginOnMap={chooseOriginOnMap} onSetDestination={setDestination} onSetDayOffset={setDayOffset} onSetSeats={setSeatCount} onSearch={startSearch} onRetry={()=>void nearestQuery.refetch()} onRetryRoute={()=>void routeQuery.refetch()} onSelectResult={selectResult} onModeChange={(mode)=>{setRouteAlternative(0);setRouteMode(mode);}} onSelectRouteAlternative={setRouteAlternative} onSelectCity={chooseCity} onCreateRequest={createFromTrip} onPublishRequest={publishOpenRequest} requestBusy={requestBusy} canPublish={Boolean(nearestPickup&&destinationCity)}/>:<><MapBottomSheetContent points={mapPins} selectedPoint={selectedPin??undefined} selectedDistance={distance}/><View style={styles.emptyPlaceholder}><EmptyState title={pointEmptyTitle} description={t('common.map.emptyTripBody')}/></View></>}
    </MapBottomSheet>
    {variant!=='passenger-home'?<View pointerEvents="none" style={[styles.emptyOverlay,{top:insets.top+78}]}><View style={[styles.emptyCard,elevation.sm,{backgroundColor:colors.surface,borderColor:colors.border,shadowColor:colors.shadow}]}><EmptyState title={pointEmptyTitle} description={t('common.map.emptyTripBody')}/></View></View>:null}
  </View>;
}
const styles=StyleSheet.create({container:{flex:1,overflow:'hidden'},notificationBell:{position:'absolute',right:spacing.x4},distanceChip:{position:'absolute',alignSelf:'center',borderWidth:1,borderRadius:16,paddingHorizontal:16,minHeight:44,justifyContent:'center'},selectHint:{position:'absolute',left:16,right:76,minHeight:48,alignItems:'center',justifyContent:'center',borderRadius:16,borderWidth:1,paddingHorizontal:10},emptyOverlay:{position:'absolute',left:16,right:76},emptyCard:{borderRadius:24,opacity:.97},emptyPlaceholder:{paddingHorizontal:12}});
