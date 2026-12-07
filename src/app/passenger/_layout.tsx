import { Clock, Home, MapPin, Settings } from 'lucide-react-native';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/provider';
import { useActiveRequest } from '@/features/passenger/requests';

export default function PassengerTabsLayout() {
  useActiveRequest();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const tabs = [
    { name: 'index', label: t('common.tabs.home'), icon: Home },
    { name: 'point', label: t('common.tabs.point'), icon: MapPin },
    { name: 'destinations', label: t('common.tabs.destinations'), icon: Clock },
    { name: 'settings', label: t('common.tabs.settings'), icon: Settings },
  ] as const;
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.orangeText, tabBarInactiveTintColor: colors.textMuted, tabBarStyle: { height: 64 + insets.bottom, paddingTop: 4, paddingBottom: insets.bottom, backgroundColor: colors.surface, borderTopColor: colors.border, borderTopWidth: 1 }, tabBarItemStyle: { minHeight: 56 }, tabBarLabelStyle: { fontSize: 12, fontFamily: 'Inter_400Regular' } }}>
    {tabs.map(({ name, label, icon: Icon }) => <Tabs.Screen key={name} name={name} options={{ title: label, tabBarAccessibilityLabel: label, tabBarIcon: ({ color }) => <Icon size={20} color={color} /> }} />)}
  </Tabs>;
}
