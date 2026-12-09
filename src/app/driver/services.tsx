import AsyncStorage from '@react-native-async-storage/async-storage';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Card, Chip, EmptyState, ErrorState, AppText, OfflineBanner, Screen, Skeleton, TextField } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { createDriverServicePreferencesSchema, DRIVER_SERVICE_DAYS, type DriverServicePreferencesInput } from '@/features/driver/service-preferences';
import { useDriverProfile, useDriverVehicle } from '@/features/driver/data';
import { useConfig, usePickupPoints } from '@/features/passenger/data';
import { useSession } from '@/providers/SessionProvider';
import { supabase } from '@/services/supabase';
import { useTheme } from '@/theme/provider';
import type { ServiceType } from '@/types/database';
import { lineWidth, spacing } from '@/theme/tokens';
import { formatMoney } from '@/utils/format';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';
// DEV-BYPASS: remove before launch
import { updateDevDriverProfile } from '@/dev/auth-bypass';

const servicePreferenceKey = (id: string) => `mon-combi.driver-service-preferences.${id}`;
// DEV-BYPASS: remove before launch
const simulatedPreferences = new Map<string, DriverServicePreferencesInput>();

const defaultPreferences = (pointIds: string[], minPrice: number, seats: number): DriverServicePreferencesInput => ({
  pro: { pickupPointIds: pointIds.slice(0, 1), days: ['lundi'], departureTime: '08:00' },
  partage: { pickupPointIds: pointIds.slice(0, 1), days: ['lundi'], departureTime: '08:00', price: String(minPrice), seats: String(Math.max(1, Math.min(4, seats))) },
});

