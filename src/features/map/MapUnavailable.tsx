import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { EmptyState } from '@/components/base';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';

export function MapUnavailable() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return <View style={[styles.container, { backgroundColor: colors.surfaceMuted }]}><EmptyState title={t('common.map.unavailableTitle')} description={t('common.map.missingKey')} /></View>;
}

const styles = StyleSheet.create({ container: { flex: 1, justifyContent: 'center', padding: spacing.x5 } });
