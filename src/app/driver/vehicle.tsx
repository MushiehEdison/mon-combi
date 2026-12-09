import { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Switch, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AppText, Badge, Button, Card, Chip, ErrorState, OfflineBanner, Screen, Skeleton, TextField } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DetailTable } from '@/components/ui-kit';
import { saveDriverVehicle, setSimulatedDriverVehicle, useDriverProfile, useDriverVehicle } from '@/features/driver/data';
import { errorMessageKey, prepareDriverUpload } from '@/features/driver/uploads';
import { vehicleFormSchema, type VehicleFormInput, type VehicleFormValues } from '@/features/driver/vehicle-schema';
import { supabase } from '@/services/supabase';
import { useSession } from '@/providers/SessionProvider';
import { useTheme } from '@/theme/provider';
import { componentSizes, radius, spacing } from '@/theme/tokens';
import type { Database } from '@/types/database';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';

type VehicleType = Database['public']['Tables']['vehicles']['Row']['vehicle_type'];
const vehicleTypes: VehicleType[] = ['berline', 'minibus', 'pick_up', 'camion'];
const yearKey = (id: string) => `mon-combi.vehicle-year.${id}`;
const fakeVehicleYears = new Map<string, string>();

const emptyForm: VehicleFormInput = {
  brand: '', model: '', color: '', plate: '', seats: '', year: String(new Date().getFullYear()),
  vehicle_type: 'berline', has_ac: false,
};

