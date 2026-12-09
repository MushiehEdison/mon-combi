import { Compass, Crosshair, Minus, Plus, Search, SlidersHorizontal } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/base';
import { ICON_STROKE, SquareButton } from '@/components/ui-kit';
import { useTheme } from '@/theme/provider';
import { elevation, radius, spacing } from '@/theme/tokens';
import { LocationState } from './location';

type Props = {
  topInset: number;
  locationState: LocationState;
  onSearch: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onLocate: () => void;
  onCompass: () => void;
};

/** Floating white rounded-square controls over the map. */
export function MapFloatingControls({ topInset, locationState, onSearch, onZoomIn, onZoomOut, onLocate, onCompass }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const locationMessage = locationState === 'denied' ? t('common.map.locationDenied') : locationState === 'unavailable' ? t('common.map.locationUnavailable') : null;
  return <View pointerEvents="box-none" style={styles.layer}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('common.map.searchAccessibility')} onPress={onSearch} style={[styles.search, elevation.md, { top: topInset + spacing.x3, backgroundColor: colors.surface, shadowColor: colors.shadow }]}>
      <Search size={20} strokeWidth={ICON_STROKE} color={colors.text} />
      <AppText style={[styles.searchText, { color: colors.textMuted }]} numberOfLines={1}>{t('common.map.searchPlaceholder')}</AppText>
      <View style={[styles.filter, { backgroundColor: colors.surfaceMuted }]}><SlidersHorizontal size={18} strokeWidth={ICON_STROKE} color={colors.text} /></View>
    </Pressable>
    {locationMessage ? <View accessibilityLiveRegion="polite" style={[styles.message, elevation.sm, { top: topInset + 80, backgroundColor: colors.surface, shadowColor: colors.shadow }]}><AppText variant="caption" style={{ color: colors.textMuted }}>{locationMessage}</AppText></View> : null}
    <View style={[styles.controls, { top: topInset + 84 }]}>
      <SquareButton Icon={Plus} label={t('common.map.zoomIn')} onPress={onZoomIn} floating />
      <SquareButton Icon={Minus} label={t('common.map.zoomOut')} onPress={onZoomOut} floating />
      <SquareButton Icon={Compass} label={t('common.map.resetNorth')} onPress={onCompass} floating />
      <SquareButton Icon={Crosshair} label={t('common.map.locateMe')} onPress={onLocate} floating />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill },
  search: { position: 'absolute', left: spacing.x4, right: 76, height: 56, borderRadius: radius.card - 8, flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.x4, paddingRight: 6, gap: spacing.x3 },
  searchText: { flex: 1 }, filter: { width: 44, height: 44, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  controls: { position: 'absolute', right: spacing.x4, gap: spacing.x3 },
  message: { position: 'absolute', left: spacing.x4, right: 76, borderRadius: radius.inner, paddingHorizontal: spacing.x4, paddingVertical: spacing.x3 },
});
