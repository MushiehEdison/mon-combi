import { router, type Href } from 'expo-router';
import { BriefcaseBusiness, Check, UserRound } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Badge, Button, Card, Screen } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ICON_STROKE } from '@/components/ui-kit';
import { useActiveRole, type ActiveRole } from '@/features/auth/active-role';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';
import { useTheme } from '@/theme/provider';
import { elevation, radius, spacing } from '@/theme/tokens';

export default function RoleSelectionRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const role = useActiveRole((state) => state.activeRole);
  const setRole = useActiveRole((state) => state.setActiveRole);
  useUpdateReloadBlocker('role-selection', Boolean(role));
  const chooseRole = (value: ActiveRole) => setRole(value);
  const continueToConnexion = () => { if (role) router.push('/auth/signup' as Href); };

  const roleCard = (value: ActiveRole, title: string, subtitle: string, accessibilityLabel: string) => {
    const selected = role === value;
    const Icon = value === 'passenger' ? UserRound : BriefcaseBusiness;
    return <Pressable key={value} accessibilityRole="radio" accessibilityLabel={accessibilityLabel} accessibilityState={{ selected }} onPress={() => chooseRole(value)} style={[styles.roleCard, elevation.sm, { shadowColor: colors.shadow, backgroundColor: colors.surface, borderColor: selected ? colors.orange : 'transparent' }]}>
      <View style={[styles.roleIcon, { backgroundColor: selected ? colors.orange : colors.surfaceMuted }]}><Icon size={26} strokeWidth={ICON_STROKE} color={selected ? colors.onOrange : colors.text} /></View>
      <View style={styles.roleCopy}><AppText variant="section">{title}</AppText><AppText variant="label" style={{ color: colors.textMuted, fontFamily: 'Outfit_400Regular' }}>{subtitle}</AppText></View>
      <View style={[styles.check, { backgroundColor: selected ? colors.orange : 'transparent', borderColor: selected ? colors.orange : colors.chip }]}>{selected ? <Check size={16} strokeWidth={2.5} color={colors.onOrange} /> : null}</View>
    </Pressable>;
  };

  return <Screen style={styles.screen}><ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
    <ScreenHeader title={t('common.role.title')} />
    <View style={styles.content}><View style={styles.roleList}>
      {roleCard('passenger', t('common.role.passenger'), t('common.role.passengerBody'), t('common.role.passengerAccessibility'))}
      {roleCard('driver', t('common.role.driver'), t('common.role.driverBody'), t('common.role.driverAccessibility'))}
    </View>
    {role === 'driver' ? <Card accessible accessibilityLabel={`${t('common.role.servicesTitle')}. ${t('common.role.proName')}. ${t('common.role.proBody')} ${t('common.role.shareName')}. ${t('common.role.shareBody')} ${t('common.role.cargoName')}. ${t('common.role.cargoBody')}`} style={styles.services}>
      <AppText variant="section">{t('common.role.servicesTitle')}</AppText>
      <View style={styles.serviceRow}><View style={styles.serviceCopy}><AppText variant="label">{t('common.role.proName')}</AppText><AppText variant="caption" style={{ color: colors.textMuted }}>{t('common.role.proBody')}</AppText></View></View>
      <View style={styles.serviceRow}><View style={styles.serviceCopy}><AppText variant="label">{t('common.role.shareName')}</AppText><AppText variant="caption" style={{ color: colors.textMuted }}>{t('common.role.shareBody')}</AppText></View></View>
      <View style={styles.serviceRow}><View style={styles.serviceCopy}><View style={styles.cargoTitle}><AppText variant="label">{t('common.role.cargoName')}</AppText><Badge tone="warning">{t('common.role.enTest')}</Badge></View><AppText variant="caption" style={{ color: colors.textMuted }}>{t('common.role.cargoBody')}</AppText></View></View>
    </Card> : null}
    <Button disabled={!role} onPress={continueToConnexion} accessibilityLabel={t('common.continuer')}>{t('common.continuer')}</Button><Pressable accessibilityRole="link" onPress={() => router.push('/auth/login' as Href)} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><AppText variant="label" style={{ color: colors.orangeText }}>{t('auth.login.existing')}</AppText></Pressable>
  </View></ScrollView></Screen>;
}

const styles = StyleSheet.create({ screen: { paddingHorizontal: spacing.x4, paddingTop: spacing.x3 }, scroll: { paddingBottom: spacing.x8 }, content: { gap: spacing.x4, maxWidth: 440, width: '100%', alignSelf: 'center', paddingTop: spacing.x5 }, roleList: { gap: spacing.x3 }, roleCard: { minHeight: 104, borderWidth: 2, borderRadius: radius.card, padding: spacing.x4, flexDirection: 'row', alignItems: 'center', gap: spacing.x3 }, roleIcon: { width: 56, height: 56, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }, roleCopy: { flex: 1, gap: spacing.x1 }, check: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center' }, services: { gap: spacing.x3 }, serviceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.x2 }, serviceCopy: { flex: 1, gap: spacing.x1 }, cargoTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.x2 } });
