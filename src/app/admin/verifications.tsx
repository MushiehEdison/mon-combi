import { useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AppText, Badge, Button, Card, ErrorState, Screen, Skeleton, TextField } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useSession } from '@/providers/SessionProvider';
import { supabase } from '@/services/supabase';
import { useTheme } from '@/theme/provider';
import { componentSizes, radius, spacing } from '@/theme/tokens';
import type { Database } from '@/types/database';

type VerificationRow = Database['public']['Tables']['driver_profiles']['Row'];
type DocumentRow = Database['public']['Tables']['documents']['Row'] & { previewUrl: string };

export default function AdminVerificationsRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { profile } = useSession();
  const client = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const pending = useQuery({
    queryKey: ['admin-driver-verifications'],
    enabled: Boolean(profile?.is_admin && supabase),
    queryFn: async () => {
      if (!supabase) throw new Error('supabase_configuration');
      const { data: drivers, error: driversError } = await supabase.from('driver_profiles')
        .select('*')
        .eq('verification_status', 'en_verification')
        .order('updated_at', { ascending: true });
      if (driversError) throw driversError;
      const ids = (drivers ?? []).map((driver) => driver.user_id);
      if (!ids.length) return [] as { driver: VerificationRow; name: string | null; phone: string | null }[];
      const { data: profiles, error: profilesError } = await supabase.from('profiles')
        .select('id,full_name,phone')
        .in('id', ids);
      if (profilesError) throw profilesError;
      return (drivers ?? []).map((driver) => {
        const account = profiles?.find((item) => item.id === driver.user_id);
        return { driver, name: account?.full_name ?? null, phone: account?.phone ?? null };
      });
    },
  });

  const detail = useQuery({
    queryKey: ['admin-driver-verification-detail', selectedId],
    enabled: Boolean(profile?.is_admin && selectedId && supabase),
    queryFn: async () => {
      const database = supabase;
      if (!database || !selectedId) throw new Error('driver_required');
      const [profileResult, vehicleResult, documentsResult] = await Promise.all([
        database.from('profiles').select('full_name,phone').eq('id', selectedId).maybeSingle(),
        database.from('vehicles').select('*').eq('driver_id', selectedId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
        database.from('documents').select('*').eq('driver_id', selectedId).order('created_at', { ascending: false }),
      ]);
      if (profileResult.error) throw profileResult.error;
      if (vehicleResult.error) throw vehicleResult.error;
      if (documentsResult.error) throw documentsResult.error;

      const docs: DocumentRow[] = await Promise.all((documentsResult.data ?? []).map(async (document) => {
        const { data, error: signedUrlError } = await database.storage.from('driver-documents')
          .createSignedUrl(document.storage_path, 300);
        if (signedUrlError) throw signedUrlError;
        if (!data?.signedUrl) throw new Error('document_preview_unavailable');
        return { ...document, previewUrl: data.signedUrl };
      }));

      let vehiclePhotoUrl: string | null = null;
      const publicUrl = vehicleResult.data?.photo_url;
      const storageMarker = '/storage/v1/object/public/vehicle-photos/';
      const storagePath = publicUrl?.includes(storageMarker)
        ? decodeURIComponent(publicUrl.split(storageMarker)[1]?.split('?')[0] ?? '')
        : '';
      if (storagePath) {
        const { data, error: signedUrlError } = await database.storage.from('vehicle-photos').createSignedUrl(storagePath, 300);
        if (signedUrlError) throw signedUrlError;
        vehiclePhotoUrl = data?.signedUrl ?? null;
      }

      return {
        profile: profileResult.data,
        vehicle: vehicleResult.data,
        vehiclePhotoUrl,
        documents: docs,
      };
    },
  });

  const decide = async (decision: 'valide' | 'refuse') => {
    if (!selectedId) return;
    if (decision === 'refuse' && !reason.trim()) {
      setError(t('admin.verification.reasonRequired'));
      return;
    }
    if (!supabase) {
      setError(t('admin.verification.reviewError'));
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { error: reviewError } = await supabase.rpc('review_driver_verification', {
        p_driver_id: selectedId,
        p_decision: decision,
        p_reason: decision === 'refuse' ? reason.trim() : null,
      });
      if (reviewError) throw reviewError;
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-driver-verifications'] }),
        client.invalidateQueries({ queryKey: ['driver-profile', selectedId] }),
        client.invalidateQueries({ queryKey: ['driver-documents', selectedId] }),
      ]);
      setSelectedId(null);
      setReason('');
      setMessage(t('admin.verification.reviewed'));
    } catch (caught) {
      console.error('Unable to review driver verification', caught);
      setError(t('admin.verification.reviewError'));
    } finally {
      setBusy(false);
    }
  };

  if (!profile?.is_admin) {
    return <Screen style={styles.screen}><ScreenHeader back title={t('admin.verification.title')} /><AppText>{t('admin.verification.notAllowed')}</AppText></Screen>;
  }
  if (pending.isLoading) {
    return <Screen style={styles.screen}><ScreenHeader back title={t('admin.verification.title')} /><Skeleton height={spacing.x8 * 3} /><Skeleton height={spacing.x8 * 3} /></Screen>;
  }
  if (pending.isError) {
    return <Screen style={styles.screen}><ScreenHeader back title={t('admin.verification.title')} /><ErrorState title={t('admin.verification.reviewError')} onRetry={() => void pending.refetch()} /></Screen>;
  }

  const selectedDriver = pending.data?.find((item) => item.driver.user_id === selectedId);
  const vehiclePhotoUrl = detail.data?.vehiclePhotoUrl;

  return (
    <Screen style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader back title={t('admin.verification.title')} />
        {message ? <AppText accessibilityRole="status" style={{ color: colors.success }}>{message}</AppText> : null}
        {!selectedId ? <>
          {pending.data?.length ? pending.data.map((item) => (
            <Pressable key={item.driver.user_id} accessibilityRole="button" onPress={() => { setSelectedId(item.driver.user_id); setError(''); }}>
              <Card style={styles.driverCard}>
                <View style={styles.driverText}>
                  <AppText variant="label">{item.name || t('admin.verification.driver')}</AppText>
                  {item.phone ? <AppText variant="caption" style={{ color: colors.textMuted }}>{item.phone}</AppText> : null}
                </View>
                <Badge tone="warning">{t('driver.verification.en_verification')}</Badge>
              </Card>
            </Pressable>
          )) : <Card><AppText>{t('admin.verification.empty')}</AppText></Card>}
        </> : <>
          <Button variant="ghost" onPress={() => { setSelectedId(null); setError(''); }}>{t('common.retour')}</Button>
          {detail.isLoading ? <><Skeleton height={spacing.x8 * 4} /><Skeleton height={spacing.x8 * 4} /></> : detail.isError || !detail.data
            ? <ErrorState title={t('admin.verification.reviewError')} onRetry={() => void detail.refetch()} />
            : <>
              <Card style={styles.detailCard}>
                <AppText variant="section">{t('admin.verification.driver')}: {detail.data.profile?.full_name ?? selectedDriver?.name ?? ''}</AppText>
                {detail.data.profile?.phone ? <AppText>{detail.data.profile.phone}</AppText> : null}
                <AppText variant="label">{t('admin.verification.vehicle')}</AppText>
                {detail.data.vehicle ? <>
                  <AppText>{`${detail.data.vehicle.brand} ${detail.data.vehicle.model} · ${detail.data.vehicle.color} · ${detail.data.vehicle.plate}`}</AppText>
                  <AppText variant="caption">{`${t('admin.verification.year')}: ${detail.data.vehicle.year ?? '—'} · ${detail.data.vehicle.seats}`}</AppText>
                  {vehiclePhotoUrl ? <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(vehiclePhotoUrl)}>
                    <Image source={{ uri: vehiclePhotoUrl }} style={styles.vehiclePhoto} />
                  </Pressable> : <AppText variant="caption">{t('driver.vehicle.photoEmpty')}</AppText>}
                </> : <AppText>{t('driver.profile.vehicleMissing')}</AppText>}
              </Card>
              <Card style={styles.detailCard}>
                <AppText variant="section">{t('admin.verification.documents')}</AppText>
                {detail.data.documents.map((document) => {
                  const status = document.status === 'valide' ? 'valid' : document.status === 'refuse' ? 'rejected' : 'pending';
                  return <View key={document.id} style={styles.documentRow}>
                    <View style={styles.driverText}>
                      <AppText variant="label">{t(`driver.documents.types.${document.doc_type}`)}</AppText>
                      <Badge tone={status === 'valid' ? 'success' : status === 'rejected' ? 'error' : 'warning'}>{t(`driver.documents.status.${status}`)}</Badge>
                      {document.rejection_reason ? <AppText variant="caption" style={{ color: colors.error }}>{document.rejection_reason}</AppText> : null}
                    </View>
                    {!document.storage_path.toLowerCase().endsWith('.pdf')
                      ? <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(document.previewUrl)}>
                          <Image source={{ uri: document.previewUrl }} style={styles.documentPreview} />
                        </Pressable>
                      : null}
                    <Button compact variant="secondary" onPress={() => void Linking.openURL(document.previewUrl)}>{t('admin.verification.openDocument')}</Button>
                  </View>;
                })}
              </Card>
              <TextField label={t('admin.verification.reason')} value={reason} onChangeText={setReason} multiline />
              {error ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{error}</AppText> : null}
              <Button loading={busy} disabled={busy} onPress={() => void decide('valide')}>{t('admin.verification.approve')}</Button>
              <Button variant="danger" loading={busy} disabled={busy} onPress={() => void decide('refuse')}>{t('admin.verification.reject')}</Button>
            </>}
        </>}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4 },
  content: { gap: spacing.x3, paddingBottom: spacing.x8 },
  driverCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.x3 },
  driverText: { flex: 1, gap: spacing.x1 },
  detailCard: { gap: spacing.x3 },
  vehiclePhoto: { width: '100%', height: componentSizes.vehiclePhoto, borderRadius: radius.inner, resizeMode: 'cover' },
  documentRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.x2, paddingVertical: spacing.x2 },
  documentPreview: { width: 56, height: 56, borderRadius: radius.inner, resizeMode: 'cover' },
});
