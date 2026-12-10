import { Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, Outfit_700Bold, useFonts } from '@expo-google-fonts/outfit';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Href, router, Stack, usePathname, useRootNavigationState, useRouter } from 'expo-router';
import Constants from 'expo-constants';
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
import { getNavigationDecision, stripBasePath } from '@/features/auth/navigation-decision';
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
function NavigationFrame() {
  const { colors, resolved } = useTheme();
  const { session, profile, fakeSession, loading, profileLoading, sessionExpired } = useSession();
  const { activeRole, hydrated: activeRoleHydrated } = useActiveRole();
  const pathname = usePathname();
  const navigationState = useRootNavigationState();
  const navigationRouter = useRouter();
  const driverProfile = useDriverProfile();
  const pendingTarget = useRef<string | null>(null);
  const configuredBasePath = Constants.expoConfig?.experiments?.baseUrl;
  const basePath = typeof configuredBasePath === 'string' ? configuredBasePath : '';
  const currentPathname = pathname ?? '/';
  const normalizedPath = stripBasePath(currentPathname, basePath);
  const isDriverPath = normalizedPath === '/driver' || normalizedPath.startsWith('/driver/');
  const role = fakeSession?.role ?? (
    activeRole === 'driver' && profile?.is_driver
      ? 'driver'
      : activeRole === 'passenger' && profile?.is_passenger
        ? 'passenger'
        : profile?.is_passenger
          ? 'passenger'
          : profile?.is_driver
            ? 'driver'
            : null
  );
  const decision = getNavigationDecision({
    pathname: currentPathname,
    basePath,
    authenticated: Boolean(fakeSession || session),
    sessionExpired,
    role,
    isAdmin: Boolean(profile?.is_admin),
    isDevelopment: __DEV__,
    loading: {
      session: !fakeSession && loading,
      profile: !fakeSession && profileLoading,
      role: !activeRoleHydrated || !navigationState?.key,
      verification: isDriverPath && role === 'driver' && driverProfile.isLoading,
    },
    verificationStatus: driverProfile.data?.verification_status ?? null,
    onboardingFlags: {
      profile: Boolean(profile?.full_name?.trim() && profile.phone),
      services: Boolean(driverProfile.data?.services.length),
    },
  });
  const redirectTarget = decision.kind === 'redirect' ? decision.target : null;
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);
  if (!initialLoadComplete && decision.kind === 'allow') setInitialLoadComplete(true);
  useEffect(() => {
    if (!redirectTarget) {
      pendingTarget.current = null;
      return;
    }
    if (pendingTarget.current === redirectTarget) return;
    pendingTarget.current = redirectTarget;
    if (session && profile && (redirectTarget === '/driver' || redirectTarget === '/passenger')) {
      const targetRole = redirectTarget === '/driver' ? 'driver' : 'passenger';
      if (activeRole !== targetRole) useActiveRole.getState().setActiveRole(targetRole);
    }
    navigationRouter.replace(redirectTarget as Href);
  }, [activeRole, navigationRouter, profile, redirectTarget, session]);

  useUpdateReloadBlocker('app-navigation-hydration', decision.kind !== 'allow' || loading || profileLoading);
  const network = useNetworkState();
  const offline = network.isConnected === false || network.isInternetReachable === false;
  useEffect(() => { if (Platform.OS !== 'web' || typeof document === 'undefined') return; document.documentElement.style.height='100%'; document.body.style.height='100%'; document.body.style.minHeight='100vh'; document.body.style.margin='0'; document.body.style.backgroundColor=colors.background; }, [colors.background]);
  return <>
    <StatusBar style={resolved === 'sombre' ? 'light' : 'dark'} />
    <AppUpdateNotices>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {!initialLoadComplete && decision.kind !== 'allow'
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
  return <GestureHandlerRootView style={{ flex:1 }}><ThemeProvider><AppErrorBoundary><QueryClientProvider client={queryClient}><SessionProvider><NavigationFrame /></SessionProvider></QueryClientProvider></AppErrorBoundary></ThemeProvider></GestureHandlerRootView>;
}
