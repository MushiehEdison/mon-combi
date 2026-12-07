import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { MapPin, ShieldCheck } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useMemo } from 'react';
import { PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { AppText, Button, Card, Screen, SectionTitle } from '@/components/base';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';

const SLIDES = [
  { title: 'common.intro.slideOneTitle', body: 'common.intro.slideOneBody', illustration: 'common.intro.illustrationOne', Icon: MapPin },
  { title: 'common.intro.slideTwoTitle', body: 'common.intro.slideTwoBody', illustration: 'common.intro.illustrationTwo', Icon: ShieldCheck },
] as const;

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
  const { Icon } = slide;
  return <Screen style={styles.screen}><View style={styles.content} {...responder.panHandlers}>
    <AppText variant="caption" style={{ color: colors.textMuted, textAlign: 'center' }}>{t('common.brandSuffix')}</AppText>
    <Card accessible accessibilityRole="summary" accessibilityLabel={`${t(slide.title)} ${t(slide.body)}`} style={styles.slideCard}>
      <View style={styles.illustrationCard} accessibilityRole="image" accessibilityLabel={t(slide.illustration)}>
        <LinearGradient colors={[colors.blueTint, colors.orangeTint]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={[styles.iconHalo, { backgroundColor: colors.surface }]}><Icon size={64} strokeWidth={1.7} color={colors.blue} /></View>
      </View>
      <SectionTitle>{t(slide.title)}</SectionTitle>
      <AppText style={styles.description}>{t(slide.body)}</AppText>
    </Card>
    <View style={styles.footer}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('common.passer')} onPress={finishIntro} style={styles.skip}><AppText variant="label" style={{ color: colors.textMuted }}>{t('common.passer')}</AppText></Pressable>
      <View style={styles.dots}>{SLIDES.map((_, index) => <Pressable key={index} accessibilityRole="button" accessibilityLabel={t('common.intro.pageLabel', { page: index + 1 })} onPress={() => index === 0 ? router.replace('/intro-1') : router.replace('/intro-2')} style={styles.dotTarget}><View style={[styles.dot, { width: index === page ? 26 : 8, backgroundColor: index === page ? colors.orange : colors.border }]} /></Pressable>)}</View>
      <Button onPress={next} accessibilityLabel={t(page === 1 ? 'common.intro.commencer' : 'common.suivant')}>{t(page === 1 ? 'common.intro.commencer' : 'common.suivant')}</Button>
    </View>
  </View></Screen>;
}

const styles = StyleSheet.create({ screen: { paddingHorizontal: spacing.x5, paddingVertical: spacing.x4 }, content: { flex: 1, maxWidth: 440, width: '100%', alignSelf: 'center', gap: spacing.x3 }, slideCard: { flex: 1, borderRadius: 28, padding: spacing.x4, gap: spacing.x4 }, illustrationCard: { flex: 1, minHeight: 180, maxHeight: '58%', borderRadius: 22, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, iconHalo: { width: 132, height: 132, borderRadius: 66, alignItems: 'center', justifyContent: 'center', elevation: 4 }, description: { textAlign: 'center', paddingHorizontal: spacing.x2 }, footer: { marginTop: 'auto', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.x2 }, skip: { minHeight: 54, minWidth: 64, justifyContent: 'center' }, dots: { flexDirection: 'row', alignItems: 'center', flex: 1, justifyContent: 'center' }, dotTarget: { height: 48, minWidth: 32, alignItems: 'center', justifyContent: 'center' }, dot: { height: 8, borderRadius: 8 } });
