import { useTranslation } from 'react-i18next';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText } from '@/components/base';
import { useTheme } from '@/theme/provider';
import { radius, spacing } from '@/theme/tokens';

export const LOGO_SIZING = {
  splash: { screenWidthRatio: 0.4, minWidth: 96, maxWidth: 160 },
  brandTile: { size: 44, imageScale: 0.78 },
} as const;

/** The real Mon Combi logo (wordmark + car). On the dark theme it sits on a white rounded plate so the navy "MON" stays readable. */
export function LogoMark() {
  const { t } = useTranslation();
  const { colors, resolved } = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.min(
    LOGO_SIZING.splash.maxWidth,
    Math.max(LOGO_SIZING.splash.minWidth, screenWidth * LOGO_SIZING.splash.screenWidthRatio),
  );
  const image = <Image accessibilityRole="image" accessibilityLabel="Mon Combi" source={require('../assets/images/logo.png')} resizeMode="contain" style={{ width, aspectRatio: 530 / 252 }} />;
  return <View style={styles.wrap}>
    {resolved === 'sombre' ? <View style={[styles.plate, { backgroundColor: colors.white }]}>{image}</View> : image}
    <AppText variant="body" style={{ color: colors.textMuted }}>{t('common.brandMobility')}</AppText>
  </View>;
}
const styles = StyleSheet.create({ wrap: { alignItems: 'center', gap: spacing.x3 }, plate: { borderRadius: radius.card, padding: spacing.x4 } });
