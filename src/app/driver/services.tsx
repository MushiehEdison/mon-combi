import { zodResolver } from '@hookform/resolvers/zod';
import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Card, Chip, EmptyState, ErrorState, AppText, OfflineBanner, Screen, Skeleton, TextField } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { createDriverServicePreferencesSchema, DRIVER_SERVICE_DAYS, type DriverServicePreferencesInput, type DriverServicePreferencesValues } from '@/features/driver/service-preferences';
import { changeDriverService, saveDriverServicePreferences, useDriverProfile, useDriverServicePreferences, useDriverVehicle } from '@/features/driver/data';
import { useConfig, usePickupPoints } from '@/features/passenger/data';
import { useSession } from '@/providers/SessionProvider';
import { useTheme } from '@/theme/provider';
import { lineWidth, spacing } from '@/theme/tokens';
import { formatMoney } from '@/utils/format';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';
// DEV-BYPASS: remove before launch
import { updateDevDriverProfile } from '@/dev/auth-bypass';

// DEV-BYPASS: remove before launch
const simulatedPreferences = new Map<string, DriverServicePreferencesValues>();

const defaultPreferences = (pointIds: string[], minPrice: number, seats: number, minProSeats: number, minPartageSeats: number): DriverServicePreferencesInput => ({
  pro: { pickupPointIds: pointIds.slice(0, 1), days: ['lundi'], departureTime: '08:00', seats: String(Math.max(minProSeats, Math.min(4, seats))) },
  partage: { pickupPointIds: pointIds.slice(0, 1), days: ['lundi'], departureTime: '08:00', price: String(minPrice), seats: String(Math.max(minPartageSeats, Math.min(4, seats))) },
});

