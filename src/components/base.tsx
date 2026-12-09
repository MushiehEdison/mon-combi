import { Activity, AlertCircle, ChevronRight, WifiOff } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, TextInputProps, View, ViewProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/theme/provider';
import { elevation, lineHeight, radius, spacing, typography } from '@/theme/tokens';

type TextVariant = 'display' | 'title' | 'section' | 'body' | 'label' | 'caption';
const FONT: Record<TextVariant, string> = {
  display: 'Outfit_600SemiBold', title: 'Outfit_600SemiBold', section: 'Outfit_600SemiBold',
  body: 'Outfit_400Regular', label: 'Outfit_500Medium', caption: 'Outfit_400Regular',
};
export function AppText({ variant = 'body', children, style, ...props }: React.ComponentProps<typeof Text> & { variant?: TextVariant }) {
  const { colors } = useTheme();
  return <Text {...props} style={[{ color: colors.text, fontSize: typography[variant], lineHeight: lineHeight[variant], fontFamily: FONT[variant] }, style]}>{children}</Text>;
}

/** Soft grey canvas. (`circles` kept only so older call sites still compile; the decorative blobs are gone.) */
export function Screen({ children, style }: React.PropsWithChildren<{ circles?: boolean; style?: ViewProps['style'] }>) {
  const { colors } = useTheme();
  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }, style]}>{children}</SafeAreaView>;
}
/** Kept for compatibility; no longer draws anything. */
export function Splash(_props: { intensity?: number }) { return null; }

