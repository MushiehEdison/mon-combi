import { Filter, LocateFixed, Minus, Plus, Search } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/base';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';
import { LocationState } from './location';

type Props = {
  topInset: number;
  locationState: LocationState;
  onSearch: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onLocate: () => void;
};

export function MapFloatingControls({ topInset, locationState, onSearch, onZoomIn, onZoomOut, onLocate }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const locationMessage = locationState === 'denied' ? t('common.map.locationDenied') : locationState === 'unavailable' ? t('common.map.locationUnavailable') : null;
  return <View pointerEvents="box-none" style={styles.layer}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('common.map.searchAccessibility')} onPress={onSearch} style={[styles.searchPill, { top: topInset + spacing.x3, backgroundColor: colors.surface, shadowColor: colors.text }]}>
      <View style={[styles.searchCircle, { backgroundColor: colors.blue }]}><Search size={19} color={colors.white} /></View>
      <AppText style={[styles.searchText, { color: colors.textMuted }]}>{t('common.map.searchPlaceholder')}</AppText>
      <Pressable accessibilityRole="button" accessibilityLabel={t('common.map.filter')} onPress={() => undefined} style={styles.searchFilter}><Filter size={19} color={colors.textMuted} /></Pressable>
    </Pressable>
    {locationMessage ? <View accessibilityLiveRegion="polite" style={[styles.locationMessage, { top: topInset + 80, backgroundColor: colors.surface, shadowColor: colors.text }]}><AppText variant="caption" style={{ color: colors.textMuted }}>{locationMessage}</AppText></View> : null}
    <View style={[styles.controls, { top: topInset + 88 }]}>
      <MapButton label={t('common.map.zoomIn')} icon={<Plus size={20} color={colors.text} />} onPress={onZoomIn} />
      <MapButton label={t('common.map.zoomOut')} icon={<Minus size={20} color={colors.text} />} onPress={onZoomOut} />
      <MapButton label={t('common.map.locateMe')} icon={<LocateFixed size={19} color={colors.blue} />} onPress={onLocate} />
      <MapButton label={t('common.map.filter')} icon={<Filter size={18} color={colors.textMuted} />} onPress={() => undefined} />
    </View>
  </View>;
}

function MapButton({ label, icon, onPress }: { label: string; icon: ReactNode; onPress: () => void }) {
  const { colors } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.control, { backgroundColor: colors.surface, shadowColor: colors.text }]}>{icon}</Pressable>;
}

const styles = StyleSheet.create({ layer: { ...StyleSheet.absoluteFill }, searchPill: { position: 'absolute', left: spacing.x4, right: 76, height: 58, borderRadius: 32, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: spacing.x3, elevation: 7, shadowOpacity: 0.13, shadowRadius: 16, shadowOffset: { width: 0, height: 5 } }, searchCircle: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' }, searchText: { flex: 1 }, searchFilter: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }, controls: { position: 'absolute', right: spacing.x4, gap: spacing.x3 }, control: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', elevation: 6, shadowOpacity: 0.13, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }, locationMessage: { position: 'absolute', left: spacing.x4, right: 76, borderRadius: 14, paddingHorizontal: spacing.x3, paddingVertical: spacing.x2, elevation: 4, shadowOpacity: 0.1, shadowRadius: 10 } });
