import { Link } from 'expo-router';
import { Check, ChevronLeft } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Badge, Button, Card, Chip, EmptyState, ErrorState, IconButton, OfflineBanner, Screen, SectionTitle, Skeleton, TextField } from '@/components/base';
import { useTheme } from '@/theme/provider';
import { spacing, ThemeMode } from '@/theme/tokens';

const modes: ThemeMode[] = ['clair', 'sombre', 'système'];
export default function PreviewScreen() {
  const { t } = useTranslation(); const { mode, setMode, colors } = useTheme();
  return <Screen style={styles.screen}><ScrollView contentContainerStyle={styles.content}>
    <View style={styles.header}><Link href="/" asChild><Pressable accessibilityRole="button" style={[styles.back, { backgroundColor: colors.surface }]}><ChevronLeft size={20} color={colors.text} /></Pressable></Link><View style={{ flex: 1 }}><AppText variant="title">{t('common.previewTitle')}</AppText><AppText variant="caption" style={{ color: colors.textMuted }}>{t('common.previewSubtitle')}</AppText></View><IconButton label={t('common.retour')} /></View>
    <View style={styles.themeRow}>{modes.map((item) => <Pressable key={item} accessibilityRole="button" onPress={() => setMode(item)} style={[styles.themeOption, { backgroundColor: mode === item ? colors.blueTint : colors.surface, borderColor: mode === item ? colors.blue : colors.border }]}><AppText variant="label" style={{ color: mode === item ? colors.blue : colors.text }}>{t(`common.themes.${item}`)}</AppText>{mode === item ? <Check size={16} color={colors.blue} /> : null}</Pressable>)}</View>
    <SectionTitle>{t('common.sectionButtons')}</SectionTitle><View style={styles.stack}><Button>{t('common.continuer')}</Button><Button variant="secondary">{t('common.retour')}</Button><Button variant="ghost">{t('common.ghostAction')}</Button><Button disabled>{t('common.continuer')}</Button><Button loading>{t('common.chargement')}</Button></View>
    <SectionTitle>{t('common.sectionFields')}</SectionTitle><TextField label={t('common.fieldLabel')} placeholder={t('common.fieldPlaceholder')} /><TextField label={t('common.fieldLabel')} value="" error={t('common.errorExample')} />
    <SectionTitle>{t('common.sectionSurfaces')}</SectionTitle><View style={styles.chips}><Chip selected>{t('common.selected')}</Chip><Chip>{t('common.available')}</Chip><Badge>{t('common.available')}</Badge><Badge tone="warning">{t('common.chargement')}</Badge><Badge tone="error">{t('common.errorTitle')}</Badge></View><Card><AppText variant="label">{t('common.cardTitle')}</AppText><AppText variant="caption" style={{ color: colors.textMuted }}>{t('common.cardHint')}</AppText></Card>
    <SectionTitle>{t('common.sectionFeedback')}</SectionTitle><EmptyState title={t('common.emptyTitle')} description={t('common.emptyBody')} /><ErrorState title={t('common.errorTitle')} /><OfflineBanner />
    <SectionTitle>{t('common.sectionLoading')}</SectionTitle><Skeleton /><Skeleton width="64%" /><Skeleton width="42%" height={48} />
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({ screen: { paddingHorizontal: spacing.x4 }, content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingTop: spacing.x4, paddingBottom: spacing.x8, gap: spacing.x4 }, header: { flexDirection: 'row', alignItems: 'center', gap: spacing.x3 }, back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 }, themeRow: { flexDirection: 'row', gap: spacing.x2 }, themeOption: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }, stack: { gap: spacing.x3 }, chips: { flexDirection: 'row', gap: spacing.x2, flexWrap: 'wrap', alignItems: 'center' } });
