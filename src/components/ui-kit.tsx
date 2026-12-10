import { ArrowLeft, MapPin, Navigation, Route, type LucideIcon } from 'lucide-react-native';
import { router, type Href } from 'expo-router';
import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText, Panel } from '@/components/base';
import { LOGO_SIZING } from '@/components/LogoMark';
import { useTheme } from '@/theme/provider';
import { elevation, radius, spacing } from '@/theme/tokens';

export const ICON_STROKE = 1.75; // thin outline icons everywhere, like the reference

/** White rounded-square icon button (back, locate, swap, mic...). */
export function SquareButton({ Icon, label, onPress, size = 48, tone = 'surface', floating = false }: { Icon: LucideIcon; label: string; onPress?: () => void; size?: number; tone?: 'surface' | 'orange'; floating?: boolean }) {
  const { colors } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}
    style={({ pressed }) => [{ width: size, height: size, borderRadius: size * 0.34, alignItems: 'center', justifyContent: 'center', backgroundColor: tone === 'orange' ? colors.orange : colors.surface, opacity: pressed ? 0.85 : 1 }, floating ? { ...elevation.md, shadowColor: colors.shadow } : null]}>
    <Icon size={size * 0.44} strokeWidth={ICON_STROKE} color={tone === 'orange' ? colors.onOrange : colors.text} />
  </Pressable>;
}

/** Small logo tile: the Mon Combi car on a white rounded square. */
export function BrandTile({ size = LOGO_SIZING.brandTile.size }: { size?: number }) {
  const { colors } = useTheme();
  return <View accessibilityRole="image" accessibilityLabel="Mon Combi" style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }}>
    <Image source={require('../assets/images/logo-car.png')} resizeMode="contain" style={{ width: size * LOGO_SIZING.brandTile.imageScale, height: size * LOGO_SIZING.brandTile.imageScale }} />
  </View>;
}

/** Page header: [back square or brand tile] [centred title] [right slot]. */
export function PageHeader({ title, back = false, onBack, fallbackHref, right }: { title: string; back?: boolean; onBack?: () => void; fallbackHref?: Href; right?: React.ReactNode }) {
  const { t } = useTranslation();
  return <View style={styles.header}>
    <View style={styles.side}>{back ? <SquareButton Icon={ArrowLeft} label={t('common.retour')} onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace(fallbackHref ?? '/')))} /> : <BrandTile />}</View>
    <AppText accessibilityRole="header" variant="section" numberOfLines={1} style={styles.headerTitle}>{title}</AppText>
    <View style={[styles.side, { alignItems: 'flex-end' }]}>{right}</View>
  </View>;
}

export function SheetHandle() { const { colors } = useTheme(); return <View style={[styles.handle, { backgroundColor: colors.text, opacity: 0.85 }]} />; }

/** Pickup → destination panel (navigation arrow, map pin, thin divider, swap button). */
export function RouteBlock({ pickupLabel, pickup, destinationLabel, destination, onPickupPress, onDestinationPress, onSwap, swapLabel }: { pickupLabel: string; pickup: string; destinationLabel: string; destination: string; onPickupPress?: () => void; onDestinationPress?: () => void; onSwap?: () => void; swapLabel?: string }) {
  const { colors } = useTheme();
  const row = (Icon: LucideIcon, label: string, value: string, onPress?: () => void) => {
    const body = <><Icon size={20} strokeWidth={ICON_STROKE} color={colors.text} /><View style={{ flex: 1 }}><AppText variant="caption" style={{ color: colors.textMuted }}>{label}</AppText><AppText variant="label" numberOfLines={1} style={{ fontFamily: 'Outfit_600SemiBold' }}>{value}</AppText></View></>;
    return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress} style={styles.routeRow}>{body}</Pressable> : <View style={styles.routeRow}>{body}</View>;
  };
  return <Panel style={styles.routePanel}>
    <View style={{ flex: 1 }}>
      {row(Navigation, pickupLabel, pickup, onPickupPress)}
      <View style={[styles.routeLine, { backgroundColor: colors.border }]} />
      {row(MapPin, destinationLabel, destination, onDestinationPress)}
    </View>
    {onSwap ? <SquareButton Icon={Route} label={swapLabel ?? 'swap'} onPress={onSwap} size={44} /> : null}
  </Panel>;
}

/** Label (muted, left) / value (bold, right) table inside a grey panel. */
export function DetailTable({ rows }: { rows: readonly (readonly [string, string])[] }) {
  const { colors } = useTheme();
  return <Panel style={{ gap: spacing.x3 }}>{rows.map(([label, value]) => <View key={label} style={styles.detailRow}><AppText variant="label" style={{ color: colors.textMuted, fontFamily: 'Outfit_400Regular' }}>{label}</AppText><AppText variant="label" numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>{value}</AppText></View>)}</Panel>;
}

/** Big two/three-way toggle: active = orange fill + white text, inactive = grey. */
export function Segmented<T extends string>({ options, value, onChange }: { options: readonly { key: T; label: string; Icon?: LucideIcon }[]; value: T; onChange: (key: T) => void }) {
  const { colors } = useTheme();
  return <View accessibilityRole="radiogroup" style={styles.segmented}>{options.map(({ key, label, Icon }) => {
    const on = key === value;
    return <Pressable key={key} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ selected: on, checked: on }} onPress={() => onChange(key)} style={[styles.segment, { backgroundColor: on ? colors.orange : colors.chip }]}>
      {Icon ? <Icon size={18} strokeWidth={ICON_STROKE} color={on ? colors.onOrange : colors.text} /> : null}
      <AppText variant="label" style={{ color: on ? colors.onOrange : colors.text, fontFamily: 'Outfit_600SemiBold' }}>{label}</AppText>
    </Pressable>;
  })}</View>;
}

/** Text tabs with an orange underline on the active one (Schedule / Recent / Completed ...). */
export function UnderlineTabs<T extends string>({ options, value, onChange }: { options: readonly { key: T; label: string }[]; value: T; onChange: (key: T) => void }) {
  const { colors } = useTheme();
  return <View style={[styles.tabs, { borderBottomColor: colors.border }]}>{options.map(({ key, label }) => {
    const on = key === value;
    return <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(key)} style={styles.tab}>
      <AppText variant="label" style={{ color: on ? colors.text : colors.textMuted, fontFamily: on ? 'Outfit_600SemiBold' : 'Outfit_400Regular' }}>{label}</AppText>
      <View style={[styles.underline, { backgroundColor: on ? colors.orange : 'transparent' }]} />
    </Pressable>;
  })}</View>;
}

/** Pagination dots: active = elongated orange pill. */
export function Dots({ count, index }: { count: number; index: number }) {
  const { colors } = useTheme();
  return <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>{Array.from({ length: count }, (_, i) => <View key={i} style={{ width: i === index ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === index ? colors.orange : colors.chip }} />)}</View>;
}

const styles = StyleSheet.create({
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.x3 }, side: { width: 48 }, headerTitle: { flex: 1, textAlign: 'center' },
  handle: { width: 44, height: 4, borderRadius: 2, alignSelf: 'center' },
  routePanel: { flexDirection: 'row', alignItems: 'center', gap: spacing.x3, padding: spacing.x3, paddingLeft: spacing.x4 },
  routeRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing.x3 }, routeLine: { height: 1, marginLeft: 32 },
  detailRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.x3 },
  segmented: { flexDirection: 'row', gap: spacing.x3 }, segment: { flex: 1, minHeight: 52, borderRadius: radius.button, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.x2 },
  tabs: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1 }, tab: { minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.x1 }, underline: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 2, borderRadius: 1 },
});
