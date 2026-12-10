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
import { getNavigationTarget } from '@/features/auth/navigation-decision';
import { useDriverProfile } from '@/features/driver/data';
import * as Notifications from 'expo-notifications';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { AppUpdateNotices } from '@/components/updates/AppUpdateNotices';
import { OfflineBanner } from '@/components/base';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';
import { useNetworkState } from 'expo-network';
// DEV-BYPASS: remove before launch
import { DevBypassBadge } from '@/dev/auth-bypass';
const notificationRoutes = ['/passenger/point', '/passenger/destinations', '/driver', '/driver/map', '/driver/verification', '/driver/services', '/driver/history'];
function isNotificationRoute(route: unknown): route is string {
  return typeof route === 'string'
    && (notificationRoutes.includes(route)
      || /^\/request\/[a-zA-Z0-9-]+$/.test(route)
      || /^\/payment\/[a-zA-Z0-9-]+$/.test(route));
}
if (__DEV__) {
  // This harmless warning originates in @gorhom/bottom-sheet 5.2.14; Reanimated ignores dependency arrays on native.
  LogBox.ignoreLogs([
    '[Reanimated] Dependencies should only be used on the web and are always ignored on native',
  ]);
}
void SplashScreen.preventAutoHideAsync();
function NavigationGate() {
  const { session, profile, fakeSession, loading, profileLoading, sessionExpired } = useSession();
  const { activeRole, hydrated } = useActiveRole();
  const router = useRouter(); const segments = useSegments(); const navigationState = useRootNavigationState();
  const driverProfile = useDriverProfile();
  const pendingTarget = useRef<string | null>(null);
  useEffect(() => {
    if (loading || profileLoading || !hydrated || !navigationState?.key) return;
    const group = segments[0];
    if (String(group) === 'legal') return;
    if (String(group) === 'admin' && profile?.is_admin) return;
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
    const target = getNavigationTarget({
      authenticated: Boolean(session),
      sessionExpired,
      profileLoaded: !profileLoading,
      profile,
      roleHydrated: hydrated,
      activeRole,
      driverProfileLoaded: !driverProfile.isLoading,
      driverProfile: driverProfile.data ?? null,
      currentSegments: segments.map(String),
    });
    if (!target) {
      pendingTarget.current = null;
      return;
    }
    if (pendingTarget.current === target) return;
    pendingTarget.current = target;
    if (session && profile && target !== '/role') {
      const role = target.startsWith('/driver') ? 'driver' : target.startsWith('/passenger') ? 'passenger' : null;
      if (role && activeRole !== role) useActiveRole.getState().setActiveRole(role);
    }
    router.replace(target as Href);
  }, [session, profile, fakeSession, loading, profileLoading, hydrated, activeRole, sessionExpired, navigationState?.key, segments, driverProfile.isLoading, driverProfile.data, router]);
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
      if (isNotificationRoute(route)) router.push(route as Href);
    };
    const subscription = Notifications.addNotificationResponseReceivedListener(response => routeFrom(response.notification.request.content.data));
    void Notifications.getLastNotificationResponseAsync().then(response => { if (response) routeFrom(response.notification.request.content.data); });
    return () => subscription.remove();
  }, []);
  useEffect(() => { if (fontsLoaded && hydrated) void SplashScreen.hideAsync(); }, [fontsLoaded, hydrated]);
  if (!fontsLoaded) return null;
  return <GestureHandlerRootView style={{ flex:1 }}><ThemeProvider><AppErrorBoundary><QueryClientProvider client={queryClient}><SessionProvider><NavigationGate /><NavigationFrame /></SessionProvider></QueryClientProvider></AppErrorBoundary></ThemeProvider></GestureHandlerRootView>;
}
