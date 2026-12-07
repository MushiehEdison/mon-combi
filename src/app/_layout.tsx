import { Inter_400Regular, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { Outfit_600SemiBold, useFonts } from '@expo-google-fonts/outfit';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Href, router, Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import '@/global.css'; import '@/i18n';
import '@/services/live-tracking';
import { ThemeProvider, useTheme } from '@/theme/provider';
import { SessionLoadingScreen, SessionProvider, useSession } from '@/providers/SessionProvider';
import { useActiveRole } from '@/features/auth/active-role';
import { usePendingAuth } from '@/features/auth/pending-auth';
import * as Notifications from 'expo-notifications';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { OfflineBanner } from '@/components/base';
import { useNetworkState } from 'expo-network';
void SplashScreen.preventAutoHideAsync();
function NavigationGate() {
  const { session, profile, loading, sessionExpired } = useSession();
  const { activeRole, hydrated } = useActiveRole();
  const pendingAuth = usePendingAuth((state) => state.pending);
  const router = useRouter(); const segments = useSegments(); const navigationState = useRootNavigationState();
  const didGate = useRef(false);
  useEffect(() => {
    if (loading || !hydrated || !navigationState?.key) return;
    const group = segments[0];
    if (String(group) === 'legal') return;
    if (session && ['search', 'request', 'request-report', 'notifications', 'payment'].includes(String(group))) return;
    if (session && String(group) === 'auth' && pendingAuth) return;
    if (session && profile) {
      didGate.current = true;
      const role = activeRole === 'driver' && profile.is_driver ? 'driver' : profile.is_passenger ? 'passenger' : profile.is_driver ? 'driver' : null;
      if (role) { if (activeRole !== role) useActiveRole.getState().setActiveRole(role); const target = role === 'driver' ? '/driver' : '/passenger'; if (group !== role) router.replace(target as Href); }
      else if (group !== 'role') router.replace('/role');
    } else if (session) { return; }
    else if (sessionExpired) router.replace('/auth/login' as Href);
    else if (String(group) !== 'auth' && group !== 'role' && group !== '(intro)' && group !== 'splash' && !String(group ?? '').startsWith('intro')) router.replace('/splash');
    didGate.current = false;
  }, [session, profile, loading, hydrated, activeRole, sessionExpired, navigationState?.key, segments, router, pendingAuth]);
  return null;
}
function NavigationFrame() {
  const { colors } = useTheme(); const { loading } = useSession(); const activeRoleHydrated = useActiveRole((s) => s.hydrated);
  const network = useNetworkState();
  const offline = network.isConnected === false || network.isInternetReachable === false;
  useEffect(() => { if (Platform.OS !== 'web' || typeof document === 'undefined') return; document.documentElement.style.height='100%'; document.body.style.height='100%'; document.body.style.minHeight='100vh'; document.body.style.margin='0'; document.body.style.backgroundColor=colors.background; }, [colors.background]);
  if (loading || !activeRoleHydrated) return <View style={{ flex: 1, backgroundColor: colors.background }}>{offline ? <OfflineBanner /> : null}<SessionLoadingScreen /></View>;
  return <View style={{ flex:1, width:'100%', maxWidth:480, alignSelf:'center', backgroundColor:colors.background }}>{offline?<OfflineBanner/>:null}<View style={{flex:1}}><Stack screenOptions={{ headerShown:false, animation:'fade', animationDuration:250 }} /></View></View>;
}
export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Outfit_600SemiBold, Inter_400Regular, Inter_600SemiBold });
  const [queryClient] = useState(() => new QueryClient());
  const hydrated = useActiveRole((s) => s.hydrated);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const routeFrom = (data: unknown) => {
      const route = (data as { route?: unknown } | null)?.route;
      if (typeof route === 'string' && ['/passenger/point','/passenger/destinations','/driver','/driver/map','/driver/verification','/notifications'].includes(route)) router.push(route as Href);
    };
    const subscription = Notifications.addNotificationResponseReceivedListener(response => routeFrom(response.notification.request.content.data));
    void Notifications.getLastNotificationResponseAsync().then(response => { if (response) routeFrom(response.notification.request.content.data); });
    return () => subscription.remove();
  }, []);
  useEffect(() => { if (fontsLoaded && hydrated) void SplashScreen.hideAsync(); }, [fontsLoaded, hydrated]);
  if (!fontsLoaded) return null;
  return <GestureHandlerRootView style={{ flex:1 }}><ThemeProvider><AppErrorBoundary><QueryClientProvider client={queryClient}><SessionProvider><NavigationGate /><NavigationFrame /></SessionProvider></QueryClientProvider></AppErrorBoundary></ThemeProvider></GestureHandlerRootView>;
}
