import { useTranslation } from 'react-i18next';
import { Image, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/base';
import { useTheme } from '@/theme/provider';
import { radius, spacing } from '@/theme/tokens';

/** The real Mon Combi logo (wordmark + car). On the dark theme it sits on a white rounded plate so the navy "MON" stays readable. */
export function LogoMark({ width = 260 }: { width?: number }) {
  const { t } = useTranslation();
  const { colors, resolved } = useTheme();
  const image = <Image accessibilityRole="image" accessibilityLabel="Mon Combi" source={require('../assets/images/logo.png')} resizeMode="contain" style={{ width, aspectRatio: 530 / 252 }} />;
  return <View style={styles.wrap}>
    {resolved === 'sombre' ? <View style={[styles.plate, { backgroundColor: colors.white }]}>{image}</View> : image}
    <AppText variant="body" style={{ color: colors.textMuted }}>{t('common.brandMobility')}</AppText>
  </View>;
}
const styles = StyleSheet.create({ wrap: { alignItems: 'center', gap: spacing.x3 }, plate: { borderRadius: radius.card, padding: spacing.x4 } });
