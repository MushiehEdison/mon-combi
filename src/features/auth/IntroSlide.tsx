import { Href, router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useMemo } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { AppText, Button, Screen } from '@/components/base';
import { BrandTile, Dots } from '@/components/ui-kit';
import { IntroIllustration } from './IntroIllustration';
import { INTRO_SLIDES } from './intro-config';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';

function goToIntroPage(page: number) {
  router.replace(`/intro-${page + 1}` as Href);
}

/** Intro page: brand header, illustration, then copy and actions on the screen background. */
export function IntroSlide({ page }: { page: number }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const slide = INTRO_SLIDES[page] ?? INTRO_SLIDES[0];
  const finishIntro = () => { router.replace('/role'); };
  const next = () => page < INTRO_SLIDES.length - 1 ? goToIntroPage(page + 1) : finishIntro();
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 24 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dx < -45 && page < INTRO_SLIDES.length - 1) goToIntroPage(page + 1);
      if (gesture.dx > 45 && page > 0) goToIntroPage(page - 1);
    },
  }), [page]);
  return <Screen><View style={styles.content} {...responder.panHandlers}>
    <View style={styles.header}><BrandTile /><AppText variant="section" style={styles.headerTitle}>{t('common.brandPrefix')}<AppText variant="section" style={{ color: colors.orange }}>{t('common.brandSuffix')}</AppText></AppText><View style={styles.dots}><Dots count={INTRO_SLIDES.length} index={page} /></View></View>

    <IntroIllustration illustration={slide.illustration} style={styles.stage} />

    <View style={styles.footer}>
      <View style={styles.copy} accessible accessibilityLabel={`${t(slide.title)} ${t(slide.description)}`}>
        <AppText accessibilityRole="header" variant="display" style={styles.title}>{t(slide.title)}</AppText>
        <AppText style={{ color: colors.textMuted }}>{t(slide.description)}</AppText>
      </View>
      <View style={styles.buttons}>
        <View style={{ flex: 1 }}><Button variant="secondary" onPress={finishIntro} accessibilityLabel={t('common.passer')}>{t('common.passer')}</Button></View>
        <View style={{ flex: 1.4 }}><Button onPress={next} accessibilityLabel={t(page === INTRO_SLIDES.length - 1 ? 'common.intro.commencer' : 'common.suivant')}>{t(page === INTRO_SLIDES.length - 1 ? 'common.intro.commencer' : 'common.suivant')}</Button></View>
      </View>
    </View>
  </View></Screen>;
}

const styles = StyleSheet.create({
  content: { flex: 1, maxWidth: 480, width: '100%', alignSelf: 'center', gap: spacing.x3, paddingTop: spacing.x3, paddingBottom: spacing.x3 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.x3, paddingHorizontal: spacing.x4 }, headerTitle: { flex: 1, textAlign: 'center', marginLeft: 44 }, dots: { width: 44, alignItems: 'flex-end' },
  stage: { flex: 1, minHeight: 100, marginHorizontal: spacing.x4 },
  footer: { gap: spacing.x4, paddingHorizontal: spacing.x5 },
  copy: { gap: spacing.x3 }, title: { letterSpacing: -0.4 }, buttons: { flexDirection: 'row', gap: spacing.x3 },
});
