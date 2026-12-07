import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AppText, Button, Card, Chip, ErrorState, Screen, SectionTitle, Skeleton, TextField } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { supabase } from '@/services/supabase';
import { usePaymentContext, usePassengerPaymentDetails } from '@/features/payments/data';
import { normalizeCameroonPhone } from '@/utils/phone';
import { formatDate, formatMoney, formatTime } from '@/utils/format';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';
import type { PaymentMethod, PaymentStatus } from '@/types/database';

type PaymentState = { status: PaymentStatus; createdAt: string; expiresAt: string; providerReference: string | null };
type PaymentInitiation = { paymentId: string; status: PaymentStatus; amount: number; instructions: string };

export default function PassengerPaymentRoute() {
  const { id: requestId } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const client = useQueryClient();
  const context = usePaymentContext(requestId);
  const details = usePassengerPaymentDetails(requestId);
  const [method, setMethod] = useState<PaymentMethod>('mtn_momo');
  const [phone, setPhone] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [dismissedPaymentId, setDismissedPaymentId] = useState<string | null>(null);
  const [instructions, setInstructions] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const [cancelled, setCancelled] = useState(false);
  const [now, setNow] = useState(0);

  const storedPayment = details.data;
  const activePaymentId = paymentId ?? (
    storedPayment && ['en_attente', 'paye'].includes(storedPayment.status) && storedPayment.payment_id !== dismissedPaymentId
      ? storedPayment.payment_id
      : null
  );
  const paymentState = useQuery({
    queryKey: ['payment-state', activePaymentId],
    enabled: Boolean(activePaymentId && supabase),
    refetchInterval: query => query.state.data?.status === 'en_attente' ? 5000 : false,
    queryFn: async (): Promise<PaymentState> => {
      if (!supabase || !activePaymentId || !requestId) throw new Error('supabase_configuration');
      const { data, error: invokeError } = await supabase.functions.invoke('payment-session', {
        body: { action: 'status', payment_id: activePaymentId },
      });
      if (invokeError || !data || typeof data.status !== 'string') throw invokeError ?? new Error('payment_status_unavailable');
      return data as PaymentState;
    },
  });

  useEffect(() => {
    if (!activePaymentId || paymentState.data?.status !== 'en_attente') return;
    const initial = setTimeout(() => setNow(Date.now()), 0);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearTimeout(initial); clearInterval(timer); };
  }, [activePaymentId, paymentState.data?.status]);

  useEffect(() => {
    if (!activePaymentId || !requestId || paymentState.data?.status !== 'en_attente' || instructions) return;
    let active = true;
    void supabase?.functions.invoke('payment-session', {
      body: { action: 'instructions', payment_id: activePaymentId, request_id: requestId },
    }).then(({ data, error: invokeError }) => {
      if (active && !invokeError && typeof data?.instructions === 'string') setInstructions(data.instructions);
      else if (active) setInstructions(t('payment.instructionsOffline'));
    }).catch(instructionError => {
      console.error('Les instructions du paiement ne sont pas disponibles.', instructionError);
      if (active) setInstructions(t('payment.instructionsOffline'));
    });
    return () => { active = false; };
  }, [activePaymentId, requestId, paymentState.data?.status, instructions, t]);

  useEffect(() => {
    if (paymentState.data?.status !== 'paye') return;
    void client.invalidateQueries({ queryKey: ['passenger-active-request'] });
    void client.invalidateQueries({ queryKey: ['passenger-payment-details', requestId] });
    router.replace('/passenger/point');
  }, [client, paymentState.data?.status, requestId]);

  useEffect(() => {
    if (paymentState.data?.status === 'echoue' || paymentState.data?.status === 'rembourse') {
      void client.invalidateQueries({ queryKey: ['passenger-payment-details', requestId] });
    }
  }, [client, paymentState.data?.status, requestId]);

  const phoneError = useMemo(() => phone.length > 0 && !normalizeCameroonPhone(phone), [phone]);
  const remaining = paymentState.data?.expiresAt
    ? Math.max(0, Math.ceil((new Date(paymentState.data.expiresAt).getTime() - now) / 1000))
    : 0;
  const remainingText = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;

  const initiatePayment = async () => {
    if (!supabase || !requestId || !context.data?.payment_eligible) return;
    const normalizedPhone = normalizeCameroonPhone(phone);
    if (!normalizedPhone) { setErrorKey('payment.phoneError'); return; }
    setBusy(true);
    setErrorKey('');
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('payment-session', {
        body: { action: 'initiate', request_id: requestId, method, phone: normalizedPhone },
      });
      if (invokeError || !data?.paymentId || typeof data.instructions !== 'string') throw invokeError ?? new Error('payment_start_failed');
      const initiated = data as PaymentInitiation;
      setPaymentId(initiated.paymentId);
      setDismissedPaymentId(null);
      setInstructions(initiated.instructions);
      setConfirming(false);
      await client.invalidateQueries({ queryKey: ['passenger-payment-details', requestId] });
    } catch (caught) {
      console.error('Le paiement n’a pas pu être démarré.', caught);
      setErrorKey('payment.startError');
    } finally {
      setBusy(false);
    }
  };

  const retryPayment = async () => {
    await details.refetch();
    setPaymentId(null);
    setDismissedPaymentId(null);
    setInstructions('');
    setConfirming(false);
  };

  const cancelPayment = async () => {
    if (!supabase || !activePaymentId) return;
    setBusy(true);
    setErrorKey('');
    setCancelled(false);
    const { error: cancelError } = await supabase.rpc('cancel_pending_payment', { p_payment_id: activePaymentId });
    setBusy(false);
    if (cancelError) { setErrorKey('payment.cancelError'); return; }
    setPaymentId(null);
    setDismissedPaymentId(activePaymentId);
    setInstructions('');
    setCancelled(true);
    await client.invalidateQueries({ queryKey: ['passenger-payment-details', requestId] });
  };

  if (context.isLoading) return <Screen style={styles.screen}><ScreenHeader title={t('payment.title')} /><Skeleton height={180} /><Skeleton height={120} /></Screen>;
  if (context.isError || !context.data) return <Screen style={styles.screen}><ScreenHeader title={t('payment.title')} /><ErrorState title={t('payment.loadError')} onRetry={() => void context.refetch()} /></Screen>;
  const trip = context.data;
  const status = paymentState.data?.status ?? details.data?.status;
  const isPending = Boolean(activePaymentId && status === 'en_attente');
  const failed = status === 'echoue';
  const refunded = status === 'rembourse';

  return <Screen style={styles.screen}>
    <ScreenHeader title={t('payment.title')} />
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Card>
        <SectionTitle>{t('payment.summary')}</SectionTitle>
        <AppText>{t('requests.route', { from: trip.origin_city, to: trip.destination_city })}</AppText>
        <AppText>{t('requests.pointLine', { point: trip.origin_point, landmark: trip.destination_label ?? '' })}</AppText>
        <AppText>{formatDate(trip.depart_at)} · {formatTime(trip.depart_at)}</AppText>
        <AppText>{t('requests.seatsCount', { count: trip.seats })}</AppText>
        <AppText variant="title">{t('payment.amount')}: {formatMoney(trip.amount)}</AppText>
      </Card>

      {refunded ? <Card><AppText accessibilityRole="alert">{t('payment.refunded')}</AppText></Card> : null}
      {cancelled ? <AppText>{t('payment.cancelled')}</AppText> : null}
      {failed ? <Card><AppText accessibilityRole="alert">{t('payment.failed')}</AppText><Button onPress={() => void retryPayment()}>{t('payment.retry')}</Button></Card> : null}
      {isPending ? (
        <Card>
          <SectionTitle>{t('payment.waiting')}</SectionTitle>
          <AppText>{t('payment.expiresIn', { time: remainingText })}</AppText>
          {instructions ? <AppText>{instructions}</AppText> : <AppText>{t('payment.instructionsLoading')}</AppText>}
          {paymentState.isError ? <><AppText accessibilityRole="alert" style={{ color: colors.error }}>{t('payment.statusError')}</AppText><Button variant="secondary" onPress={() => void paymentState.refetch()}>{t('common.réessayer')}</Button></> : null}
          <Button variant="secondary" loading={busy} onPress={() => void cancelPayment()}>{t('payment.cancel')}</Button>
        </Card>
      ) : null}

      {!activePaymentId && !refunded && trip.payment_eligible ? (
        <Card>
          {!confirming ? <>
            <SectionTitle>{t('payment.method')}</SectionTitle>
            <View style={styles.row}>
              <Chip selected={method === 'mtn_momo'} onPress={() => setMethod('mtn_momo')}>{t('payment.mtn')}</Chip>
              <Chip selected={method === 'orange_money'} onPress={() => setMethod('orange_money')}>{t('payment.orange')}</Chip>
            </View>
            <TextField label={t('payment.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder={t('payment.phoneHint')} error={phoneError ? t('payment.phoneError') : undefined} />
            <Button disabled={!normalizeCameroonPhone(phone)} onPress={() => { setErrorKey(''); setConfirming(true); }}>{t('payment.continue')}</Button>
          </> : <>
            <SectionTitle>{t('payment.confirmTitle')}</SectionTitle>
            <AppText>{t('payment.confirmBody')}</AppText>
            <AppText variant="label">{t('payment.amount')}: {formatMoney(trip.amount)}</AppText>
            <AppText>{method === 'mtn_momo' ? t('payment.mtn') : t('payment.orange')} · {normalizeCameroonPhone(phone)}</AppText>
            <Button loading={busy} onPress={() => void initiatePayment()}>{t('payment.confirmAction')}</Button>
            <Button variant="ghost" onPress={() => setConfirming(false)}>{t('common.annuler')}</Button>
          </>}
        </Card>
      ) : null}
      {!trip.payment_eligible && !activePaymentId && !['paye', 'rembourse'].includes(status ?? '') ? <AppText style={{ color: colors.textMuted }}>{t('payment.notAvailable')}</AppText> : null}
      {errorKey ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t(errorKey)}</AppText> : null}
      <Button variant="ghost" onPress={() => router.back()}>{t('common.retour')}</Button>
    </ScrollView>
  </Screen>;
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4, gap: spacing.x3 },
  content: { gap: spacing.x4, paddingBottom: spacing.x8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.x2 },
});
