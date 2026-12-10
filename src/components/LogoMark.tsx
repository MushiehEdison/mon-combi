import { Image, useWindowDimensions } from 'react-native';

export const LOGO_SIZING = {
  splash: { screenWidthRatio: 0.6, minWidth: 160, maxWidth: 240 },
  brandTile: { size: 44, imageScale: 0.78 },
} as const;

export function LogoMark() {
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.min(
    LOGO_SIZING.splash.maxWidth,
    Math.max(LOGO_SIZING.splash.minWidth, screenWidth * LOGO_SIZING.splash.screenWidthRatio),
  );
  return <Image
    accessibilityRole="image"
    accessibilityLabel="Mon Combi"
    source={require('../assets/images/logo.png')}
    resizeMode="contain"
    style={{ width, aspectRatio: 1 }}
  />;
}
