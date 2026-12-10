import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/base';
import { useDriverProfile } from '@/features/driver/data';
import { useTheme } from '@/theme/provider';
import { radius, spacing } from '@/theme/tokens';

export function DriverServiceChip() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const profile = useDriverProfile();
  const service = profile.data?.services.find(
    (item): item is 'pro' | 'partage' => item === 'pro' || item === 'partage',
  );
  const online = profile.data?.is_online ?? false;
  const label = service ? t(`driver.services.${service}.name`) : t('driver.homeMap.noService');
  const status = t(online ? 'driver.homeMap.available' : 'driver.homeMap.unavailable');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('driver.services.indicatorAccessibility', { service: label, status })}
      onPress={() => router.push('/driver/services' as Href)}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.75 : 1 },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: online ? colors.success : colors.textMuted }]} />
      <View style={styles.labels}>
        <AppText variant="label" numberOfLines={1}>{label}</AppText>
        <AppText variant="caption" style={{ color: colors.textMuted }} numberOfLines={1}>{status}</AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: spacing.touchTarget,
    maxWidth: 190,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x3,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
  },
  dot: { width: spacing.x2, height: spacing.x2, borderRadius: radius.pill },
  labels: { flexShrink: 1 },
});
