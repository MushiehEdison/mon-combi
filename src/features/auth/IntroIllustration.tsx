import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import {
  INTRO_ILLUSTRATIONS,
  type IntroIllustrationName,
} from './intro-config';

const warnedFallbacks = new Set<IntroIllustrationName>();

function getIllustrationSource(name: IntroIllustrationName) {
  const source = INTRO_ILLUSTRATIONS[name];
  if (name !== 'carpool.svg' && source === INTRO_ILLUSTRATIONS['carpool.svg']
    && __DEV__ && !warnedFallbacks.has(name)) {
    warnedFallbacks.add(name);
    console.warn(`[intro] Missing illustration "${name}"; using the carpool illustration.`);
  }
  return source;
}

export function IntroIllustration({ illustration, style }: { illustration: IntroIllustrationName; style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  return <View style={[styles.container, style]}>
    <View style={[styles.imageFrame, { aspectRatio: 750 / 500 }]}>
      <Image
        source={getIllustrationSource(illustration)}
        style={styles.image}
        contentFit="contain"
        accessibilityLabel={t('common.intro.previewIllustration')}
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
