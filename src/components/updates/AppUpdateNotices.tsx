import Constants from 'expo-constants';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText, Button, Card } from '@/components/base';
import { useConfig } from '@/features/passenger/data';
import { useTheme } from '@/theme/provider';
import { radius, spacing } from '@/theme/tokens';
import { compareAppVersions, useAppUpdates } from '@/services/app-updates';
import { useIsUpdateReloadBlocked } from '@/services/update-reload-guard';
import * as Application from 'expo-application';

const RELEASES_URL = 'https://github.com/MushiehEdison/mon-combi/releases/latest';

function configText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return String(value);
  return '';
}

export function AppUpdateNotices({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const config = useConfig();
  const updates = useAppUpdates();
  const reloadBlocked = useIsUpdateReloadBlocked();
  const [maintenanceDismissed, setMaintenanceDismissed] = useState(false);
  const configData = config.data;
  const minimumVersion = configText(configData && 'min_app_version' in configData ? configData.min_app_version : undefined);
  const installedVersion = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '';
  const versionComparison = compareAppVersions(installedVersion, minimumVersion);
  const requiresNativeUpdate = Platform.OS !== 'web' && !config.isError && Boolean(minimumVersion)
    && versionComparison !== null && versionComparison < 0;
  const maintenance = configText(configData && 'maintenance_message' in configData ? configData.maintenance_message : undefined);
  const downloadUrl = configText(configData && 'apk_download_url' in configData ? configData.apk_download_url : undefined) || RELEASES_URL;

  if (requiresNativeUpdate) {
    return (
      <View style={[styles.blocking, { backgroundColor: colors.background }]}>
        <Card style={styles.noticeCard}>
          <AppText variant="title">{t('appUpdates.requiredTitle')}</AppText>
          <AppText style={{ color: colors.textMuted }}>{t('appUpdates.requiredBody')}</AppText>
          <Button onPress={() => void Linking.openURL(downloadUrl).catch((error: unknown) => {
            if (__DEV__) console.warn('[updates] Impossible d’ouvrir le téléchargement.', error);
          })}>{t('appUpdates.download')}</Button>
        </Card>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {maintenance && !maintenanceDismissed ? (
        <View style={[styles.banner, { backgroundColor: colors.blueTint }]}>
          <View style={styles.message}>
            <AppText variant="label">{t('appUpdates.maintenance')}</AppText>
            <AppText variant="caption">{maintenance}</AppText>
          </View>
          <Button variant="ghost" onPress={() => setMaintenanceDismissed(true)}>{t('appUpdates.maintenanceDismiss')}</Button>
        </View>
      ) : null}
      {updates.enabled && updates.ready ? (
        <View style={[styles.banner, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <AppText variant="label" style={styles.message}>{t('appUpdates.ready')}</AppText>
          <View style={styles.restart}>
            <Button disabled={reloadBlocked} onPress={() => void updates.restart()}>{t('appUpdates.restart')}</Button>
            {reloadBlocked ? <AppText variant="caption" style={{ color: colors.textMuted }}>{t('appUpdates.restartBlocked')}</AppText> : null}
          </View>
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  blocking: { ...StyleSheet.absoluteFill, zIndex: 1000, justifyContent: 'center', padding: spacing.x5 },
  noticeCard: { gap: spacing.x4, borderRadius: radius.card },
  banner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.x3, borderWidth: 1, borderRadius: radius.card, marginHorizontal: spacing.x3, marginTop: spacing.x2, padding: spacing.x3 },
  message: { flex: 1 },
  restart: { alignItems: 'flex-end', gap: spacing.x1 },
});
