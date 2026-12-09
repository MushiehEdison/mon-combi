import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { INTRO_SLIDES } from './intro-config';

const illustrationFiles = require.context('../../../assets/images/illustrations', false, /\.svg$/i);
const illustrationSources = new Map(
  illustrationFiles.keys().map((key) => [key.replace(/^\.\//, ''), illustrationFiles(key)]),
);
const warnedMissingIllustrations = new Set<string>();

function getIllustrationSource(filename: string) {
  const source = illustrationSources.get(filename);
  if (source) return source;

  if (__DEV__ && !warnedMissingIllustrations.has(filename)) {
    warnedMissingIllustrations.add(filename);
    console.warn(`[intro] Missing illustration "${filename}"; using the first slide illustration.`);
  }

  return illustrationSources.get(INTRO_SLIDES[0].illustration);
}

export function IntroIllustration({ illustration, style }: { illustration: string; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.container, style]}>
    <View style={[styles.imageFrame, { aspectRatio: 750 / 500 }]}>
      <Image
        source={getIllustrationSource(illustration)}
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
