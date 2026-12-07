import { router, type Href } from 'expo-router';
import { BriefcaseBusiness, Check, UserRound } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Badge, Button, Card, Screen } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useActiveRole, type ActiveRole } from '@/features/auth/active-role';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';

export default function RoleSelectionRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const role = useActiveRole((state) => state.activeRole);
  const setRole = useActiveRole((state) => state.setActiveRole);
  const chooseRole = (value: ActiveRole) => setRole(value);
  const continueToConnexion = () => { if (role) router.push('/auth/signup' as Href); };

  const roleCard = (value: ActiveRole, title: string, subtitle: string, accessibilityLabel: string) => {
    const selected = role === value;
    const Icon = value === 'passenger' ? UserRound : BriefcaseBusiness;
    return <Pressable key={value} accessibilityRole="radio" accessibilityLabel={accessibilityLabel} accessibilityState={{ selected }} onPress={() => chooseRole(value)} style={[styles.roleCard, { backgroundColor: colors.surface, borderColor: selected ? colors.blue : colors.border }]}>
      <View style={[styles.roleIcon, { backgroundColor: colors.blueTint }]}><Icon size={24} color={colors.blue} /></View>
      <View style={styles.roleCopy}><AppText variant="title">{title}</AppText><AppText style={{ color: colors.textMuted }}>{subtitle}</AppText></View>
      <View style={[styles.check, { backgroundColor: selected ? colors.blue : colors.surface, borderColor: selected ? colors.blue : colors.border }]}>{selected ? <Check size={17} color={colors.white} /> : null}</View>
    </Pressable>;
  };

  return <Screen style={styles.screen}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <ScreenHeader title={t('common.role.title')} />
    <View style={styles.roleList}>
      {roleCard('passenger', t('common.role.passenger'), t('common.role.passengerBody'), t('common.role.passengerAccessibility'))}
      {roleCard('driver', t('common.role.driver'), t('common.role.driverBody'), t('common.role.driverAccessibility'))}
    </View>
    {role === 'driver' ? <Card accessible accessibilityLabel={`${t('common.role.servicesTitle')}. ${t('common.role.proName')}. ${t('common.role.proBody')} ${t('common.role.shareName')}. ${t('common.role.shareBody')} ${t('common.role.cargoName')}. ${t('common.role.cargoBody')}`} style={styles.services}>
      <AppText variant="section">{t('common.role.servicesTitle')}</AppText>
      <View style={styles.serviceRow}><View style={styles.serviceCopy}><AppText variant="label">{t('common.role.proName')}</AppText><AppText variant="caption" style={{ color: colors.textMuted }}>{t('common.role.proBody')}</AppText></View></View>
      <View style={styles.serviceRow}><View style={styles.serviceCopy}><AppText variant="label">{t('common.role.shareName')}</AppText><AppText variant="caption" style={{ color: colors.textMuted }}>{t('common.role.shareBody')}</AppText></View></View>
      <View style={styles.serviceRow}><View style={styles.serviceCopy}><View style={styles.cargoTitle}><AppText variant="label">{t('common.role.cargoName')}</AppText><Badge tone="warning">{t('common.role.enTest')}</Badge></View><AppText variant="caption" style={{ color: colors.textMuted }}>{t('common.role.cargoBody')}</AppText></View></View>
    </Card> : null}
    <Button disabled={!role} onPress={continueToConnexion} accessibilityLabel={t('common.continuer')}>{t('common.continuer')}</Button><Pressable accessibilityRole="link" onPress={() => router.push('/auth/login' as Href)} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><AppText variant="label" style={{ color: colors.blue }}>{t('auth.login.existing')}</AppText></Pressable>
  </ScrollView></Screen>;
}

const styles = StyleSheet.create({ screen: { paddingHorizontal: spacing.x5, paddingTop: spacing.x6 }, content: { gap: spacing.x5, maxWidth: 440, width: '100%', alignSelf: 'center', paddingBottom: spacing.x8 }, roleList: { gap: spacing.x3 }, roleCard: { minHeight: 100, borderWidth: 2, borderRadius: 20, padding: spacing.x4, flexDirection: 'row', alignItems: 'center', gap: spacing.x3 }, roleIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }, roleCopy: { flex: 1, gap: spacing.x1 }, check: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' }, services: { gap: spacing.x3 }, serviceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.x2 }, serviceCopy: { flex: 1, gap: spacing.x1 }, cargoTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.x2 } });
