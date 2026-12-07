import { Clock, Home, Map, UserRound, Wallet } from 'lucide-react-native';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/provider';
import { useDriverProfile } from '@/features/driver/data';
import { router, type Href, useSegments } from 'expo-router';
import { useEffect } from 'react';

export default function DriverTabsLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const driverProfile=useDriverProfile();const segments=useSegments();
  useEffect(()=>{if(driverProfile.data&&driverProfile.data.services.length===0&&String(segments[1])!=='services')router.replace('/driver/services' as unknown as Href);},[driverProfile.data,segments]);
  const tabs = [
    { name: 'index', label: t('common.tabs.home'), icon: Home },
    { name: 'map', label: t('common.tabs.map'), icon: Map },
    { name: 'history', label: t('common.tabs.history'), icon: Clock },
    { name: 'payments', label: t('common.tabs.payments'), icon: Wallet },
    { name: 'profile', label: t('common.tabs.profile'), icon: UserRound },
  ] as const;
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.orangeText, tabBarInactiveTintColor: colors.textMuted, tabBarStyle: { height: 64 + insets.bottom, paddingTop: 4, paddingBottom: insets.bottom, backgroundColor: colors.surface, borderTopColor: colors.border, borderTopWidth: 1 }, tabBarItemStyle: { minHeight: 56 }, tabBarLabelStyle: { fontSize: 12, fontFamily: 'Inter_400Regular' } }}>
    {tabs.map(({ name, label, icon: Icon }) => <Tabs.Screen key={name} name={name} options={{ title: label, tabBarAccessibilityLabel: label, tabBarIcon: ({ color }) => <Icon size={20} color={color} /> }} />)}
    <Tabs.Screen name="services" options={{ href: null }} />
    <Tabs.Screen name="vehicle" options={{ href: null }} />
    <Tabs.Screen name="documents" options={{ href: null }} />
    <Tabs.Screen name="verification" options={{ href: null }} />
    <Tabs.Screen name="trip/[id]" options={{ href: null }} />
  </Tabs>;
}
