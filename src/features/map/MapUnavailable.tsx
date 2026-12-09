import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Button, EmptyState } from '@/components/base';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';

type MapUnavailableReason = 'missing-key' | 'native-module-missing' | 'style-load-failed' | 'style-loading';

export function MapUnavailable({ reason, onRetry }: { reason: MapUnavailableReason; onRetry?: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const descriptions: Record<MapUnavailableReason, string> = {
    'missing-key': t('common.map.missingKey'),
    'native-module-missing': t('common.map.nativeModuleMissing'),
    'style-load-failed': t('common.map.styleLoadFailed'),
    'style-loading': t('common.map.styleLoading'),
  };
  return <View style={[styles.container, { backgroundColor: colors.surfaceMuted }]}>
    {reason === 'style-loading' ? <ActivityIndicator color={colors.orange} /> : null}
    <EmptyState title={reason === 'style-loading' ? t('common.map.styleLoadingTitle') : t('common.map.unavailableTitle')} description={descriptions[reason]} />
    {reason === 'style-load-failed' && onRetry ? <Button variant="secondary" onPress={onRetry}>{t('common.errorBoundary.retry')}</Button> : null}
  </View>;
}

const styles = StyleSheet.create({ container: { flex: 1, justifyContent: 'center', padding: spacing.x5 } });
