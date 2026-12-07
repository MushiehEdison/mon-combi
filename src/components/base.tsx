import { LinearGradient } from 'expo-linear-gradient';
import { Activity, AlertCircle, ChevronRight, WifiOff } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, TextInputProps, View, ViewProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/theme/provider';
import { radius, spacing, typography } from '@/theme/tokens';

type TextVariant = 'display' | 'title' | 'section' | 'body' | 'label' | 'caption';
export function AppText({ variant = 'body', children, style, ...props }: React.ComponentProps<typeof Text> & { variant?: TextVariant }) {
  const { colors } = useTheme();
  const fontFamily = variant === 'display' || variant === 'title' || variant === 'section' ? 'Outfit_600SemiBold' : 'Inter_400Regular';
  return <Text {...props} style={[{ color: colors.text, fontSize: typography[variant], fontFamily }, style]}>{children}</Text>;
}

export function Screen({ children, circles = false, style }: React.PropsWithChildren<{ circles?: boolean; style?: ViewProps['style'] }>) {
  const { colors } = useTheme();
  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }, style]}>
    {circles && <><LinearGradient colors={[`${colors.blue}2E`, `${colors.blue}00`]} start={{ x: 0.2, y: 0.2 }} end={{ x: 1, y: 1 }} style={[styles.circle, styles.circleOne]} /><LinearGradient colors={[`${colors.orange}2E`, `${colors.orange}00`]} start={{ x: 0.2, y: 0.2 }} end={{ x: 1, y: 1 }} style={[styles.circle, styles.circleTwo]} /></>}
    {children}
  </SafeAreaView>;
}

type ButtonProps = React.PropsWithChildren<{ variant?: 'primary' | 'secondary' | 'ghost'; onPress?: () => void; disabled?: boolean; loading?: boolean; accessibilityLabel?: string }>;
export function Button({ children, variant = 'primary', onPress, disabled, loading, accessibilityLabel }: ButtonProps) {
  const { colors } = useTheme();
  const isPrimary = variant === 'primary'; const isSecondary = variant === 'secondary';
  const color = isPrimary ? colors.text : colors.blue;
  const label = accessibilityLabel ?? (typeof children === 'string' || typeof children === 'number' ? String(children) : undefined);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: Boolean(disabled || loading) }} disabled={disabled || loading} onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress?.(); }} style={({ pressed }) => [styles.button, { backgroundColor: isPrimary ? colors.orange : isSecondary ? colors.surface : 'transparent', borderColor: isSecondary ? colors.blue : 'transparent', borderWidth: isSecondary ? 1 : 0, opacity: disabled ? 0.5 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
    {loading ? <ActivityIndicator color={color} /> : typeof children === 'string' || typeof children === 'number' ? <AppText variant="label" style={{ color, fontFamily: 'Inter_600SemiBold' }}>{children}</AppText> : children}
  </Pressable>;
}

export function TextField({ label, error, ...props }: TextInputProps & { label: string; error?: string }) {
  const { colors } = useTheme(); const [focused, setFocused] = React.useState(false);
  return <View style={styles.fieldWrap}><AppText variant="label" style={styles.fieldLabel}>{label}</AppText><TextInput {...props} accessibilityLabel={props.accessibilityLabel ?? label} onFocus={(event) => { setFocused(true); props.onFocus?.(event); }} onBlur={(event) => { setFocused(false); props.onBlur?.(event); }} placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted, borderColor: error ? colors.error : focused ? colors.blue : 'transparent' }]} />{error ? <AppText variant="caption" style={{ color: colors.error }}>{error}</AppText> : null}</View>;
}

