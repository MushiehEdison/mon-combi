import { Clock, Home, MapPin, Settings } from 'lucide-react-native';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useMemo } from 'react';
import { FloatingTabBar } from '@/components/tab-options';
import { useActiveRequest } from '@/features/passenger/requests';

export default function PassengerTabsLayout() {
  useActiveRequest();
  const { t } = useTranslation();
  const tabs = useMemo(() => [
    { name: 'index', label: t('common.tabs.home'), icon: Home },
    { name: 'point', label: t('common.tabs.point'), icon: MapPin },
    { name: 'destinations', label: t('common.tabs.destinations'), icon: Clock },
    { name: 'settings', label: t('common.tabs.settings'), icon: Settings },
  ] as const, [t]);
  const iconMap = useMemo(() => Object.fromEntries(tabs.map((tab) => [tab.name, tab.icon])), [tabs]);
  return <Tabs tabBar={(props) => <FloatingTabBar {...props} icons={iconMap} />} screenOptions={{ headerShown: false, animation: 'none' }}>
    {tabs.map(({ name, label }) => <Tabs.Screen key={name} name={name} options={{ title: label, tabBarAccessibilityLabel: label }} />)}
  </Tabs>;
}
