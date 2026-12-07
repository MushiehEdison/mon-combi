import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/base';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';

/** Swap this component's wordmark for the final brand asset when it is available. */
export function LogoMark() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return <View style={styles.wrap}>
    <LinearGradient colors={[`${colors.blue}28`, `${colors.orange}28`, `${colors.blue}18`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.glow} />
    <AppText variant="display" style={styles.wordmark}><AppText variant="display">{t('common.brandPrefix')}</AppText><AppText variant="display" style={{ color: colors.orange }}>{t('common.brandSuffix')}</AppText></AppText>
    <AppText variant="body" style={{ color: colors.textMuted }}>{t('common.brandMobility')}</AppText>
  </View>;
}

const styles = StyleSheet.create({ wrap: { alignItems: 'center', gap: spacing.x2 }, glow: { position: 'absolute', width: 250, height: 90, top: -20, borderRadius: 90, opacity: 0.85 }, wordmark: { letterSpacing: -0.5 } });
