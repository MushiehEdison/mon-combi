import Constants from 'expo-constants';
import { createContext, useContext, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppText, Button, Card } from '@/components/base';
import { useConfig } from '@/features/passenger/data';
import { useTheme } from '@/theme/provider';
import { radius, spacing } from '@/theme/tokens';
import { compareAppVersions, useAppUpdates, type UpdateCheckResult } from '@/services/app-updates';
import { getUpdateRoutePolicy } from '@/services/update-reload-policy';
import * as Application from 'expo-application';

const RELEASES_URL = 'https://github.com/MushiehEdison/mon-combi/releases/latest';
const AppUpdateCheckContext = createContext<((force?: boolean) => Promise<UpdateCheckResult>) | null>(null);
const unavailableUpdateCheck = async (): Promise<UpdateCheckResult> => 'unavailable';

export function useManualAppUpdateCheck() {
  return useContext(AppUpdateCheckContext) ?? unavailableUpdateCheck;
}

function configText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return String(value);
  return '';
}

export function AppUpdateNotices({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const config = useConfig();
  const checkForUpdates = useAppUpdates();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [maintenanceDismissed, setMaintenanceDismissed] = useState(false);
  const configData = config.data;
  const minimumVersion = configText(configData && 'min_app_version' in configData ? configData.min_app_version : undefined);
  const installedVersion = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '';
  const versionComparison = compareAppVersions(installedVersion, minimumVersion);
  const requiresNativeUpdate = Platform.OS !== 'web' && !config.isError && Boolean(minimumVersion)
    && versionComparison !== null && versionComparison < 0;
  const maintenance = configText(configData && 'maintenance_message' in configData ? configData.maintenance_message : undefined);
  const downloadUrl = configText(configData && 'apk_download_url' in configData ? configData.apk_download_url : undefined) || RELEASES_URL;
  const routePolicy = getUpdateRoutePolicy(pathname ?? '/', false);

  if (!routePolicy.showNotices) {
    return <AppUpdateCheckContext.Provider value={checkForUpdates}>{children}</AppUpdateCheckContext.Provider>;
  }

  if (requiresNativeUpdate) {
    return (
      <AppUpdateCheckContext.Provider value={checkForUpdates}>
        <View style={[styles.blocking, { backgroundColor: colors.background, paddingTop: insets.top + spacing.x5, paddingBottom: insets.bottom + spacing.x5 }]}>
          <Card style={styles.noticeCard}>
            <AppText variant="title">{t('appUpdates.requiredTitle')}</AppText>
            <AppText style={{ color: colors.textMuted }}>{t('appUpdates.requiredBody')}</AppText>
            <Button onPress={() => void Linking.openURL(downloadUrl).catch((error: unknown) => {
              if (__DEV__) console.warn('[updates] Impossible d’ouvrir le téléchargement.', error);
            })}>{t('appUpdates.download')}</Button>
          </Card>
        </View>
      </AppUpdateCheckContext.Provider>
    );
  }

  return (
    <AppUpdateCheckContext.Provider value={checkForUpdates}>
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        {maintenance && !maintenanceDismissed ? (
          <View style={[styles.banner, { backgroundColor: colors.blueTint, marginTop: insets.top + spacing.x2 }]}>
            <View style={styles.message}>
              <AppText variant="label">{t('appUpdates.maintenance')}</AppText>
              <AppText variant="caption">{maintenance}</AppText>
            </View>
            <Button variant="ghost" onPress={() => setMaintenanceDismissed(true)}>{t('appUpdates.maintenanceDismiss')}</Button>
          </View>
        ) : null}
        {children}
      </View>
    </AppUpdateCheckContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  blocking: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.x5 },
  noticeCard: { gap: spacing.x4, borderRadius: radius.card },
  banner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.x3, borderWidth: 1, borderRadius: radius.card, marginHorizontal: spacing.x3, marginTop: spacing.x2, padding: spacing.x3 },
  message: { flex: 1 },
});
