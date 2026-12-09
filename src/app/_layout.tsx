import { Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, Outfit_700Bold, useFonts } from '@expo-google-fonts/outfit';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Href, router, Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { LogBox, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import '@/global.css'; import '@/i18n';
import '@/services/live-tracking';
import { ThemeProvider, useTheme } from '@/theme/provider';
import { SessionLoadingScreen, SessionProvider, useSession } from '@/providers/SessionProvider';
import { useActiveRole } from '@/features/auth/active-role';
import * as Notifications from 'expo-notifications';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { AppUpdateNotices } from '@/components/updates/AppUpdateNotices';
import { OfflineBanner } from '@/components/base';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';
import { useNetworkState } from 'expo-network';
// DEV-BYPASS: remove before launch
import { DevBypassBadge } from '@/dev/auth-bypass';
if (__DEV__) {
  // This harmless warning originates in @gorhom/bottom-sheet 5.2.14; Reanimated ignores dependency arrays on native.
  LogBox.ignoreLogs([
    '[Reanimated] Dependencies should only be used on the web and are always ignored on native',
  ]);
}
void SplashScreen.preventAutoHideAsync();
function NavigationGate() {
  const { session, profile, fakeSession, loading, sessionExpired } = useSession();
  const { activeRole, hydrated } = useActiveRole();
  const router = useRouter(); const segments = useSegments(); const navigationState = useRootNavigationState();
  const didGate = useRef(false);
  const lastRedirect = useRef<{ target: string; requestedAt: number } | null>(null);
  useEffect(() => {
    if (loading || !hydrated || !navigationState?.key) return;
    const redirect = (target: string) => {
      const requestedAt = Date.now();
      if (lastRedirect.current?.target === target && requestedAt - lastRedirect.current.requestedAt < 1000) return;
      lastRedirect.current = { target, requestedAt };
      router.replace(target as Href);
    };
    const group = segments[0];
    if (String(group) === 'legal') return;
    if (String(group) === 'dev') {
      if (__DEV__) return;
      const target = fakeSession
        ? fakeSession.role === 'driver' ? '/driver' : '/passenger'
        : profile
          ? activeRole === 'driver' && profile.is_driver ? '/driver' : profile.is_passenger ? '/passenger' : '/role'
          : '/splash';
      router.replace(target as Href);
      return;
    }
    // DEV-BYPASS: remove before launch
    if (fakeSession && !['passenger', 'driver', 'search', 'request', 'request-report', 'notifications', 'payment', 'settings'].includes(String(group))) {
      router.replace(fakeSession.role === 'driver' ? '/driver' : '/passenger');
      return;
    }
    if (fakeSession) return;
    if (session && ['search', 'request', 'request-report', 'notifications', 'payment', 'settings'].includes(String(group))) return;
    if (session && profile) {
      didGate.current = true;
      const role = activeRole === 'driver' && profile.is_driver ? 'driver' : profile.is_passenger ? 'passenger' : profile.is_driver ? 'driver' : null;
      if (role) { if (activeRole !== role) useActiveRole.getState().setActiveRole(role); const target = role === 'driver' ? '/driver' : '/passenger'; if (group !== role) redirect(target); }
      else if (group !== 'role') redirect('/role');
    } else if (session) { return; }
    else if (sessionExpired) redirect('/auth/login');
    else if (String(group) !== 'auth' && group !== 'role' && group !== '(intro)' && group !== 'splash' && !String(group ?? '').startsWith('intro')) redirect('/splash');
    didGate.current = false;
  }, [session, profile, fakeSession, loading, hydrated, activeRole, sessionExpired, navigationState?.key, segments, router]);
  return null;
}
function NavigationFrame() {
  const { colors, resolved } = useTheme(); const { loading } = useSession(); const activeRoleHydrated = useActiveRole((s) => s.hydrated);
  useUpdateReloadBlocker('app-navigation-hydration', loading || !activeRoleHydrated);
  const network = useNetworkState();
  const offline = network.isConnected === false || network.isInternetReachable === false;
  useEffect(() => { if (Platform.OS !== 'web' || typeof document === 'undefined') return; document.documentElement.style.height='100%'; document.body.style.height='100%'; document.body.style.minHeight='100vh'; document.body.style.margin='0'; document.body.style.backgroundColor=colors.background; }, [colors.background]);
  return <>
    <StatusBar style={resolved === 'sombre' ? 'light' : 'dark'} />
    <AppUpdateNotices>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {loading || !activeRoleHydrated
          ? <View style={{ flex: 1, backgroundColor: colors.background }}>{offline ? <OfflineBanner /> : null}<SessionLoadingScreen /></View>
          : <View style={{ flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: colors.background }}>{offline ? <OfflineBanner /> : null}<DevBypassBadge /><View style={{ flex: 1 }}><Stack screenOptions={{ headerShown: false, animation: 'slide_from_right', animationDuration: 280 }} /></View></View>}
      </View>
    </AppUpdateNotices>
  </>;
}
export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, Outfit_700Bold });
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
