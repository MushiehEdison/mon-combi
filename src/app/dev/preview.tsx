import { Link, router, type Href } from 'expo-router';
import { Check, ChevronLeft } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Badge, Button, Card, Chip, EmptyState, ErrorState, OfflineBanner, Screen, SectionTitle, Skeleton, TextField } from '@/components/base';
import { TabBarGallery } from '@/components/tab-options';
import { IntroIllustration } from '@/features/auth/IntroIllustration';
import { INTRO_SLIDES } from '@/features/auth/intro-config';
import { useTheme } from '@/theme/provider';
import { componentSizes, lineWidth, radius, spacing, ThemeMode } from '@/theme/tokens';

const modes: ThemeMode[] = ['clair', 'sombre', 'système'];
const reviewRoutes = [
  ['/driver', 'common.previewRoutes.driverHome'],
  ['/driver/map', 'common.previewRoutes.driverMap'],
  ['/driver/history', 'common.previewRoutes.driverHistory'],
  ['/driver/payments', 'common.previewRoutes.driverPayments'],
  ['/driver/profile', 'common.previewRoutes.driverProfile'],
  ['/driver/vehicle', 'common.previewRoutes.vehicle'],
  ['/driver/documents', 'common.previewRoutes.documents'],
  ['/driver/verification', 'common.previewRoutes.verification'],
  ['/passenger', 'common.previewRoutes.passengerHome'],
  ['/passenger/settings', 'common.previewRoutes.passengerSettings'],
  ['/passenger/destinations', 'common.previewRoutes.passengerHistory'],
  ['/settings/notifications', 'common.previewRoutes.notifications'],
  ['/settings/language', 'common.previewRoutes.language'],
  ['/settings/help', 'common.previewRoutes.help'],
  ['/settings/about', 'common.previewRoutes.about'],
  ['/settings/delete-account', 'common.previewRoutes.deleteAccount'],
  ['/legal/conditions', 'common.previewRoutes.terms'],
  ['/legal/confidentialite', 'common.previewRoutes.privacy'],
] as const;
export default function PreviewScreen() {
  const { t } = useTranslation(); const { mode, setMode, colors } = useTheme();
  const back = () => router.canGoBack() ? router.back() : router.replace('/auth/login' as Href);
  return <Screen style={styles.screen}><ScrollView contentContainerStyle={styles.content}>
    <View style={styles.header}><Pressable accessibilityRole="button" accessibilityLabel={t('common.retour')} onPress={back} style={[styles.back, { backgroundColor: colors.surface }]}><ChevronLeft size={componentSizes.settingsGlyph} color={colors.text} /></Pressable><View style={{ flex: 1 }}><AppText variant="title">{t('common.previewTitle')}</AppText><AppText variant="caption" style={{ color: colors.textMuted }}>{t('common.previewSubtitle')}</AppText></View></View>
    <View style={styles.themeRow}>{modes.map((item) => <Pressable key={item} accessibilityRole="button" onPress={() => setMode(item)} style={[styles.themeOption, { backgroundColor: mode === item ? colors.blueTint : colors.surface, borderColor: mode === item ? colors.blue : colors.border }]}><AppText variant="label" style={{ color: mode === item ? colors.blue : colors.text }}>{t(`common.themes.${item}`)}</AppText>{mode === item ? <Check size={componentSizes.settingsGlyphSmall} color={colors.blue} /> : null}</Pressable>)}</View>
    <SectionTitle>{t('common.previewThemes.passengerLight')}</SectionTitle><TabBarGallery variant="passenger" theme="clair" />
    <SectionTitle>{t('common.previewThemes.driverLight')}</SectionTitle><TabBarGallery variant="driver" theme="clair" />
    <SectionTitle>{t('common.previewThemes.passengerDark')}</SectionTitle><TabBarGallery variant="passenger" theme="sombre" />
    <SectionTitle>{t('common.previewThemes.driverDark')}</SectionTitle><TabBarGallery variant="driver" theme="sombre" />
    <SectionTitle>{t('common.previewRoutes.title')}</SectionTitle>
    <View style={styles.reviewRoutes}>{reviewRoutes.map(([href, label]) => <Link key={href} href={href} asChild><Pressable accessibilityRole="link" style={[styles.reviewRoute, { backgroundColor: colors.surface, borderColor: colors.border }]}><AppText variant="label">{t(label)}</AppText></Pressable></Link>)}</View>
    <SectionTitle>{t('common.intro.previewIllustration')}</SectionTitle><IntroIllustration illustration={INTRO_SLIDES[0].illustration} style={styles.illustrationPreview} />
    <SectionTitle>{t('common.sectionButtons')}</SectionTitle><View style={styles.stack}><Button>{t('common.continuer')}</Button><Button variant="secondary">{t('common.retour')}</Button><Button variant="ghost">{t('common.ghostAction')}</Button><Button disabled>{t('common.continuer')}</Button><Button loading>{t('common.chargement')}</Button></View>
    <SectionTitle>{t('common.sectionFields')}</SectionTitle><TextField label={t('common.fieldLabel')} placeholder={t('common.fieldPlaceholder')} /><TextField label={t('common.fieldLabel')} value="" error={t('common.errorExample')} />
    <SectionTitle>{t('common.sectionSurfaces')}</SectionTitle><View style={styles.chips}><Chip selected>{t('common.selected')}</Chip><Chip>{t('common.available')}</Chip><Badge>{t('common.available')}</Badge><Badge tone="warning">{t('common.chargement')}</Badge><Badge tone="error">{t('common.errorTitle')}</Badge></View><Card><AppText variant="label">{t('common.cardTitle')}</AppText><AppText variant="caption" style={{ color: colors.textMuted }}>{t('common.cardHint')}</AppText></Card>
    <SectionTitle>{t('common.sectionFeedback')}</SectionTitle><EmptyState title={t('common.emptyTitle')} description={t('common.emptyBody')} /><ErrorState title={t('common.errorTitle')} /><OfflineBanner />
    <SectionTitle>{t('common.sectionLoading')}</SectionTitle><Skeleton /><Skeleton width="64%" /><Skeleton width="42%" height={spacing.touchTarget} />
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({ screen: { paddingHorizontal: spacing.x4 }, content: { width: '100%', maxWidth: componentSizes.previewContentMaxWidth, alignSelf: 'center', paddingTop: spacing.x4, paddingBottom: spacing.x8, gap: spacing.x4 }, header: { flexDirection: 'row', alignItems: 'center', gap: spacing.x3 }, back: { width: spacing.touchTarget, height: spacing.touchTarget, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill }, themeRow: { flexDirection: 'row', gap: spacing.x2 }, themeOption: { flex: 1, minHeight: spacing.touchTarget, borderWidth: lineWidth.thin, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.x1 }, reviewRoutes: { gap: spacing.x2 }, reviewRoute: { minHeight: spacing.touchTarget, justifyContent: 'center', paddingHorizontal: spacing.x4, borderWidth: lineWidth.thin, borderRadius: radius.chip }, illustrationPreview: { flex: 0, height: componentSizes.previewIllustration }, stack: { gap: spacing.x3 }, chips: { flexDirection: 'row', gap: spacing.x2, flexWrap: 'wrap', alignItems: 'center' } });