export default function DriverVehicleRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { user, fakeSession } = useSession();
  const client = useQueryClient();
  const vehicle = useDriverVehicle();
  const driver = useDriverProfile();
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [savedSimulated, setSavedSimulated] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [editing, setEditing] = useState(false);
  const [displayYear, setDisplayYear] = useState<string | null>(null);
  const ownerId = fakeSession?.profile.id ?? user?.id;
  const { control, handleSubmit, reset, formState: { errors, isDirty } } = useForm<VehicleFormInput, unknown, VehicleFormValues>({
    resolver: zodResolver(vehicleFormSchema),
    defaultValues: emptyForm,
  });
  useUpdateReloadBlocker('driver-vehicle-form', isDirty || busy || Boolean(photoPreview && photoPreview !== vehicle.data?.photo_url));

  useEffect(() => {
    let active = true;
    if (vehicle.isLoading || vehicle.isError) return;
    const initialize = async () => {
      let storedYear: string | null = null;
      if (fakeSession && ownerId) storedYear = fakeVehicleYears.get(ownerId) ?? null;
      else if (ownerId) {
        try {
          storedYear = await AsyncStorage.getItem(yearKey(ownerId));
        } catch (error) {
          console.error('Unable to load the locally stored vehicle year', error);
          setErrorKey('year_storage_error');
        }
      }
      if (!active) return;
      const current = vehicle.data;
      const year = storedYear ?? String(new Date().getFullYear());
      reset({
        brand: current?.brand ?? '',
        model: current?.model ?? '',
        color: current?.color ?? '',
        plate: current?.plate ?? '',
        seats: current ? String(current.seats) : '',
        year,
        vehicle_type: current?.vehicle_type ?? 'berline',
        has_ac: current?.has_ac ?? false,
      });
      setPhotoUrl(current?.photo_url ?? null);
      setPhotoPreview(current?.photo_url ?? null);
      setDisplayYear(storedYear);
      setEditing(!current);
    };
    void initialize();
    return () => { active = false; };
  }, [fakeSession, ownerId, reset, vehicle.data, vehicle.isError, vehicle.isLoading]);

  const choosePhoto = async () => {
    setErrorKey(null);
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      // DEV-BYPASS: remove before launch
      if (fakeSession) {
        setPhotoUrl(asset.uri);
        setPhotoPreview(asset.uri);
        return;
      }
      if (!user || !supabase) {
        setErrorKey('save_error');
        return;
      }
      const prepared = await prepareDriverUpload({
        uri: asset.uri, name: asset.fileName ?? 'vehicule.jpg', mimeType: asset.mimeType,
        size: asset.fileSize, file: asset.file,
      });
      const path = `${user.id}/vehicule-${Date.now()}.${prepared.extension}`;
      const { error } = await supabase.storage.from('vehicle-photos').upload(path, prepared.body, {
        contentType: prepared.contentType, upsert: false,
      });
      if (error) throw error;
      const url = supabase.storage.from('vehicle-photos').getPublicUrl(path).data.publicUrl;
      setPhotoUrl(url);
      setPhotoPreview(asset.uri);
    } catch (error) {
      setErrorKey(errorMessageKey(error));
    }
  };

  const save = async (form: VehicleFormValues) => {
    setErrorKey(null);
    setSavedSimulated(false);
    setSaveSuccess(false);
    if (!photoUrl) {
      setErrorKey('photo_required');
      return;
    }
    if (driver.data?.services.includes('cargo') && !['pick_up', 'camion'].includes(form.vehicle_type)) {
      setErrorKey('cargo_vehicle');
      return;
    }
    if (fakeSession) {
      setBusy(true);
      const values = {
        driver_id: fakeSession.profile.id,
        brand: form.brand,
        model: form.model,
        color: form.color,
        plate: form.plate.toUpperCase(),
        seats: form.seats,
        has_ac: form.has_ac,
        photo_url: photoUrl,
        vehicle_type: form.vehicle_type,
      };
      const simulatedVehicle = {
        ...(vehicle.data ?? {}),
        id: vehicle.data?.id ?? 'dev-demo-vehicle',
        ...values,
        created_at: vehicle.data?.created_at ?? new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      setSimulatedDriverVehicle(fakeSession.profile.id, simulatedVehicle);
      client.setQueryData(['driver-vehicle', fakeSession.profile.id], simulatedVehicle);
      fakeVehicleYears.set(fakeSession.profile.id, String(form.year));
      setDisplayYear(String(form.year));
      setSavedSimulated(true);
      setSaveSuccess(true);
      setBusy(false);
      setEditing(false);
      return;
    }
    if (!user || !supabase) {
      setErrorKey('save_error');
      return;
    }
    setBusy(true);
    const values = {
      brand: form.brand,
      model: form.model,
      color: form.color,
      plate: form.plate.toUpperCase(),
      seats: form.seats,
      has_ac: form.has_ac,
      photo_url: photoUrl,
      vehicle_type: form.vehicle_type,
    };
    try {
      await saveDriverVehicle(user.id, values, vehicle.data?.id);
    } catch (error) {
      console.error('Unable to save driver vehicle details', error);
      setBusy(false);
      setErrorKey('save_error');
      return;
    }
    setBusy(false);
    try {
      await AsyncStorage.setItem(yearKey(user.id), String(form.year));
      setDisplayYear(String(form.year));
    } catch (error) {
      console.error('Unable to save the locally stored vehicle year', error);
      setErrorKey('year_storage_error');
    }
    await client.invalidateQueries({ queryKey: ['driver-vehicle', user.id] });
    await client.invalidateQueries({ queryKey: ['driver-profile', user.id] });
    setEditing(false);
    setSaveSuccess(true);
  };

  if (vehicle.isLoading || driver.isLoading) return <Screen style={styles.screen}><ScreenHeader back title={t('driver.vehicle.title')} /><Skeleton height={componentSizes.vehiclePhoto}/><Skeleton height={spacing.x8 * 4}/></Screen>;
  if (vehicle.isError || driver.isError) return <Screen style={styles.screen}><ScreenHeader back title={t('driver.vehicle.title')} /><ErrorState title={t('driver.error')} onRetry={() => { void vehicle.refetch(); void driver.refetch(); }} /><OfflineBanner /></Screen>;

  const status = driver.data?.verification_status ?? 'non_soumis';
  const cancelEdit = () => {
    const current = vehicle.data;
    reset({
      brand: current?.brand ?? '',
      model: current?.model ?? '',
      color: current?.color ?? '',
      plate: current?.plate ?? '',
      seats: current ? String(current.seats) : '',
      year: displayYear ?? String(new Date().getFullYear()),
      vehicle_type: current?.vehicle_type ?? 'berline',
      has_ac: current?.has_ac ?? false,
    });
    setPhotoUrl(current?.photo_url ?? null);
    setPhotoPreview(current?.photo_url ?? null);
    setErrorKey(null);
    setSavedSimulated(false);
    setEditing(false);
  };

  return (
    <Screen style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader back title={t('driver.vehicle.title')} />
        {saveSuccess ? <Card style={{ backgroundColor: colors.blueTint }}><AppText style={{ color: colors.blue }}>{t('driver.vehicle.savedSuccess')}</AppText><Button variant="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/driver')}>{t('driver.vehicle.return')}</Button></Card> : null}
        {errorKey ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t(`driver.vehicle.errors.${errorKey}`)}</AppText> : null}
        {vehicle.data && !editing ? <>
          <Card style={styles.summaryCard}>
            {photoPreview
              ? <Image source={{ uri: photoPreview }} style={styles.photo} />
              : <Card style={styles.photoEmpty}><AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.vehicle.photoEmpty')}</AppText></Card>}
            <View style={styles.statusRow}>
              <AppText variant="section">{vehicle.data.brand} {vehicle.data.model}</AppText>
              <Badge tone={status === 'valide' ? 'success' : status === 'refuse' ? 'error' : 'warning'}>{t(`driver.verification.${status}`)}</Badge>
            </View>
            <DetailTable rows={[
              [t('driver.vehicle.color'), vehicle.data.color],
              [t('driver.vehicle.plate'), vehicle.data.plate],
              [t('driver.vehicle.year'), displayYear ?? t('driver.vehicle.yearUnavailable')],
              [t('driver.vehicle.seats'), String(vehicle.data.seats)],
              [t('driver.vehicle.type'), t(`driver.vehicle.types.${vehicle.data.vehicle_type}`)],
              [t('driver.vehicle.airConditioning'), t(vehicle.data.has_ac ? 'common.oui' : 'common.non')],
            ]} />
            <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.vehicle.yearLocalOnly')}</AppText>
            <Button onPress={() => { setSaveSuccess(false); setEditing(true); }}>{t('driver.vehicle.modify')}</Button>
          </Card>
          {savedSimulated ? <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.vehicle.simulated')}</AppText> : null}
        </> : <>
        {vehicle.data ? <Button variant="secondary" onPress={cancelEdit}>{t('common.annuler')}</Button> : <AppText variant="section">{t('driver.vehicle.addTitle')}</AppText>}
        {(['brand', 'model', 'color', 'plate'] as const).map((field) => (
          <Controller key={field} control={control} name={field} render={({ field: input, fieldState }) => (
            <TextField
              label={t(`driver.vehicle.${field}`)}
              value={input.value}
              onChangeText={input.onChange}
              onBlur={input.onBlur}
              error={fieldState.error ? t(`driver.vehicle.errors.${fieldState.error.message}`) : undefined}
              autoCapitalize={field === 'plate' ? 'characters' : 'words'}
            />
          )} />
        ))}
        <Controller control={control} name="year" render={({ field, fieldState }) => (
          <TextField
            label={t('driver.vehicle.year')}
            value={field.value}
            onChangeText={(value) => field.onChange(value.replace(/\D/g, '').slice(0, 4))}
            onBlur={field.onBlur}
            keyboardType="number-pad"
            error={fieldState.error ? t('driver.vehicle.errors.year') : undefined}
          />
        )} />
        <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.vehicle.yearLocalOnly')}</AppText>
        <Controller control={control} name="vehicle_type" render={({ field }) => (
          <>
            <AppText variant="label">{t('driver.vehicle.type')}</AppText>
            <View style={styles.chips}>{vehicleTypes.map((value) => (
              <Chip key={value} selected={field.value === value} onPress={() => field.onChange(value)}>{t(`driver.vehicle.types.${value}`)}</Chip>
            ))}</View>
          </>
        )} />
        <Controller control={control} name="seats" render={({ field, fieldState }) => (
          <TextField
            label={t('driver.vehicle.seats')}
            value={field.value}
            onChangeText={(value) => field.onChange(value.replace(/\D/g, ''))}
            onBlur={field.onBlur}
            keyboardType="number-pad"
            error={fieldState.error ? t('driver.vehicle.errors.seats') : undefined}
          />
        )} />
        <Controller control={control} name="has_ac" render={({ field }) => (
          <View style={styles.row}>
            <AppText variant="label">{t('driver.vehicle.airConditioning')}</AppText>
            <Switch accessibilityLabel={t('driver.vehicle.airConditioning')} value={field.value} onValueChange={field.onChange} trackColor={{ false: colors.chip, true: colors.orange }} thumbColor={colors.surface} />
          </View>
        )} />
        <AppText variant="label">{t('driver.vehicle.photo')}</AppText>
        {photoPreview
          ? <Image source={{ uri: photoPreview }} style={styles.photo} />
          : <Card style={styles.photoEmpty}><AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.vehicle.photoEmpty')}</AppText></Card>}
        <Button variant="secondary" onPress={() => void choosePhoto()}>{t(photoUrl ? 'driver.vehicle.replacePhoto' : 'driver.vehicle.addPhoto')}</Button>
        {errors.root?.message ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t(`driver.vehicle.errors.${errors.root.message}`)}</AppText> : null}
        {errorKey ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t(`driver.vehicle.errors.${errorKey}`)}</AppText> : null}
        {savedSimulated ? <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.vehicle.simulated')}</AppText> : null}
        {errorKey === 'save_error' || errorKey === 'upload_network_error' ? <OfflineBanner /> : null}
        <Button loading={busy} onPress={() => void handleSubmit(save)()}>{t('driver.vehicle.save')}</Button>
        </>}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4 },
  content: { gap: spacing.x3, paddingBottom: spacing.x8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.x2 },
  row: { minHeight: componentSizes.vehicleToggleRow, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  photo: { width: '100%', height: componentSizes.vehiclePhoto, borderRadius: radius.inner, resizeMode: 'cover' },
  photoEmpty: { height: componentSizes.vehiclePhotoEmpty, alignItems: 'center', justifyContent: 'center' },
  summaryCard: { gap: spacing.x4 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.x2 },
});
