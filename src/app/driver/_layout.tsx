import { Clock, Home, Map, UserRound, Wallet } from 'lucide-react-native';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FloatingTabBar } from '@/components/tab-options';
import { useMemo } from 'react';

export default function DriverTabsLayout() {
  const { t } = useTranslation();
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