export function Card({ children, style, ...props }: ViewProps) { const { colors } = useTheme(); return <View {...props} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, shadowColor: colors.text }, style]}>{children}</View>; }
export function Chip({ children, selected = false, onPress, accessibilityLabel }: React.PropsWithChildren<{ selected?: boolean; onPress?: () => void; accessibilityLabel?: string }>) { const { colors } = useTheme(); return <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={accessibilityLabel} accessibilityState={{ selected }} onPress={onPress} style={[styles.chip, { backgroundColor: selected ? colors.blueTint : colors.surface, borderColor: selected ? colors.blue : colors.border }]}><AppText variant="label" style={{ color: selected ? colors.blue : colors.text }}>{children}</AppText></Pressable>; }
export function Badge({ children, tone = 'success' }: React.PropsWithChildren<{ tone?: 'success' | 'warning' | 'error' }>) { const { colors } = useTheme(); const fill = tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : colors.error; return <View style={[styles.badge, { backgroundColor: `${fill}22` }]}><AppText variant="caption" style={{ color: fill }}>{children}</AppText></View>; }
export function IconButton({ label, onPress }: { label: string; onPress?: () => void }) { const { colors } = useTheme(); return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.iconButton, { backgroundColor: colors.surface, shadowColor: colors.text }]}><ChevronRight size={20} color={colors.text} /></Pressable>; }
export function SectionTitle({ children }: React.PropsWithChildren) { const { colors } = useTheme(); return <View style={styles.sectionTitle}><LinearGradient colors={[colors.blue, colors.orange]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.accent} /><AppText variant="section">{children}</AppText></View>; }
export function Skeleton({ width = '100%', height = 16 }: { width?: number | `${number}%`; height?: number }) { const { colors } = useTheme(); const { t } = useTranslation(); return <View accessibilityLabel={t('common.chargement')} style={{ width, height, backgroundColor: colors.surfaceMuted, borderRadius: 8 }} />; }
export function EmptyState({ title, description }: { title: string; description: string }) { const { colors } = useTheme(); return <View style={styles.state}><Activity size={28} color={colors.textMuted} /><AppText variant="title">{title}</AppText><AppText style={{ color: colors.textMuted, textAlign: 'center' }}>{description}</AppText></View>; }
export function ErrorState({ title, onRetry }: { title: string; onRetry?: () => void }) { const { colors } = useTheme(); const { t } = useTranslation(); return <View style={styles.state}><AlertCircle size={28} color={colors.error} /><AppText variant="title">{title}</AppText><Button variant="secondary" onPress={onRetry}>{t('common.réessayer')}</Button></View>; }
export function OfflineBanner() { const { colors } = useTheme(); const { t } = useTranslation(); return <View style={[styles.offline, { backgroundColor: colors.surfaceMuted }]}><WifiOff size={18} color={colors.textMuted} /><AppText variant="label">{t('common.offline')}</AppText></View>; }

const styles = StyleSheet.create({ screen: { flex: 1, overflow: 'hidden' }, circle: { position: 'absolute', width: 320, height: 320, borderRadius: 160, opacity: 0.9 }, circleOne: { top: -130, left: -130 }, circleTwo: { bottom: -140, right: -140 }, button: { minHeight: 54, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.x6 }, fieldWrap: { gap: spacing.x2 }, fieldLabel: { marginLeft: spacing.x1 }, input: { height: 54, borderWidth: 1, borderRadius: radius.input, paddingHorizontal: spacing.x4, fontSize: typography.body, fontFamily: 'Inter_400Regular' }, card: { borderWidth: 1, borderRadius: radius.card, padding: spacing.x4, gap: spacing.x2, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.06, shadowRadius: 24, elevation: 2 }, chip: { minHeight: 48, borderWidth: 1, borderRadius: radius.chip, justifyContent: 'center', paddingHorizontal: spacing.x4 }, badge: { minHeight: 32, borderRadius: radius.chip, paddingHorizontal: spacing.x3, justifyContent: 'center', alignSelf: 'flex-start' }, iconButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.12, shadowRadius: 12, elevation: 4 }, sectionTitle: { gap: spacing.x3, alignItems: 'center', flexDirection: 'row' }, accent: { width: 3, height: 26, borderRadius: 2 }, state: { minHeight: 160, alignItems: 'center', justifyContent: 'center', gap: spacing.x3, padding: spacing.x6 }, offline: { minHeight: 48, borderRadius: radius.input, paddingHorizontal: spacing.x4, flexDirection: 'row', alignItems: 'center', gap: spacing.x2 } });
