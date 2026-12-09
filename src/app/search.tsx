import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { ArrowLeft, MapPin, Search, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AppText, Button, Card, Screen } from '@/components/base';
import { usePassengerSearch, type City } from '@/features/passenger/search-state';
import { usePlaceSearch, type PlaceResult } from '@/features/search/geocoding';
import { DOUALA_CENTER, distanceInKilometers } from '@/features/map/points';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';
import { useTranslation } from 'react-i18next';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';

const RECENT_KEY = 'mon-combi-recent-destinations';
const CITY_CENTERS = { Douala: DOUALA_CENTER, 'Yaoundé': { latitude: 3.866, longitude: 11.517 } } as const;
function cityFor(coordinate: PlaceResult['coordinate']): City { return distanceInKilometers(coordinate, CITY_CENTERS.Douala) <= distanceInKilometers(coordinate, CITY_CENTERS.Yaoundé) ? 'Douala' : 'Yaoundé'; }
function useDebounced(value: string, delay = 400) { const [debounced, setDebounced] = useState(value); useEffect(() => { const timer = setTimeout(() => setDebounced(value), delay); return () => clearTimeout(timer); }, [value, delay]); return debounced; }
export default function PassengerSearchScreen() {
  const { t } = useTranslation(); const { colors } = useTheme();
  const [query, setQuery] = useState(''); const debounced = useDebounced(query);
  const [recent, setRecent] = useState<PlaceResult[]>([]);
  const savedOrigin = usePassengerSearch((state) => state.origin);
  const { data, isFetching, isError, error } = usePlaceSearch(debounced, savedOrigin);
  const setDestination = usePassengerSearch((state) => state.setDestination);
  const isConfigured = Boolean(process.env.EXPO_PUBLIC_MAPTILER_KEY);
  useUpdateReloadBlocker('passenger-search-form', Boolean(query.trim()));
  useEffect(() => { let alive = true; void AsyncStorage.getItem(RECENT_KEY).then((value) => { if (alive && value) { try { setRecent(JSON.parse(value) as PlaceResult[]); } catch { setRecent([]); } } }); return () => { alive = false; }; }, []);
  const selectingRecent = query.trim().length < 2;
  const results = useMemo(() => data ?? [], [data]);
  const visiblePlaces = selectingRecent ? recent : debounced === query.trim() ? results : [];
  const select = async (place: PlaceResult) => {
    const city = cityFor(place.coordinate);
    setDestination(city, place.placeName, place.coordinate);
    const next = [place, ...recent.filter((item) => item.id !== place.id)].slice(0, 8);
    setRecent(next); await AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next));
    router.back();
  };
  return <Screen style={styles.screen}><View style={styles.header}><Pressable accessibilityRole="button" accessibilityLabel={t('search.back')} onPress={() => router.back()} style={[styles.back,{backgroundColor:colors.surface}]}><ArrowLeft size={21} strokeWidth={1.75} color={colors.text}/></Pressable><AppText variant="section" style={{flex:1,textAlign:'center',marginRight:48}}>{t('search.title')}</AppText></View>
    <View style={[styles.inputWrap,{backgroundColor:colors.surfaceMuted,borderColor:colors.surfaceMuted}]}><Search size={19} strokeWidth={1.75} color={colors.text}/><TextInput accessibilityLabel={t('search.inputLabel')} autoFocus value={query} onChangeText={setQuery} placeholder={t('search.placeholder')} placeholderTextColor={colors.textMuted} returnKeyType="search" style={[styles.input,{color:colors.text}]}/>{query?<Pressable accessibilityRole="button" accessibilityLabel={t('search.clear')} onPress={()=>setQuery('')} style={styles.clear}><X size={19} color={colors.textMuted}/></Pressable>:null}</View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
      {!isConfigured?<Card><AppText style={{color:colors.error}}>{t('search.missingKey')}</AppText></Card>:null}
      {isFetching?<View style={styles.state}><ActivityIndicator color={colors.blue}/><AppText style={{color:colors.textMuted}}>{t('common.chargement')}</AppText></View>:null}
      {isError&&debounced===query.trim()&&query.trim().length>=2?<View style={styles.state}><AppText style={{color:colors.error}}>{error instanceof Error&&error.message==='maptiler_configuration'?t('search.missingKey'):t('search.error')}</AppText></View>:null}
      {!isFetching&&!isError&&!selectingRecent&&debounced===query.trim()&&results.length===0?<View style={styles.state}><MapPin size={24} color={colors.textMuted}/><AppText>{t('search.empty')}</AppText></View>:null}
      {selectingRecent&&recent.length>0?<AppText variant="section">{t('search.recent')}</AppText>:null}
      {visiblePlaces.map((place)=><Pressable key={place.id} accessibilityRole="button" accessibilityLabel={t('search.resultLabel',{name:place.placeName})} onPress={()=>void select(place)} style={[styles.result,{borderBottomColor:colors.border}]}><View style={[styles.placeIcon,{backgroundColor:colors.surface}]}><MapPin size={20} strokeWidth={1.75} color={colors.text}/></View><View style={styles.placeCopy}><AppText variant="label" numberOfLines={1}>{place.name}</AppText><AppText variant="caption" numberOfLines={2} style={{color:colors.textMuted}}>{place.placeName}</AppText></View></Pressable>)}
    </ScrollView><Button variant="ghost" onPress={()=>router.back()}>{t('common.annuler')}</Button>
  </Screen>;
}
const styles=StyleSheet.create({screen:{padding:spacing.x4,gap:spacing.x3},header:{minHeight:50,flexDirection:'row',alignItems:'center',gap:spacing.x3},back:{width:48,height:48,borderRadius:16,alignItems:'center',justifyContent:'center'},inputWrap:{minHeight:56,borderWidth:1.5,borderRadius:16,paddingHorizontal:spacing.x4,flexDirection:'row',alignItems:'center',gap:spacing.x2},input:{flex:1,minHeight:50,fontSize:16},clear:{width:48,height:48,alignItems:'center',justifyContent:'center'},list:{gap:spacing.x2,paddingBottom:spacing.x4},result:{minHeight:72,flexDirection:'row',alignItems:'center',gap:spacing.x3,borderBottomWidth:1,paddingVertical:spacing.x2},placeIcon:{width:44,height:44,borderRadius:14,alignItems:'center',justifyContent:'center'},placeCopy:{flex:1,gap:4},state:{minHeight:90,alignItems:'center',justifyContent:'center',gap:spacing.x2}});
