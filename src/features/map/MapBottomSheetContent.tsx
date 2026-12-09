import { MapPin } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, Card } from '@/components/base';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';
import { MapPin as MapPinData } from './types';

export function MapBottomSheetContent({ points, selectedPoint, selectedDistance }: { points: readonly MapPinData[]; selectedPoint?: MapPinData; selectedDistance?: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return <View style={styles.content}>
    <View style={styles.heading}>
      <View style={[styles.headingIcon, { backgroundColor: colors.orangeTint }]}><MapPin size={22} color={colors.orangeText} /></View>
      <View style={styles.headingText}><AppText variant="section">{t('common.map.sheetTitle')}</AppText><AppText variant="caption" style={{ color: colors.textMuted }}>{t('common.map.sheetSubtitle')}</AppText></View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('common.map.edit')} onPress={() => undefined} style={[styles.edit, { backgroundColor: colors.chip }]}><AppText variant="label" style={{ color: colors.text }}>{t('common.map.edit')}</AppText></Pressable>
    </View>
    {selectedPoint ? <Card style={styles.selectedCard} accessibilityLabel={`${selectedPoint.name}, ${selectedPoint.city}`} accessible><AppText variant="label">{selectedPoint.name}</AppText><AppText variant="caption" style={{ color: colors.textMuted }}>{selectedPoint.city}{selectedDistance ? ` · ${selectedDistance}` : ''}</AppText></Card> : null}
    <AppText variant="caption" style={{ color: colors.textMuted, marginTop: spacing.x1 }}>{t('common.map.routeStops')}</AppText>
    <View style={styles.rows}>{points.slice(0, 3).map((point, index) => <View key={point.id} style={styles.row}>
      <View style={styles.timeline}>{index < 2 ? <View style={[styles.connector, { borderColor: colors.border }]} /> : null}<View style={[styles.stopDot, { backgroundColor: index === 0 ? colors.orange : colors.blue, borderColor: colors.surface }]} /></View>
      <Card style={styles.stopCard}><AppText variant="label">{point.name}</AppText><AppText variant="caption" style={{ color: colors.textMuted }}>{point.city}</AppText></Card>
    </View>)}</View>
  </View>;
}

const styles = StyleSheet.create({ content: { gap: spacing.x3, paddingHorizontal: spacing.x5, paddingBottom: spacing.x8 }, heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.x3 }, headingIcon: { width: 48, height: 48, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }, headingText: { flex: 1, gap: 2 }, edit: { minHeight: 48, minWidth: 64, alignItems: 'center', justifyContent: 'center', borderRadius: 14, paddingHorizontal: spacing.x3 }, selectedCard: { paddingVertical: spacing.x3 }, rows: { gap: spacing.x2 }, row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: spacing.x2 }, timeline: { width: 24, height: 68, alignItems: 'center', justifyContent: 'center' }, stopDot: { width: 13, height: 13, borderRadius: 7, borderWidth: 3, zIndex: 1 }, connector: { position: 'absolute', top: 40, bottom: -12, borderLeftWidth: 2, borderStyle: 'dotted' }, stopCard: { flex: 1, minHeight: 62, justifyContent: 'center', paddingVertical: spacing.x2 } });