export default function DriverServicesRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { user, fakeSession } = useSession();
  const profile = useDriverProfile();
  const vehicle = useDriverVehicle();
  const savedPreferences = useDriverServicePreferences();
  const points = usePickupPoints();
  const config = useConfig();
  const client = useQueryClient();
  const ownerId = fakeSession?.profile.id ?? user?.id;
  const minPrice = Number(config.data?.partage_price_min ?? 0);
  const maxPrice = Number(config.data?.partage_price_max ?? 0);
  const proPrice = Number(config.data?.price_per_seat_pro ?? 0);
  const maxSeats = vehicle.data?.seats ?? 100;
  const minProSeats = Number(config.data?.min_seats_pro ?? 1);
  const minPartageSeats = Number(config.data?.min_seats_partage ?? 1);
  const commissionRate = Number(config.data?.commission_rate ?? 0.1);
  const schema = useMemo(() => createDriverServicePreferencesSchema(minPrice, maxPrice, maxSeats, minProSeats, minPartageSeats), [maxSeats, maxPrice, minPartageSeats, minPrice, minProSeats]);
  const { control, getValues, handleSubmit, reset, setValue, formState: { errors, isDirty } } = useForm<DriverServicePreferencesInput, unknown, DriverServicePreferencesValues>({
    resolver: zodResolver(schema),
    defaultValues: defaultPreferences([], minPrice, maxSeats, minProSeats, minPartageSeats),
  });
  const preferences = useWatch({ control });
  const [selection, setSelection] = useState<'pro' | 'partage' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [pendingForm, setPendingForm] = useState<DriverServicePreferencesValues | null>(null);
  const currentService = profile.data?.services.find(
    (service): service is 'pro' | 'partage' => service === 'pro' || service === 'partage',
  );
  const selectedService = selection ?? currentService ?? 'pro';
  const verified = profile.data?.verification_status === 'valide';
  useUpdateReloadBlocker('driver-services-form', isDirty || busy);

  useEffect(() => {
    if (!ownerId || points.isLoading || savedPreferences.isLoading || !points.data) return;
    const defaults = defaultPreferences(points.data.map((point) => point.id), minPrice, maxSeats, minProSeats, minPartageSeats);
    if (fakeSession) {
      // DEV-BYPASS: remove before launch
      const saved = simulatedPreferences.get(ownerId);
      reset(saved ? {
        pro: { ...saved.pro, seats: String(saved.pro.seats) },
        partage: { ...saved.partage, seats: String(saved.partage.seats) },
      } : defaults);
      return;
    }
    const rows = savedPreferences.data ?? [];
    const pro = rows.find((row) => row.service === 'pro');
    const partage = rows.find((row) => row.service === 'partage');
    const restored: DriverServicePreferencesInput = {
      pro: {
        pickupPointIds: pro?.pickup_point_ids ?? defaults.pro.pickupPointIds,
        days: (pro?.days ?? defaults.pro.days) as DriverServicePreferencesInput['pro']['days'],
        departureTime: pro?.departure_time.slice(0, 5) ?? defaults.pro.departureTime,
        seats: String(pro?.seats ?? defaults.pro.seats),
      },
      partage: {
        pickupPointIds: partage?.pickup_point_ids ?? defaults.partage.pickupPointIds,
        days: (partage?.days ?? defaults.partage.days) as DriverServicePreferencesInput['partage']['days'],
        departureTime: partage?.departure_time.slice(0, 5) ?? defaults.partage.departureTime,
        price: String(partage?.price_per_seat ?? defaults.partage.price),
        seats: String(partage?.seats ?? defaults.partage.seats),
      },
    };
    const validated = schema.safeParse(restored);
    reset(validated.success ? restored : defaults);
  }, [fakeSession, maxSeats, minPartageSeats, minPrice, minProSeats, ownerId, points.data, points.isLoading, reset, savedPreferences.data, savedPreferences.isLoading, schema]);

  const toggleDay = (service: 'pro' | 'partage', day: (typeof DRIVER_SERVICE_DAYS)[number]) => {
    const selectedDays = getValues(`${service}.days`);
    setValue(`${service}.days`, selectedDays.includes(day) ? selectedDays.filter((item) => item !== day) : [...selectedDays, day], { shouldValidate: true });
  };

  const save = async (form: DriverServicePreferencesValues) => {
    if (!ownerId) {
      setError(t('driver.services.saveError'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (fakeSession) {
        // DEV-BYPASS: remove before launch
        simulatedPreferences.set(ownerId, form);
        updateDevDriverProfile({ services: [selectedService] });
      } else {
        if (!user) throw new Error('session_required');
        const selectedPreferences = form[selectedService];
        await saveDriverServicePreferences({
          service: selectedService,
          pickupPointIds: selectedPreferences.pickupPointIds,
          days: selectedPreferences.days,
          departureTime: selectedPreferences.departureTime,
          seats: selectedPreferences.seats,
          pricePerSeat: selectedService === 'pro' ? proPrice : Number(form.partage.price),
        });
        await changeDriverService(selectedService);
      }
      const refreshedProfile = await profile.refetch();
      if (refreshedProfile.isError) throw refreshedProfile.error;
      if (!fakeSession) await client.invalidateQueries({ queryKey: ['driver-service-preferences', ownerId] });
      router.replace('/driver');
    } catch (caught) {
      console.error('Unable to save driver service preferences', caught);
      setError(t('driver.services.saveError'));
    } finally {
      setBusy(false);
      setConfirming(false);
      setPendingForm(null);
    }
  };

  const requestSave = handleSubmit((form) => {
    setPendingForm(form);
    setConfirming(true);
  });

  if (profile.isLoading || vehicle.isLoading || config.isLoading || points.isLoading || savedPreferences.isLoading) {
    return <Screen style={styles.screen}><ScreenHeader back fallbackHref="/driver" title={t('driver.services.title')} /><Skeleton height={spacing.x8 * 4} /><Skeleton height={spacing.x8 * 4} /></Screen>;
  }
  if (profile.isError || !profile.data || vehicle.isError || config.isError || points.isError || savedPreferences.isError) {
    return <Screen style={styles.screen}><ScreenHeader back fallbackHref="/driver" title={t('driver.services.title')} /><ErrorState title={t('driver.error')} onRetry={() => { void profile.refetch(); void vehicle.refetch(); void config.refetch(); void points.refetch(); void savedPreferences.refetch(); }} /><OfflineBanner /></Screen>;
  }
  const pickupPoints = points.data ?? [];

  const renderSchedule = (service: 'pro' | 'partage') => (
    <View style={[styles.schedule, { borderTopColor: colors.border }]}>
      <AppText variant="label">{t('driver.services.routeLabel')}</AppText>
      <AppText>{t('driver.services.route')}</AppText>
      <AppText variant="label">{t('driver.services.pickupPoints')}</AppText>
      {pickupPoints.length ? pickupPoints.map((point) => {
        const selectedPoint = preferences[service]?.pickupPointIds?.includes(point.id) ?? false;
        return <Chip key={`${service}-${point.id}`} selected={selectedPoint} onPress={() => {
          const current = getValues(`${service}.pickupPointIds`);
          setValue(`${service}.pickupPointIds`, current.includes(point.id) ? current.filter((id) => id !== point.id) : [...current, point.id], { shouldValidate: true });
        }}>{point.name} · {point.city}</Chip>;
      }) : <EmptyState title={t('driver.services.noPickupPoints')} description={t('driver.services.noPickupPointsBody')} />}
      {errors[service]?.pickupPointIds?.message ? <AppText style={{ color: colors.error }}>{t(`driver.services.errors.${errors[service]?.pickupPointIds?.message}`)}</AppText> : null}
      <AppText variant="label">{t('driver.services.daysLabel')}</AppText>
      <View style={styles.chips}>{DRIVER_SERVICE_DAYS.map((day) => (
        <Chip key={`${service}-${day}`} selected={preferences[service]?.days?.includes(day) ?? false} onPress={() => toggleDay(service, day)}>{t(`driver.services.days.${day}`)}</Chip>
      ))}</View>
      {errors[service]?.days?.message ? <AppText style={{ color: colors.error }}>{t(`driver.services.errors.${errors[service]?.days?.message}`)}</AppText> : null}
      <Controller control={control} name={`${service}.departureTime`} render={({ field }) => (
        <TextField label={t('driver.services.departureTime')} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} placeholder="08:00" error={errors[service]?.departureTime?.message ? t(`driver.services.errors.${errors[service]?.departureTime?.message}`) : undefined} />
      )} />
    </View>
  );

  return (
    <Screen style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader back fallbackHref="/driver" title={t('driver.services.title')} />
        <AppText style={{ color: colors.textMuted }}>{t('driver.services.subtitle')}</AppText>
        {!verified ? <Card style={{ backgroundColor: colors.blueTint }}><AppText style={{ color: colors.blue }}>{t('driver.services.lockedUntilVerified')}</AppText></Card> : null}
        {!vehicle.data ? <Card style={styles.serviceCard}><AppText>{t('driver.services.vehicleRequired')}</AppText><Button variant="secondary" onPress={() => router.push('/driver/vehicle' as Href)}>{t('driver.services.openVehicle')}</Button></Card> : null}
        <Card style={styles.serviceCard}>
          <AppText variant="section">{t('driver.services.comparison')}</AppText>
          <AppText>{t('driver.services.proRule', { price: formatMoney(proPrice), seats: minProSeats, commission: Math.round(commissionRate * 100) })}</AppText>
          <AppText>{t('driver.services.partageRule', { min: formatMoney(minPrice), max: formatMoney(maxPrice), seats: minPartageSeats, commission: Math.round(commissionRate * 100) })}</AppText>
        </Card>
        {(['pro', 'partage'] as const).map((service) => {
          const isSelected = selectedService === service;
          return (
            <Card key={service} style={styles.serviceCard}>
              <View style={styles.cardHead}>
                <View style={styles.serviceInfo}>
                  <AppText variant="section">{t(`driver.services.${service}.name`)}</AppText>
                  <AppText>{t(`driver.services.${service}.description`)}</AppText>
                </View>
                <Chip selected={isSelected} onPress={() => setSelection(service)}>{t(isSelected ? 'driver.services.selected' : 'driver.services.choose')}</Chip>
              </View>
              {service === 'pro' ? <AppText variant="label">{t('driver.services.proPrice', { price: formatMoney(proPrice) })}</AppText> : null}
              {service === 'pro' ? <Controller control={control} name={'pro.seats'} render={({ field }) => (
                <TextField label={t('driver.services.seats')} value={field.value} onChangeText={(value) => field.onChange(value.replace(/\D/g, ''))} onBlur={field.onBlur} keyboardType="number-pad" error={errors.pro?.seats?.message ? t(`driver.services.errors.${errors.pro.seats.message}`) : undefined} />
              )} /> : null}
              {service === 'partage' ? <>
                <Controller control={control} name={'partage.price'} render={({ field }) => (
                  <TextField label={t('driver.services.pricePerSeat')} value={field.value} onChangeText={(value) => field.onChange(value.replace(/\D/g, ''))} onBlur={field.onBlur} keyboardType="number-pad" error={errors.partage?.price?.message ? t(`driver.services.errors.${errors.partage.price.message}`) : undefined} />
                )} />
                <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.services.priceRange', { min: formatMoney(minPrice), max: formatMoney(maxPrice) })}</AppText>
                <Controller control={control} name={'partage.seats'} render={({ field }) => (
                  <TextField label={t('driver.services.seats')} value={field.value} onChangeText={(value) => field.onChange(value.replace(/\D/g, ''))} onBlur={field.onBlur} keyboardType="number-pad" error={errors.partage?.seats?.message ? t(`driver.services.errors.${errors.partage.seats.message}`) : undefined} />
                )} />
              </> : null}
              <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.services.vehicleSeatCapacity', { count: vehicle.data?.seats ?? 0 })}</AppText>
              {renderSchedule(service)}
              {currentService === service ? <Badge tone="success">{t('driver.services.currentService')}</Badge> : null}
            </Card>
          );
        })}
        {error ? <><AppText accessibilityRole="alert" style={{ color: colors.error }}>{error}</AppText><OfflineBanner /></> : null}
        <Button loading={busy} disabled={!vehicle.data || busy} onPress={() => void requestSave()}>{t('driver.services.save')}</Button>
      </ScrollView>
      <Modal transparent visible={confirming} animationType="fade" onRequestClose={() => { setConfirming(false); setPendingForm(null); }}>
        <View style={[styles.modalBackdrop, { backgroundColor: `${colors.overlay}99` }]}>
          <View style={[styles.modal, { backgroundColor: colors.surface }]}>
            <AppText variant="section">{t('driver.services.confirmTitle')}</AppText>
            <AppText>{t('driver.services.confirmBody', { service: t(`driver.services.${selectedService}.name`) })}</AppText>
            <Button loading={busy} disabled={busy || !pendingForm} onPress={() => pendingForm && void save(pendingForm)}>{t('driver.services.confirmAction')}</Button>
            <Button variant="secondary" disabled={busy} onPress={() => { setConfirming(false); setPendingForm(null); }}>{t('common.annuler')}</Button>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4 },
  content: { gap: spacing.x4, paddingBottom: spacing.x8 },
  serviceCard: { gap: spacing.x3 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.x3 },
  serviceInfo: { flex: 1, gap: spacing.x2 },
  schedule: { gap: spacing.x3, borderTopWidth: lineWidth.thin, paddingTop: spacing.x2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.x2 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', padding: spacing.x3 },
  modal: { borderRadius: 28, padding: spacing.x6, gap: spacing.x4 },
});
