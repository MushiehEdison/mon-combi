import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText, Button, Card, Chip, EmptyState, ErrorState, Screen, SectionTitle, Skeleton } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useDriverEarnings } from '@/features/payments/data';
import { formatDate, formatMoney, formatTime } from '@/utils/format';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';
import type { DriverEarning } from '@/types/database';

type Period = 'today' | 'week' | 'month';

export default function DriverPaymentsRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [period, setPeriod] = useState<Period>('month');
  const [expandedPayment, setExpandedPayment] = useState<string | null>(null);
  const query = useDriverEarnings(period);
  const labels: Record<Period, string> = {
    today: t('driver.trips.payments.today'),
    week: t('driver.trips.payments.week'),
    month: t('driver.trips.payments.month'),
  };

  if (query.isLoading) return <Screen style={styles.screen}><ScreenHeader title={t('driver.trips.payments.earningsTitle')} /><Skeleton height={110} /><Skeleton height={150} /></Screen>;
  if (query.isError || !query.data) return <Screen style={styles.screen}><ScreenHeader title={t('driver.trips.payments.earningsTitle')} /><ErrorState title={t('driver.trips.payments.loadError')} onRetry={() => void query.refetch()} /></Screen>;
  const { amount_due: amountDue, amount_paid: amountPaid, payments, payouts } = query.data;

  return <Screen style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content}>
      <ScreenHeader title={t('driver.trips.payments.earningsTitle')} />
      <View style={styles.summaryRow}>
        <Card style={styles.summaryCard}>
          <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.trips.payments.due')}</AppText>
          <AppText variant="title">{formatMoney(amountDue)}</AppText>
        </Card>
        <Card style={styles.summaryCard}>
          <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.trips.payments.paidOut')}</AppText>
          <AppText variant="title">{formatMoney(amountPaid)}</AppText>
        </Card>
      </View>
      <View style={styles.filters}>
        {(['today', 'week', 'month'] as const).map(value => <Chip key={value} selected={period === value} onPress={() => setPeriod(value)}>{labels[value]}</Chip>)}
      </View>
      <SectionTitle>{t('common.tabs.payments')}</SectionTitle>
      {payments.length ? payments.map((payment: DriverEarning) => {
        const expanded = expandedPayment === payment.payment_id;
        return <Card key={payment.payment_id}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <AppText variant="label">{payment.point_name} → {payment.destination_city}</AppText>
              <AppText variant="caption" style={{ color: colors.textMuted }}>{formatDate(payment.depart_at)} · {formatTime(payment.depart_at)}</AppText>
            </View>
            <Chip selected={payment.payout_status === 'verse'}>{t(payment.payout_status === 'verse' ? 'driver.trips.payments.paid' : 'driver.trips.payments.toPay')}</Chip>
          </View>
          <AppText>{t('driver.trips.payments.passenger', { name: payment.passenger_name })} · {t('requests.seatsCount', { count: payment.seats })}</AppText>
          <AppText>{t('driver.trips.payments.net', { amount: formatMoney(payment.net) })}</AppText>
          {expanded ? <>
            <AppText>{t('driver.trips.payments.gross', { amount: formatMoney(payment.gross) })}</AppText>
            <AppText>{t('driver.trips.payments.commission', { amount: formatMoney(payment.commission) })}</AppText>
            {payment.payout_reference ? <AppText variant="caption">{payment.payout_reference}</AppText> : null}
          </> : null}
          <Button variant="ghost" onPress={() => setExpandedPayment(expanded ? null : payment.payment_id)}>{t('driver.trips.payments.breakdown')}</Button>
        </Card>;
      }) : <EmptyState title={t('driver.trips.payments.empty')} description={labels[period]} />}
      <SectionTitle>{t('driver.trips.payments.payouts')}</SectionTitle>
      {payouts.length ? payouts.map(payout => <Card key={payout.id}>
        <View style={styles.row}>
          <AppText variant="label">{formatMoney(payout.amount)}</AppText>
          <AppText variant="caption" style={{ color: colors.textMuted }}>{t(payout.status === 'verse' ? 'driver.trips.payments.paid' : 'driver.trips.payments.toPay')}</AppText>
        </View>
        <AppText>{payout.method === 'mtn_momo' ? t('payment.mtn') : payout.method === 'orange_money' ? t('payment.orange') : payout.method === 'virement' ? t('payment.bankTransfer') : t('payment.cash')}</AppText>
        {payout.reference ? <AppText variant="caption">{payout.reference}</AppText> : null}
        {payout.paid_at ? <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.trips.payments.payoutDate', { date: formatDate(payout.paid_at) })}</AppText> : null}
      </Card>) : <AppText style={{ color: colors.textMuted }}>{t('driver.trips.payments.noPayouts')}</AppText>}
    </ScrollView>
  </Screen>;
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4 },
  content: { gap: spacing.x4, paddingBottom: spacing.x8 },
  summaryRow: { flexDirection: 'row', gap: spacing.x3 },
  summaryCard: { flex: 1 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.x2 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.x2 },
});
