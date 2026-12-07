import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { EmptyState, Screen } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { spacing } from '@/theme/tokens';

export function TabPlaceholder({ titleKey, emptyTitleKey, emptyBodyKey }: { titleKey: string; emptyTitleKey: string; emptyBodyKey: string }) {
  const { t } = useTranslation();
  return <Screen style={styles.screen}><View style={styles.content}><ScreenHeader title={t(titleKey)} /><View style={styles.empty}><EmptyState title={t(emptyTitleKey)} description={t(emptyBodyKey)} /></View></View></Screen>;
}

const styles = StyleSheet.create({ screen: { paddingHorizontal: spacing.x5, paddingTop: spacing.x5 }, content: { flex: 1, width: '100%', maxWidth: 440, alignSelf: 'center' }, empty: { flex: 1, justifyContent: 'center' } });
