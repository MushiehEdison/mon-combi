import { Clock, Home, Map, UserRound, Wallet } from 'lucide-react-native';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FloatingTabBar } from '@/components/tab-options';
import { useDriverProfile } from '@/features/driver/data';
import { router, type Href, useSegments } from 'expo-router';
import { useEffect, useMemo } from 'react';

export default function DriverTabsLayout() {
  const { t } = useTranslation();
  const driverProfile=useDriverProfile();const segments=useSegments() as string[];
  useEffect(()=>{const screen=String(segments[1]);if(segments[0]==='driver'&&driverProfile.data&&driverProfile.data.services.length===0&&!['services','vehicle','documents','verification'].includes(screen))router.replace('/driver/services' as unknown as Href);},[driverProfile.data,segments]);
  const tabs = useMemo(() => [
    { name: 'index', label: t('common.tabs.home'), icon: Home },
    { name: 'map', label: t('common.tabs.map'), icon: Map },
    { name: 'history', label: t('common.tabs.history'), icon: Clock },
    { name: 'payments', label: t('common.tabs.payments'), icon: Wallet },
    { name: 'profile', label: t('common.tabs.profile'), icon: UserRound },
  ] as const, [t]);
  const iconMap = useMemo(() => Object.fromEntries(tabs.map((tab) => [tab.name, tab.icon])), [tabs]);
  return <Tabs tabBar={(props) => <FloatingTabBar {...props} icons={iconMap} />} screenOptions={{ headerShown: false, animation: 'none' }}>
    {tabs.map(({ name, label }) => <Tabs.Screen key={name} name={name} options={{ title: label, tabBarAccessibilityLabel: label }} />)}
    <Tabs.Screen name="services" options={{ href: null }} />
    <Tabs.Screen name="vehicle" options={{ href: null }} />
    <Tabs.Screen name="documents" options={{ href: null }} />
    <Tabs.Screen name="verification" options={{ href: null }} />
    <Tabs.Screen name="trip/[id]" options={{ href: null }} />
  </Tabs>;
}
