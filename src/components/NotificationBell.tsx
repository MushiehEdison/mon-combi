import { router } from 'expo-router';
import { Bell } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/base';
import { ICON_STROKE } from '@/components/ui-kit';
import { useNotifications } from '@/features/notifications/data';
import { useTheme } from '@/theme/provider';
import { elevation, radius } from '@/theme/tokens';
import { useTranslation } from 'react-i18next';
import type { Href } from 'expo-router';
export function NotificationBell() {
  const { t } = useTranslation(); const { colors } = useTheme(); const query = useNotifications(); const count = query.unreadCount.data ?? 0;
  return <Pressable accessibilityRole="button" accessibilityLabel={t('notifications.open')} onPress={() => router.push('/notifications' as Href)} style={[styles.button, elevation.md, { backgroundColor: colors.surface, shadowColor: colors.shadow }]}>
    <Bell size={21} strokeWidth={ICON_STROKE} color={colors.text} />
    {count > 0 ? <View style={[styles.badge, { backgroundColor: colors.orange, borderColor: colors.surface }]}><AppText variant="caption" style={{ color: colors.onOrange, fontSize: 10, lineHeight: 12, fontFamily: 'Outfit_600SemiBold' }}>{count > 99 ? '99+' : count}</AppText></View> : null}
  </Pressable>;
}
const styles = StyleSheet.create({ button: { width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' }, badge: { position: 'absolute', right: -4, top: -4, minWidth: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 } });