export default function DriverServicesRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { user, fakeSession } = useSession();
  const profile = useDriverProfile();
  const vehicle = useDriverVehicle();
  const points = usePickupPoints();
  const config = useConfig();
  const client = useQueryClient();
  const ownerId = fakeSession?.profile.id ?? user?.id;
  const minPrice = Number(config.data?.partage_price_min ?? 0);
  const maxPrice = Number(config.data?.partage_price_max ?? 0);
  const proPrice = Number(config.data?.price_per_seat_pro ?? 0);
  const maxSeats = vehicle.data?.seats ?? 100;
  const schema = useMemo(() => createDriverServicePreferencesSchema(minPrice, maxPrice, maxSeats), [maxSeats, maxPrice, minPrice]);
  const { control, getValues, handleSubmit, reset, setValue, formState: { errors, isDirty } } = useForm<DriverServicePreferencesInput>({
    resolver: zodResolver(schema),
    defaultValues: defaultPreferences([], minPrice, maxSeats),
  });
  const preferences = useWatch({ control });
  const [selection, setSelection] = useState<ServiceType[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState(false);
  const selected = selection ?? profile.data?.services ?? [];
  const verified = profile.data?.verification_status === 'valide';
  useUpdateReloadBlocker('driver-services-form', isDirty || busy);

  useEffect(() => {
    if (!ownerId || points.isLoading || !points.data) return;
    const defaults = defaultPreferences(points.data.map((point) => point.id), minPrice, maxSeats);
    if (fakeSession) {
      // DEV-BYPASS: remove before launch
      reset(simulatedPreferences.get(ownerId) ?? defaults);
      return;
    }
    let active = true;
    void AsyncStorage.getItem(servicePreferenceKey(ownerId)).then((stored) => {
      if (!active) return;
      if (!stored) {
        reset(defaults);
        return;
      }
      const parsed: unknown = JSON.parse(stored);
      const validated = schema.safeParse(parsed);
      if (!validated.success) {
        setStorageError(true);
        reset(defaults);
        return;
      }
      reset(validated.data);
    }).catch((caught) => {
      console.error('Unable to load driver service preferences', caught);
      if (active) {
        setStorageError(true);
        reset(defaults);
      }
    });
    return () => { active = false; };
  }, [fakeSession, maxSeats, minPrice, ownerId, points.data, points.isLoading, reset, schema]);

  const toggle = (service: ServiceType) => setSelection((current) => {
    const services = current ?? profile.data?.services ?? [];
    return services.includes(service) ? services.filter((item) => item !== service) : [...services, service];
  });

  const toggleDay = (service: 'pro' | 'partage', day: (typeof DRIVER_SERVICE_DAYS)[number]) => {
    const selectedDays = getValues(`${service}.days`);
    setValue(`${service}.days`, selectedDays.includes(day) ? selectedDays.filter((item) => item !== day) : [...selectedDays, day], { shouldValidate: true });
  };

  const save = handleSubmit(async (form) => {
    if (!selected.length) {
      setError(t('driver.services.noServiceSelected'));
      return;
    }
    if (!ownerId) {
      setError(t('driver.services.saveError'));
      return;
    }
    setBusy(true);
    setError('');
    setStorageError(false);
    try {
      if (fakeSession) {
        // DEV-BYPASS: remove before launch
        simulatedPreferences.set(ownerId, form);
        updateDevDriverProfile({ services: selected });
      } else {
        if (!supabase || !user) throw new Error('session_required');
        const { error: saveError } = await supabase.from('driver_profiles').update({ services: selected }).eq('user_id', user.id);
        if (saveError) throw saveError;
        try {
          await AsyncStorage.setItem(servicePreferenceKey(ownerId), JSON.stringify(form));
        } catch (storageFailure) {
          console.error('Unable to save driver service preferences', storageFailure);
          setStorageError(true);
          throw new Error('local_preferences_storage');
        }
      }
      await client.invalidateQueries({ queryKey: ['driver-profile', ownerId] });
      router.replace('/driver');
    } catch (caught) {
      if (!(caught instanceof Error && caught.message === 'local_preferences_storage')) {
        console.error('Unable to save driver service preferences', caught);
        setError(t('driver.services.saveError'));
      }
    } finally {
      setBusy(false);
    }
  });

  if (profile.isLoading || vehicle.isLoading || config.isLoading || points.isLoading) {
    return <Screen style={styles.screen}><ScreenHeader back title={t('driver.services.title')} /><Skeleton height={spacing.x8 * 4} /><Skeleton height={spacing.x8 * 4} /></Screen>;
  }
  if (profile.isError || !profile.data || vehicle.isError || config.isError || points.isError) {
    return <Screen style={styles.screen}><ScreenHeader back title={t('driver.services.title')} /><ErrorState title={t('driver.error')} onRetry={() => { void profile.refetch(); void vehicle.refetch(); void config.refetch(); void points.refetch(); }} /><OfflineBanner /></Screen>;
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
        <ScreenHeader back title={t('driver.services.title')} />
        <AppText style={{ color: colors.textMuted }}>{t('driver.services.subtitle')}</AppText>
        {!verified ? <Card style={{ backgroundColor: colors.blueTint }}><AppText style={{ color: colors.blue }}>{t('driver.services.lockedUntilVerified')}</AppText></Card> : null}
        {(['pro', 'partage', 'cargo'] as const).map((service) => {
          const isSelected = selected.includes(service);
          return (
            <Card key={service} style={styles.serviceCard}>
              <View style={styles.cardHead}>
                <View style={styles.serviceInfo}>
                  <AppText variant="section">{t(`driver.services.${service}.name`)}</AppText>
                  <AppText>{t(`driver.services.${service}.description`)}</AppText>
                </View>
                <Switch
                  accessibilityLabel={t(`driver.services.${service}.name`)}
                  value={isSelected}
                  onValueChange={() => toggle(service)}
                  trackColor={{ false: colors.chip, true: colors.orange }}
                  thumbColor={colors.surface}
                />
              </View>
              {service === 'pro' ? <AppText variant="label">{t('driver.services.proPrice', { price: formatMoney(proPrice) })}</AppText> : null}
              {service === 'partage' ? <>
                <Controller control={control} name={'partage.price'} render={({ field }) => (
                  <TextField label={t('driver.services.pricePerSeat')} value={field.value} onChangeText={(value) => field.onChange(value.replace(/\D/g, ''))} onBlur={field.onBlur} keyboardType="number-pad" error={errors.partage?.price?.message ? t(`driver.services.errors.${errors.partage.price.message}`) : undefined} />
                )} />
                <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.services.priceRange', { min: formatMoney(minPrice), max: formatMoney(maxPrice) })}</AppText>
                <Controller control={control} name={'partage.seats'} render={({ field }) => (
                  <TextField label={t('driver.services.seats')} value={field.value} onChangeText={(value) => field.onChange(value.replace(/\D/g, ''))} onBlur={field.onBlur} keyboardType="number-pad" error={errors.partage?.seats?.message ? t(`driver.services.errors.${errors.partage.seats.message}`) : undefined} />
                )} />
              </> : null}
              {service === 'pro' ? <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.services.proSeats', { count: vehicle.data?.seats ?? 0 })}</AppText> : null}
              {service !== 'cargo' ? renderSchedule(service) : <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.services.cargoScheduleNote')}</AppText>}
              <Badge tone={isSelected ? 'success' : 'warning'}>{t(isSelected ? 'driver.services.selected' : 'driver.services.notSelected')}</Badge>
            </Card>
          );
        })}
        {storageError ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t('driver.services.storageError')}</AppText> : null}
        {error ? <><AppText accessibilityRole="alert" style={{ color: colors.error }}>{error}</AppText><OfflineBanner /></> : null}
        <Button loading={busy} onPress={() => void save()}>{t('driver.services.save')}</Button>
      </ScrollView>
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
});
