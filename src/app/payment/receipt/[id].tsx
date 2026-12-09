import { useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, Share, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import * as Sharing from 'expo-sharing';
import ViewShot, { type ViewShotRef } from 'react-native-view-shot';
import { AppText, Button, Card, ErrorState, Screen, SectionTitle, Skeleton } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { getCachedPaymentDetailsById, usePassengerPaymentDetails } from '@/features/payments/data';
import { supabase } from '@/services/supabase';
import { formatDate, formatMoney } from '@/utils/format';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';
import type { PassengerPaymentDetails } from '@/types/database';
// DEV-BYPASS: remove before launch
import { getDemoPayment } from '@/dev/auth-bypass';
import { useSession } from '@/providers/SessionProvider';

type Receipt = Omit<PassengerPaymentDetails, 'boarding_code' | 'payer_phone'>;

export default function PaymentReceiptRoute() {
  const { id: paymentId, requestId } = useLocalSearchParams<{ id: string; requestId?: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  // DEV-BYPASS: remove before launch
  const { fakeSession } = useSession();
  const viewRef = useRef<ViewShotRef>(null);
  const [shareError, setShareError] = useState(false);
  const cached = usePassengerPaymentDetails(requestId, Boolean(requestId));
  const query = useQuery({
    queryKey: ['payment-receipt', paymentId],
    enabled: Boolean(paymentId && (fakeSession || supabase)),
    queryFn: async ({ signal }): Promise<Receipt | null> => {
      // DEV-BYPASS: remove before launch
      if (fakeSession) {
        const payment = getDemoPayment();
        return payment.payment_id === paymentId && payment.status === 'paye' ? payment : null;
      }
      if (!supabase || !paymentId) throw new Error('supabase_configuration');
      const { data, error } = await supabase.rpc('get_my_payment_receipt', { p_payment_id: paymentId }).abortSignal(signal);
      if (error) {
        const fallback = await getCachedPaymentDetailsById(paymentId) ?? cached.data;
        if (fallback?.payment_id === paymentId && fallback.status === 'paye') return fallback;
        throw error;
      }
      return data?.[0] ?? null;
    },
  });
  const receipt = query.data;
  const paymentMethod = useMemo(() => receipt?.method === 'mtn_momo' ? t('payment.mtn') : t('payment.orange'), [receipt?.method, t]);
  const reference = receipt?.provider_reference ?? receipt?.payment_id.slice(0, 8).toUpperCase();
  const receiptMessage = receipt ? [
    t('payment.receiptTitle'),
    t('payment.receiptReference', { reference }),
    t('payment.receiptDate', { date: formatDate(receipt.paid_at ?? receipt.created_at) }),
    t('payment.receiptRoute', { from: receipt.origin_city, to: receipt.destination_city }),
    t('payment.receiptPoint', { point: receipt.origin_point }),
    t('payment.receiptSeats', { count: receipt.seats }),
    t('payment.receiptAmount', { amount: formatMoney(receipt.amount) }),
    t('payment.receiptMethod', { method: paymentMethod }),
  ].join('\n') : '';

  const shareText = async () => {
    if (!receipt) return;
    setShareError(false);
    try { await Share.share({ message: receiptMessage, title: t('payment.receiptTitle') }); }
    catch (error) { console.error('Le reçu n’a pas pu être partagé.', error); setShareError(true); }
  };
  const shareImage = async () => {
    if (!receipt || !viewRef.current) return;
    setShareError(false);
    try {
      if (Platform.OS === 'web' || !await Sharing.isAvailableAsync()) {
        setShareError(true);
        return;
      }
      const uri = await viewRef.current.capture();
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: t('payment.receiptTitle') });
    } catch (error) {
      console.error('L’image du reçu n’a pas pu être partagée.', error);
      setShareError(true);
    }
  };

  if (query.isLoading) return <Screen style={styles.screen}><ScreenHeader back title={t('payment.receiptTitle')} /><Skeleton height={240} /></Screen>;
  if (query.isError || !receipt) return <Screen style={styles.screen}><ScreenHeader back title={t('payment.receiptTitle')} /><ErrorState title={t('payment.loadError')} onRetry={() => void query.refetch()} /></Screen>;

  return <Screen style={styles.screen}>
    <ScreenHeader back title={t('payment.receiptTitle')} />
    <ScrollView contentContainerStyle={styles.content}>
      <ViewShot ref={viewRef} options={{ format: 'png', quality: 0.95 }} style={styles.capture}>
        <Card style={[styles.receiptCard, { backgroundColor: colors.surface, shadowOpacity: 0 }]}>
          <SectionTitle>{t('payment.receiptTitle')}</SectionTitle>
          <AppText>{t('payment.receiptReference', { reference })}</AppText>
          <AppText>{t('payment.receiptDate', { date: formatDate(receipt.paid_at ?? receipt.created_at) })}</AppText>
          <AppText>{t('payment.receiptRoute', { from: receipt.origin_city, to: receipt.destination_city })}</AppText>
          <AppText>{t('payment.receiptPoint', { point: receipt.origin_point })}</AppText>
          <AppText>{t('payment.receiptSeats', { count: receipt.seats })}</AppText>
          <AppText variant="label">{t('payment.receiptAmount', { amount: formatMoney(receipt.amount) })}</AppText>
          <AppText>{t('payment.receiptMethod', { method: paymentMethod })}</AppText>
        </Card>
      </ViewShot>
      {shareError ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t('payment.shareError')}</AppText> : null}
      <Button onPress={() => void shareText()}>{t('payment.shareText')}</Button>
      {Platform.OS !== 'web' ? <Button variant="secondary" onPress={() => void shareImage()}>{t('payment.shareImage')}</Button> : null}
      <Button variant="ghost" onPress={() => router.back()}>{t('common.retour')}</Button>
    </ScrollView>
  </Screen>;
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4, gap: spacing.x3 },
  content: { gap: spacing.x4, paddingBottom: spacing.x8 },
  capture: { alignSelf: 'stretch' },
  receiptCard: { borderWidth: 0, borderRadius: 0, elevation: 0 },
});
