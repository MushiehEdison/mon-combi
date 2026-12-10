import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AppText, Badge, Button, Card, EmptyState, ErrorState, OfflineBanner, Screen, Skeleton } from '@/components/base';
import { DetailTable, RouteBlock, UnderlineTabs } from '@/components/ui-kit';
import { ScreenHeader } from '@/components/ScreenHeader';
import { usePassengerHistory } from '@/features/passenger/requests';
import type { RequestHistoryItem } from '@/types/database';
import { formatDate, formatMoney, formatTime, getDoualaDay } from '@/utils/format';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';

type Filter = 'all'|'today'|'yesterday'|'week'|'month';
export default function PassengerDestinationsRoute() {
  const { t }=useTranslation(); const [filter,setFilter]=useState<Filter>('all'); const query=usePassengerHistory();
  const items=useMemo(()=>query.data?.pages.flat()??[],[query.data]);
  const visible=useMemo(()=>{let start:string|null=null;let end:string|null=null;if(filter==='today'){const d=getDoualaDay();start=d.from;end=d.to;}else if(filter==='yesterday'){const d=getDoualaDay(-1);start=d.from;end=d.to;}else if(filter==='week'){const today=getDoualaDay();const weekday=new Date(`${today.key}T12:00:00Z`).getUTCDay();const d=getDoualaDay(-((weekday+6)%7));start=d.from;end=today.to;}else if(filter==='month'){const d=getDoualaDay();start=new Date(`${d.key.slice(0,7)}-01T00:00:00+01:00`).toISOString();end=d.to;}return items.filter(item=>!start||(item.depart_at>=start&&item.depart_at<=end!));},[items,filter]);
  return <Screen><ScreenHeader padded title={t('common.tabs.destinations')}/>{query.offline?<OfflineBanner/>:null}<View style={styles.filters}><UnderlineTabs value={filter} onChange={setFilter} options={(['all','today','yesterday','week','month'] as const).map(key=>({key,label:t(`requests.filters.${key}`)}))}/></View>
    {query.isLoading?<View style={styles.list}><Skeleton height={156}/><Skeleton height={156}/></View>:query.isError?<><ErrorState title={t('requests.errorTitle')} onRetry={()=>void query.refetch()}/>{query.error instanceof TypeError||/network|fetch/i.test(query.error instanceof Error?query.error.message:'')?<OfflineBanner/>:null}</>:visible.length===0?<EmptyState title={t('requests.historyEmpty')} description={t('requests.historyEmptyBody')}/>:<FlatList data={visible} keyExtractor={item=>item.id} contentContainerStyle={styles.list} onEndReached={()=>{if(query.hasNextPage&&!query.isFetchingNextPage)void query.fetchNextPage();}} onEndReachedThreshold={0.5} ListFooterComponent={query.isFetchingNextPage?<Skeleton height={100}/>:<></>} renderItem={({item})=><HistoryCard item={item} onPress={()=>router.push(`/request/${item.id}` as Href)}/>}/>}
  </Screen>;
}
function HistoryCard({item,onPress}:{item:RequestHistoryItem;onPress:()=>void}){
  const{t}=useTranslation();const{colors}=useTheme();
  const from=item.destination_city==='Douala'?'Yaoundé':'Douala';
  const rows:[string,string][]=[[t('requests.detailWhen'),`${formatDate(item.depart_at)}, ${formatTime(item.depart_at)}`]];
  if(item.driver_name)rows.push([t('requests.detailDriver'),item.driver_name]);
  rows.push([t('requests.detailSeats'),String(item.seats)],[t('requests.detailAmount'),item.total_amount!==null?formatMoney(item.total_amount):t('requests.amountUnknown')]);
  return <Card>
    <Pressable accessibilityRole="button" accessibilityLabel={t('requests.cardAccessibility',{date:formatDate(item.depart_at),point:item.point_name})} onPress={onPress}>
      <View style={styles.cardHead}><AppText variant="label" style={{color:colors.textMuted}}>{formatDate(item.depart_at)}</AppText><Badge tone={item.status==='annulee'?'error':item.status==='en_attente'?'warning':'success'}>{t(`requests.status.${item.status}`)}</Badge></View>
      <RouteBlock pickupLabel={from} pickup={`${item.point_name}${item.landmark?` · ${item.landmark}`:''}`} destinationLabel={item.destination_city} destination={t('requests.route',{from,to:item.destination_city})}/>
      <DetailTable rows={rows}/>
    </Pressable>
    {item.status==='terminee'&&item.payment_paid?<Button compact variant="secondary" onPress={onPress}>{t('ratings.rateDriver')}</Button>:null}
  </Card>;
}
const styles=StyleSheet.create({filters:{paddingHorizontal:spacing.x4,paddingTop:spacing.x4},filter:{minHeight:48,justifyContent:'center',paddingHorizontal:spacing.x3,borderWidth:1,borderRadius:999},list:{padding:spacing.x4,gap:spacing.x4},cardHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:spacing.x2}});
