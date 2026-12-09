import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useMemo } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { AppText, Button, Screen } from '@/components/base';
import { BrandTile, Dots, SheetHandle } from '@/components/ui-kit';
import { IntroIllustration } from './IntroIllustration';
import { useTheme } from '@/theme/provider';
import { elevation, radius, spacing } from '@/theme/tokens';

const SLIDES = [
  { title: 'common.intro.slideOneTitle', body: 'common.intro.slideOneBody' },
  { title: 'common.intro.slideTwoTitle', body: 'common.intro.slideTwoBody' },
] as const;

/** Intro page: header (brand tile + dots), illustration, then a white bottom sheet with Skip / Next. */
export function IntroSlide({ page }: { page: 0 | 1 }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const slide = SLIDES[page];
  const finishIntro = () => { router.replace('/role'); };
  const next = () => page === 0 ? router.replace('/intro-2') : finishIntro();
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 24 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dx < -45 && page === 0) router.replace('/intro-2');
      if (gesture.dx > 45 && page === 1) router.replace('/intro-1');
    },
  }), [page]);
  return <Screen><View style={styles.content} {...responder.panHandlers}>
    <View style={styles.header}><BrandTile /><AppText variant="section" style={styles.headerTitle}>{t('common.brandPrefix')}<AppText variant="section" style={{ color: colors.orange }}>{t('common.brandSuffix')}</AppText></AppText><View style={styles.dots}><Dots count={SLIDES.length} index={page} /></View></View>

    <IntroIllustration page={page} style={styles.stage} />

    <View style={[styles.sheet, elevation.lg, { backgroundColor: colors.surface, shadowColor: colors.shadow }]}>
      <SheetHandle />
      <View style={styles.copy} accessible accessibilityLabel={`${t(slide.title)} ${t(slide.body)}`}>
        <AppText accessibilityRole="header" variant="display" style={styles.title}>{t(slide.title)}</AppText>
        <AppText style={{ color: colors.textMuted }}>{t(slide.body)}</AppText>
      </View>
      <View style={styles.buttons}>
        <View style={{ flex: 1 }}><Button variant="secondary" onPress={finishIntro} accessibilityLabel={t('common.passer')}>{t('common.passer')}</Button></View>
        <View style={{ flex: 1.4 }}><Button onPress={next} accessibilityLabel={t(page === 1 ? 'common.intro.commencer' : 'common.suivant')}>{t(page === 1 ? 'common.intro.commencer' : 'common.suivant')}</Button></View>
      </View>
    </View>
  </View></Screen>;
}

const styles = StyleSheet.create({
  content: { flex: 1, maxWidth: 480, width: '100%', alignSelf: 'center', gap: spacing.x4, paddingTop: spacing.x3 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.x3, paddingHorizontal: spacing.x4 }, headerTitle: { flex: 1, textAlign: 'center', marginLeft: 44 }, dots: { width: 44, alignItems: 'flex-end' },
  stage: { flex: 1, marginHorizontal: spacing.x4 },
  sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: spacing.x5, paddingTop: spacing.x3, paddingBottom: spacing.x6, gap: spacing.x5 },
  copy: { gap: spacing.x3, paddingTop: spacing.x3 }, title: { letterSpacing: -0.4 }, buttons: { flexDirection: 'row', gap: spacing.x3 },
});