type ButtonProps = React.PropsWithChildren<{ variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; onPress?: () => void; disabled?: boolean; loading?: boolean; accessibilityLabel?: string; icon?: React.ReactNode; compact?: boolean }>;
/** primary = orange fill / white text. secondary = grey fill (like "Skip"). */
export function Button({ children, variant = 'primary', onPress, disabled, loading, accessibilityLabel, icon, compact }: ButtonProps) {
  const { colors } = useTheme();
  const color = variant === 'primary' ? colors.onOrange : variant === 'danger' ? colors.error : variant === 'ghost' ? colors.orangeText : colors.text;
  const label = accessibilityLabel ?? (typeof children === 'string' || typeof children === 'number' ? String(children) : undefined);
  const fill = (pressed: boolean) => variant === 'primary' ? (pressed ? colors.orangePressed : colors.orange) : variant === 'secondary' ? (pressed ? colors.ring : colors.chip) : variant === 'danger' ? `${colors.error}14` : (pressed ? colors.chip : 'transparent');
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: Boolean(disabled || loading) }} disabled={disabled || loading} onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress?.(); }}
    style={({ pressed }) => [styles.button, compact && styles.buttonCompact, { backgroundColor: fill(pressed), opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
    {loading ? <ActivityIndicator color={color} /> : <>{icon}{typeof children === 'string' || typeof children === 'number' ? <AppText variant="label" style={{ color, fontSize: compact ? typography.label : typography.body, fontFamily: 'Outfit_600SemiBold' }}>{children}</AppText> : children}</>}
  </Pressable>;
}

export function TextField({ label, error, prefix, rightAccessory, ...props }: TextInputProps & { label: string; error?: string; prefix?: string; rightAccessory?: React.ReactNode }) {
  const { colors } = useTheme(); const [focused, setFocused] = React.useState(false);
  const inputStyle = [styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted, borderColor: error ? colors.error : focused ? colors.orange : colors.surfaceMuted }, props.editable === false ? { color: colors.textMuted } : null, props.style];
  const inputProps = {
    ...props,
    accessibilityLabel: props.accessibilityLabel ?? label,
    onFocus: (event: Parameters<NonNullable<TextInputProps['onFocus']>>[0]) => { setFocused(true); props.onFocus?.(event); },
    onBlur: (event: Parameters<NonNullable<TextInputProps['onBlur']>>[0]) => { setFocused(false); props.onBlur?.(event); },
    placeholderTextColor: `${colors.textMuted}99`,
  };
  const accessoryInputStyle = [
    styles.accessoryTextInput,
    { color: colors.text },
    props.editable === false ? { color: colors.textMuted } : null,
    props.style,
  ];
  return <View style={styles.fieldWrap}>
    <AppText variant="label" style={[styles.fieldLabel, { color: colors.textMuted }]}>{label}</AppText>
    {prefix ? <View style={[styles.prefixedInput, { backgroundColor: colors.surfaceMuted, borderColor: error ? colors.error : focused ? colors.orange : colors.surfaceMuted }]}>
      <AppText variant="label" style={{ color: colors.text, fontFamily: 'Outfit_600SemiBold' }}>{prefix}</AppText>
      <TextInput {...inputProps} style={[styles.prefixedTextInput, { color: colors.text }, props.editable === false ? { color: colors.textMuted } : null, props.style]} />
    </View> : rightAccessory ? <View style={[styles.accessoryInput, { backgroundColor: colors.surfaceMuted, borderColor: error ? colors.error : focused ? colors.orange : colors.surfaceMuted }]}>
      <TextInput {...inputProps} style={accessoryInputStyle} />
      {rightAccessory}
    </View> : <TextInput {...inputProps} style={inputStyle} />}
    {error ? <AppText variant="caption" style={{ color: colors.error }}>{error}</AppText> : null}
  </View>;
}

/** White card on the grey canvas. */
export function Card({ children, style, ...props }: ViewProps) {
  const { colors } = useTheme();
  return <View {...props} style={[styles.card, elevation.sm, { backgroundColor: colors.surface, shadowColor: colors.shadow }, style]}>{children}</View>;
}
/** Grey inner panel that sits inside a white card (pickup block, details table, fields). */
export function Panel({ children, style, ...props }: ViewProps) {
  const { colors } = useTheme();
  return <View {...props} style={[styles.panel, { backgroundColor: colors.surfaceMuted }, style]}>{children}</View>;
}
export function Chip({ children, selected = false, onPress, accessibilityLabel }: React.PropsWithChildren<{ selected?: boolean; onPress?: () => void; accessibilityLabel?: string }>) {
  const { colors } = useTheme();
  return <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={accessibilityLabel} accessibilityState={{ selected }} onPress={onPress} style={[styles.chip, { backgroundColor: selected ? colors.orange : colors.chip }]}>
    <AppText variant="label" style={{ color: selected ? colors.onOrange : colors.text }}>{children}</AppText>
  </Pressable>;
}
export function Badge({ children, tone = 'success' }: React.PropsWithChildren<{ tone?: 'success' | 'warning' | 'error' }>) {
  const { colors } = useTheme(); const fill = tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : colors.error;
  return <View style={[styles.badge, { backgroundColor: `${fill}1A` }]}><AppText variant="caption" style={{ color: fill, fontFamily: 'Outfit_600SemiBold' }}>{children}</AppText></View>;
}
export function IconButton({ label, onPress }: { label: string; onPress?: () => void }) {
  const { colors } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.iconButton, elevation.sm, { backgroundColor: colors.surface, shadowColor: colors.shadow }]}><ChevronRight size={20} strokeWidth={1.75} color={colors.text} /></Pressable>;
}
export function SectionTitle({ children }: React.PropsWithChildren) { return <AppText variant="section" style={{ flexShrink: 1 }}>{children}</AppText>; }
export function Skeleton({ width = '100%', height = 16 }: { width?: number | `${number}%`; height?: number }) { const { colors } = useTheme(); const { t } = useTranslation(); return <View accessibilityLabel={t('common.chargement')} style={{ width, height, backgroundColor: colors.chip, borderRadius: radius.card, opacity: 0.6 }} />; }
export function EmptyState({ title, description }: { title: string; description: string }) {
  const { colors } = useTheme();
  return <View style={styles.state}>
    <View style={[styles.stateIcon, { backgroundColor: colors.orangeTint }]}><Activity size={26} strokeWidth={1.75} color={colors.orange} /></View>
    <AppText variant="title" style={{ textAlign: 'center' }}>{title}</AppText><AppText style={{ color: colors.textMuted, textAlign: 'center' }}>{description}</AppText>
  </View>;
}
export function ErrorState({ title, onRetry }: { title: string; onRetry?: () => void }) {
  const { colors } = useTheme(); const { t } = useTranslation();
  return <View style={styles.state}>
    <View style={[styles.stateIcon, { backgroundColor: `${colors.error}1A` }]}><AlertCircle size={26} strokeWidth={1.75} color={colors.error} /></View>
    <AppText variant="title" style={{ textAlign: 'center' }}>{title}</AppText><Button variant="secondary" onPress={onRetry}>{t('common.réessayer')}</Button>
  </View>;
}
export function OfflineBanner() { const { colors } = useTheme(); const { t } = useTranslation(); return <View style={[styles.offline, { backgroundColor: colors.orangeTint }]}><WifiOff size={18} strokeWidth={1.75} color={colors.orangeText} /><AppText variant="label" style={{ color: colors.orangeText }}>{t('common.offline')}</AppText></View>; }

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden' },
  button: { minHeight: 54, borderRadius: radius.button, flexDirection: 'row', gap: spacing.x2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.x6 }, buttonCompact: { minHeight: 48, paddingHorizontal: spacing.x4, borderRadius: radius.chip },
  fieldWrap: { gap: spacing.x2 }, fieldLabel: { marginLeft: spacing.x1 },
  input: { height: 54, borderWidth: 1.5, borderRadius: radius.input, paddingHorizontal: spacing.x4, fontSize: typography.body, fontFamily: 'Outfit_400Regular' },
  accessoryInput: { height: 54, borderWidth: 1.5, borderRadius: radius.input, paddingLeft: spacing.x4, paddingRight: spacing.x1, flexDirection: 'row', alignItems: 'center' },
  accessoryTextInput: { flex: 1, height: '100%', padding: 0, fontSize: typography.body, fontFamily: 'Outfit_400Regular' },
  prefixedInput: { height: 54, borderWidth: 1.5, borderRadius: radius.input, paddingHorizontal: spacing.x4, flexDirection: 'row', alignItems: 'center', gap: spacing.x3 },
  prefixedTextInput: { flex: 1, height: '100%', padding: 0, fontSize: typography.body, fontFamily: 'Outfit_400Regular' },
  card: { borderRadius: radius.card, padding: spacing.x4, gap: spacing.x3 },
  panel: { borderRadius: radius.inner, padding: spacing.x4, gap: spacing.x3 },
  chip: { minHeight: 48, borderRadius: radius.chip, justifyContent: 'center', paddingHorizontal: spacing.x4 },
  badge: { minHeight: 26, borderRadius: 10, paddingHorizontal: spacing.x3, justifyContent: 'center', alignSelf: 'flex-start' },
  iconButton: { width: 48, height: 48, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center' },
  state: { minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: spacing.x3, padding: spacing.x6 },
  stateIcon: { width: 64, height: 64, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  offline: { minHeight: 48, borderRadius: radius.input, paddingHorizontal: spacing.x4, flexDirection: 'row', alignItems: 'center', gap: spacing.x2 },
});
