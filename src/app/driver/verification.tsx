import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Card, ErrorState, OfflineBanner, Screen, Skeleton, AppText } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
// DEV-BYPASS: remove before launch
import { submitDriverVerification, useDriverDocuments, useDriverProfile, useDriverVehicle } from '@/features/driver/data';
import { REQUIRED_DRIVER_DOCUMENT_TYPES } from '@/features/driver/setup-progress';
import { DRIVER_VERIFICATION_EXPECTED_WAIT } from '@/config/driver';
import { useSession } from '@/providers/SessionProvider';
import { useTheme } from '@/theme/provider';
import { spacing, lineWidth, componentSizes } from '@/theme/tokens';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';

type StepState = 'done' | 'current' | 'blocked';

export default function DriverVerificationRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { user, fakeSession, profile: accountProfile } = useSession();
  const driver = useDriverProfile();
  const vehicle = useDriverVehicle();
  const documents = useDriverDocuments();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  useUpdateReloadBlocker('driver-verification-submit', busy);
  const ownerId = fakeSession?.profile.id ?? user?.id;

  if (driver.isLoading || vehicle.isLoading || documents.isLoading) {
    return <Screen style={styles.screen}><ScreenHeader back fallbackHref="/driver" title={t('driver.verification.title')} /><Skeleton height={spacing.x8 * 4} /><Skeleton height={spacing.x8 * 4} /></Screen>;
  }
  if (driver.isError || !driver.data || vehicle.isError || documents.isError) {
    return <Screen style={styles.screen}><ScreenHeader back fallbackHref="/driver" title={t('driver.verification.title')} /><ErrorState title={t('driver.error')} onRetry={() => { void driver.refetch(); void vehicle.refetch(); void documents.refetch(); }} /><OfflineBanner /></Screen>;
  }

  const status = driver.data.verification_status;
  const profileComplete = Boolean(accountProfile?.full_name.trim() && accountProfile.phone?.trim());
  const cargoVehicleMismatch = Boolean(vehicle.data && driver.data.services.includes('cargo')
    && vehicle.data.vehicle_type !== 'pick_up' && vehicle.data.vehicle_type !== 'camion');
  const vehicleComplete = Boolean(
    vehicle.data
      && vehicle.data.photo_url && vehicle.data.review_status !== 'refuse'
      && vehicle.data.year && vehicle.data.brand.trim() && vehicle.data.model.trim() && vehicle.data.seats > 0
      && !cargoVehicleMismatch,
  );
  const documentRows = documents.data ?? [];
  const uploaded = new Set(documentRows.filter((item) => item.status !== 'refuse').map((item) => item.doc_type));
  const documentsComplete = vehicleComplete && REQUIRED_DRIVER_DOCUMENT_TYPES.every((type) => uploaded.has(type));
  const canSubmit = profileComplete && vehicleComplete && documentsComplete && status !== 'en_verification' && status !== 'valide';

  const submit = async () => {
    if (!ownerId || !canSubmit) return;
    setBusy(true);
    setSubmitError(false);
    try {
      // DEV-BYPASS: remove before launch
      await submitDriverVerification(ownerId);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['driver-profile', ownerId] }),
        client.invalidateQueries({ queryKey: ['driver-documents', ownerId] }),
      ]);
    } catch (error) {
      console.error('Unable to submit driver verification', error);
      setSubmitError(true);
    } finally {
      setBusy(false);
    }
  };

  const steps: { key: string; state: StepState; route: Href; title: string; detail?: string }[] = [
    { key: 'profile', state: profileComplete ? 'done' : 'current', route: '/driver/profile', title: t('driver.verification.steps.profile'), detail: profileComplete ? undefined : t('driver.verification.steps.completeProfile') },
    { key: 'vehicle', state: vehicleComplete ? 'done' : profileComplete ? 'current' : 'blocked', route: '/driver/vehicle', title: t('driver.verification.steps.vehicle'), detail: vehicleComplete ? undefined : cargoVehicleMismatch ? t('driver.verification.steps.cargoVehicle') : t('driver.verification.steps.addVehicle') },
    { key: 'documents', state: documentsComplete ? 'done' : vehicleComplete ? 'current' : 'blocked', route: '/driver/documents', title: t('driver.verification.steps.documents'), detail: documentsComplete ? undefined : t('driver.verification.steps.sendDocuments') },
    { key: 'review', state: status === 'en_verification' || status === 'valide' ? 'done' : documentsComplete ? 'current' : 'blocked', route: '/driver/documents', title: t('driver.verification.steps.review'), detail: status === 'en_verification' ? t('driver.verification.expectedWaitDuration', DRIVER_VERIFICATION_EXPECTED_WAIT) : undefined },
    { key: 'final', state: status === 'valide' ? 'done' : status === 'refuse' ? 'current' : 'blocked', route: '/driver/documents', title: t(status === 'refuse' ? 'driver.verification.steps.rejected' : 'driver.verification.steps.verified'), detail: status === 'refuse' && driver.data.rejection_reason ? t('driver.verification.reason', { reason: driver.data.rejection_reason }) : undefined },
  ];

  return (
    <Screen style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader back fallbackHref="/driver" title={t('driver.verification.title')} />
        <Card style={styles.summary}>
          <View style={styles.heading}>
            <AppText variant="section">{t(`driver.verification.${status}`)}</AppText>
            <Badge tone={status === 'valide' ? 'success' : status === 'refuse' ? 'error' : 'warning'}>{t(`driver.verification.${status}`)}</Badge>
          </View>
          <AppText style={{ color: colors.textMuted }}>{t(`driver.verification.body.${status}`)}</AppText>
          {status === 'refuse' && driver.data.rejection_reason ? <AppText style={{ color: colors.error }}>{t('driver.verification.reason', { reason: driver.data.rejection_reason })}</AppText> : null}
        </Card>
        <Card style={styles.timeline}>
          {steps.map((step, index) => (
            <View key={step.key} style={styles.stepRow}>
              <View style={styles.markerColumn}>
                <View style={[styles.marker, {
                  backgroundColor: step.state === 'done' ? colors.success : step.state === 'current' ? colors.orange : colors.surfaceMuted,
                  borderColor: step.state === 'blocked' ? colors.border : colors.surface,
                }]}>
                  <AppText variant="caption" style={{ color: step.state === 'blocked' ? colors.textMuted : colors.onOrange }}>{index + 1}</AppText>
                </View>
                {index < steps.length - 1 ? <View style={[styles.connector, { backgroundColor: step.state === 'done' ? colors.success : colors.border }]} /> : null}
              </View>
              <View style={styles.stepContent}>
                <View style={styles.heading}>
                  <AppText variant="label" style={styles.stepTitle}>{step.title}</AppText>
                  <Badge tone={step.state === 'done' ? 'success' : step.state === 'current' ? 'warning' : 'error'}>{t(`driver.verification.stepState.${step.state}`)}</Badge>
                </View>
                {step.detail ? <AppText variant="caption" style={{ color: step.state === 'current' ? colors.textMuted : colors.error }}>{step.detail}</AppText> : null}
                <Button compact variant="secondary" onPress={() => router.push(step.route)}>{t('driver.verification.openStep')}</Button>
              </View>
            </View>
          ))}
        </Card>
        <Card style={{ backgroundColor: colors.blueTint }}>
          <AppText variant="label" style={{ color: colors.blue }}>{t('driver.verification.nextStep')}</AppText>
          <AppText style={{ color: colors.blue }}>{t('driver.verification.expectedWait', { wait: t('driver.verification.expectedWaitDuration', DRIVER_VERIFICATION_EXPECTED_WAIT) })}</AppText>
        </Card>
        {submitError ? <ErrorState title={t('driver.verification.submitError')} onRetry={() => void submit()} /> : null}
        <Button loading={busy} disabled={!canSubmit || busy} onPress={() => void submit()}>{t('driver.verification.submit')}</Button>
        <Button variant="ghost" onPress={() => router.replace('/driver')}>{t('common.retour')}</Button>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4 },
  content: { gap: spacing.x4, paddingBottom: spacing.x8 },
  summary: { gap: spacing.x3 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.x2 },
  timeline: { gap: spacing.x2 },
  stepRow: { flexDirection: 'row', gap: spacing.x3, minHeight: spacing.touchTarget * 2 },
  markerColumn: { alignItems: 'center', width: componentSizes.settingsIcon },
  marker: { width: spacing.touchTarget, height: spacing.touchTarget, borderRadius: spacing.touchTarget / 2, borderWidth: lineWidth.thin, alignItems: 'center', justifyContent: 'center' },
  connector: { flex: 1, width: lineWidth.strong },
  stepContent: { flex: 1, gap: spacing.x2, paddingBottom: spacing.x3 },
  stepTitle: { flex: 1 },
});
