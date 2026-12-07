import { router } from 'expo-router';
import { Bell } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/base';
import { useNotifications } from '@/features/notifications/data';
import { useTheme } from '@/theme/provider';
import { useTranslation } from 'react-i18next';
import type { Href } from 'expo-router';
export function NotificationBell() {
  const { t } = useTranslation(); const { colors } = useTheme(); const query = useNotifications(); const count = query.unreadCount.data ?? 0;
  return <Pressable accessibilityRole="button" accessibilityLabel={t('notifications.open')} onPress={() => router.push('/notifications' as Href)} style={[styles.button,{backgroundColor:colors.surface,borderColor:colors.border}]}><Bell size={21} color={colors.text}/>{count>0?<View style={[styles.badge,{backgroundColor:colors.error}]}><AppText variant="caption" style={{color:colors.white,fontSize:10}}>{count>99?'99+':count}</AppText></View>:null}</Pressable>;
}
const styles=StyleSheet.create({button:{width:48,height:48,borderRadius:24,borderWidth:1,alignItems:'center',justifyContent:'center'},badge:{position:'absolute',right:-2,top:-2,minWidth:18,height:18,borderRadius:9,alignItems:'center',justifyContent:'center',paddingHorizontal:3}});
