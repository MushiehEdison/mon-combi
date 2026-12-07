import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react-native';
import { Badge, Button, Card, ErrorState, AppText, OfflineBanner, Screen } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { supabase } from '@/services/supabase';
import { useSession } from '@/providers/SessionProvider';
import { useDriverProfile } from '@/features/driver/data';
import type { ServiceType } from '@/types/database';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/provider';
import { useTranslation } from 'react-i18next';

const services: ServiceType[] = ['pro', 'partage', 'cargo'];
export default function DriverServicesRoute() {
  const { t } = useTranslation(); const { colors } = useTheme(); const { user } = useSession(); const profile = useDriverProfile(); const client = useQueryClient();
  const [selection, setSelection] = useState<ServiceType[] | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(false);
  const selected=selection??profile.data?.services??[];
  const toggle = (service: ServiceType) => setSelection(current => {const values=current??profile.data?.services??[];return values.includes(service)?values.filter(value=>value!==service):[...values,service];});
  const save = async () => { if (!supabase || !user || selected.length === 0) return; setBusy(true); setError(false); const { error: saveError } = await supabase.from('driver_profiles').update({ services: selected }).eq('user_id', user.id); setBusy(false); if (saveError) { setError(true); return; } await client.invalidateQueries({ queryKey: ['driver-profile', user.id] }); router.replace('/driver'); };
  if (profile.isLoading) return <Screen style={styles.screen}><ScreenHeader title={t('driver.services.title')}/><Card><AppText>{t('common.chargement')}</AppText></Card></Screen>;
  if (profile.isError || !profile.data) return <Screen style={styles.screen}><ScreenHeader title={t('driver.services.title')}/><ErrorState title={t('driver.error')} onRetry={()=>void profile.refetch()}/><OfflineBanner/></Screen>;
  return <Screen style={styles.screen}><ScrollView contentContainerStyle={styles.content}><ScreenHeader title={t('driver.services.title')}/><AppText style={{color:colors.textMuted}}>{t('driver.services.subtitle')}</AppText>
    {services.map(service=>{const isSelected=selected.includes(service);return <Pressable key={service} accessibilityRole="button" accessibilityState={{selected:isSelected}} accessibilityLabel={t(`driver.services.${service}.name`)} onPress={()=>toggle(service)}><Card style={[styles.serviceCard,{borderColor:isSelected?colors.blue:colors.border,borderWidth:isSelected?2:1}]}><View style={styles.cardHead}><AppText variant="section" style={{flex:1}}>{t(`driver.services.${service}.name`)}</AppText>{service==='cargo'?<Badge tone="warning">{t('common.role.enTest')}</Badge>:null}<View style={[styles.check,{borderColor:isSelected?colors.blue:colors.border,backgroundColor:isSelected?colors.blue:colors.surface}]}>{isSelected?<Check size={15} color={colors.white}/>:null}</View></View><AppText>{t(`driver.services.${service}.description`)}</AppText><AppText variant="caption" style={{color:colors.textMuted}}>{t(`driver.services.${service}.rule`)}</AppText></Card></Pressable>;})}
    <Card style={{backgroundColor:colors.blueTint}}><AppText variant="caption" style={{color:colors.blue}}>{t('driver.services.verificationNote')}</AppText></Card>
    {error?<><ErrorState title={t('driver.services.saveError')}/><OfflineBanner/></>:null}<Button disabled={!selected.length} loading={busy} onPress={()=>void save()}>{t('common.continuer')}</Button></ScrollView></Screen>;
}
const styles=StyleSheet.create({screen:{padding:spacing.x4},content:{gap:spacing.x4,paddingBottom:spacing.x8},serviceCard:{gap:spacing.x3},cardHead:{flexDirection:'row',alignItems:'center',gap:spacing.x2},check:{width:26,height:26,borderRadius:13,borderWidth:1,alignItems:'center',justifyContent:'center'}});
