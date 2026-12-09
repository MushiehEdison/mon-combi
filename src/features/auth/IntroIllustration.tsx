import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

const SLIDE_ILLUSTRATIONS = [
  { source: require('@/assets/images/illustrations/carpool.svg'), aspectRatio: 750 / 500 },
  { source: require('@/assets/images/illustrations/carpool.svg'), aspectRatio: 750 / 500 },
] as const;

export function IntroIllustration({ page, style }: { page: 0 | 1; style?: StyleProp<ViewStyle> }) {
  const illustration = SLIDE_ILLUSTRATIONS[page];

  return <View style={[styles.container, style]}>
    <View style={[styles.imageFrame, { aspectRatio: illustration.aspectRatio }]}>
      <Image
        source={illustration.source}
        style={styles.image}
        contentFit="contain"
        accessibilityLabel="Illustration : covoiturage entre deux villes"
        accessible={false}
      />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  imageFrame: { width: '100%', maxHeight: '100%', flexShrink: 1 },
  image: { width: '100%', height: '100%' },
});
