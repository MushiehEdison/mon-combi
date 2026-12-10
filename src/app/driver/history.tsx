import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AppText, Badge, Card, EmptyState, ErrorState, OfflineBanner, Screen, SectionTitle, Skeleton } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useDriverTrips } from '@/features/driver/data';
import { DetailTable, RouteBlock, UnderlineTabs } from '@/components/ui-kit';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';
import { formatDate, formatTime, getDoualaDay } from '@/utils/format';
import { useSession } from '@/providers/SessionProvider';
import { supabase } from '@/services/supabase';
import { getDemoDriverReviews } from '@/dev/auth-bypass';
import type { Database } from '@/types/database';

type Filter = 'all' | 'today' | 'yesterday' | 'week' | 'month';
type HistoryTab = 'trips' | 'reviews';
type DriverReview = Database['public']['Functions']['get_driver_reviews']['Returns'][number];

export default function DriverHistoryRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { user, fakeSession } = useSession();
  const trips = useDriverTrips(true);
  const [tab, setTab] = useState<HistoryTab>('trips');
  const clock = useQuery({ queryKey: ['driver-history-clock'], queryFn: () => Date.now(), staleTime: 60_000 });
  const reviews = useQuery({
    queryKey: ['driver-reviews', user?.id ?? fakeSession?.profile.id],
    enabled: Boolean(fakeSession || (user && supabase)),
    queryFn: async ({ signal }): Promise<DriverReview[]> => {
      if (fakeSession) return getDemoDriverReviews();
      if (!supabase) throw new Error('supabase_configuration');
      const { data, error } = await supabase.rpc('get_driver_reviews').abortSignal(signal);
      if (error) throw error;
      return data ?? [];
    },
  });
  const [filter, setFilter] = useState<Filter>('all');
  const now = clock.data ?? 0;
  const today = clock.data ? getDoualaDay(0, new Date(clock.data)).key : '';
  const yesterday = today ? getDoualaDay(-1, new Date(`${today}T12:00:00+01:00`)).key : '';
  const month = today.slice(0, 7);
  const rows = useMemo(() => (trips.data ?? []).filter((trip) => {
    const day = getDoualaDay(0, new Date(trip.depart_at)).key;
    if (filter === 'today') return day === today;
    if (filter === 'yesterday') return day === yesterday;
    if (filter === 'week') return new Date(trip.depart_at).getTime() >= now - 7 * 86400000;
    if (filter === 'month') return day.startsWith(month);
    return true;
  }), [trips.data, filter, today, yesterday, month, now]);
  const todaysTrips = (trips.data ?? []).filter((trip) => getDoualaDay(0, new Date(trip.depart_at)).key === today);
  const todaysPassengers = todaysTrips.reduce((total, trip) => total + trip.passenger_count, 0);

  if (tab === 'reviews') return <ReviewsView reviews={reviews.data ?? []} isLoading={reviews.isLoading} isError={reviews.isError} onRetry={() => void reviews.refetch()} tab={tab} onTabChange={setTab} />;
  if (trips.isLoading) return <Screen style={styles.screen}><ScreenHeader title={t('common.tabs.history')} /><Skeleton height={100} /><Skeleton height={100} /></Screen>;
  if (trips.isError) return <Screen style={styles.screen}><ScreenHeader title={t('common.tabs.history')} /><ErrorState title={t('driver.trips.actionError')} onRetry={() => void trips.refetch()} /><OfflineBanner /></Screen>;

  return (
    <Screen style={styles.screen}>
      {trips.offline ? <OfflineBanner /> : null}
      <FlatList
        data={rows}
        keyExtractor={(trip) => trip.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <>
            <ScreenHeader title={t('common.tabs.history')} />
            <UnderlineTabs value={tab} onChange={setTab} options={[
              { key: 'trips', label: t('driver.trips.historyTabs.trips') },
              { key: 'reviews', label: t('driver.trips.historyTabs.reviews') },
            ]} />
            <Card>
              <SectionTitle>{t('driver.trips.summary')}</SectionTitle>
              <DetailTable rows={[
                [t('driver.trips.today'), t('driver.trips.tripCount', { count: todaysTrips.length })],
                [t('driver.trips.passengerCountLabel'), t('driver.trips.passengerCount', { count: todaysPassengers })],
              ]} />
            </Card>
            <UnderlineTabs value={filter} onChange={setFilter} options={(['all', 'today', 'yesterday', 'week', 'month'] as Filter[]).map((value) => ({ key: value, label: t(`driver.trips.historyFilters.${value}`) }))} />
          </>
        }
        ListEmptyComponent={<EmptyState title={t('driver.trips.noHistory')} description={t('driver.trips.noRequests')} />}
        renderItem={({ item: trip }) => (
          <Card accessibilityLabel={`${trip.point_name}, ${trip.destination_city}`}>
            <View style={styles.row}>
              <AppText variant="label" style={{ color: colors.textMuted }}>{formatDate(trip.depart_at)} · {formatTime(trip.depart_at)}</AppText>
              <Badge tone={trip.status === 'annule' ? 'error' : trip.status === 'ouvert' ? 'warning' : 'success'}>
                {t(`driver.trips.status.${trip.status}`)}
              </Badge>
            </View>
            <RouteBlock pickupLabel={trip.city} pickup={trip.point_name} destinationLabel={trip.destination_city} destination={`${trip.city} → ${trip.destination_city}`} />
            <DetailTable rows={[[t('requests.detailSeats'), t('driver.trips.passengerCount', { count: trip.passenger_count })]]} />
            <Pressable accessibilityRole="link" onPress={() => router.push(`/driver/trip/${trip.id}` as Href)} style={styles.detail}>
              <AppText variant="label" style={{ color: colors.orangeText }}>{t('driver.trips.detail')}</AppText>
            </Pressable>
          </Card>
        )}
      />
    </Screen>
  );
}

function ReviewsView({ reviews, isLoading, isError, onRetry, tab, onTabChange }: {
  reviews: DriverReview[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  tab: HistoryTab;
  onTabChange: (value: HistoryTab) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const summary = reviews[0];
  return <Screen style={styles.screen}>
    <ScreenHeader title={t('common.tabs.history')} />
    <UnderlineTabs value={tab} onChange={onTabChange} options={[
      { key: 'trips', label: t('driver.trips.historyTabs.trips') },
      { key: 'reviews', label: t('driver.trips.historyTabs.reviews') },
    ]} />
    {isLoading ? <><Skeleton height={120} /><Skeleton height={100} /></> : null}
    {isError ? <ErrorState title={t('reviews.loadError')} onRetry={onRetry} /> : null}
    {!isLoading && !isError ? <ScrollView contentContainerStyle={styles.content}>
      <Card style={styles.reviewSummary}>
        <SectionTitle>{t('reviews.summary')}</SectionTitle>
        <AppText variant="title">{summary ? Number(summary.average_rating).toFixed(1) : '0.0'} ★</AppText>
        <AppText variant="caption" style={{ color: colors.textMuted }}>{t('reviews.count', { count: summary?.review_count ?? 0 })}</AppText>
        {[5, 4, 3, 2, 1].map(star => {
          const count = reviews.find(review => review.stars === star)?.star_count ?? 0;
          const total = summary?.review_count ?? 0;
          return <View key={star} style={styles.distributionRow}>
            <AppText variant="caption" style={{ width: 38 }}>{t('ratings.starLabel', { count: star })}</AppText>
            <View style={[styles.distributionTrack, { backgroundColor: colors.chip }]}>
              <View style={[styles.distributionFill, { width: `${total ? count / total * 100 : 0}%`, backgroundColor: colors.orange }]} />
            </View>
            <AppText variant="caption" style={{ width: 24, textAlign: 'right' }}>{count}</AppText>
          </View>;
        })}
      </Card>
      {reviews.length ? reviews.map(review => (
        <Card key={review.review_id} style={styles.reviewCard}>
          <View style={styles.row}>
            <AppText variant="label">{review.passenger_first_name}{review.passenger_last_initial ? ` ${review.passenger_last_initial}.` : ''}</AppText>
            <AppText variant="caption" style={{ color: colors.textMuted }}>{formatDate(review.created_at)}</AppText>
          </View>
          <AppText variant="label" style={{ color: colors.warning }}>{'★'.repeat(review.stars)}{'☆'.repeat(5 - review.stars)}</AppText>
          {review.tags.length ? <AppText variant="caption">{review.tags.map(tag => t(`ratings.tags.${tag}`)).join(' · ')}</AppText> : null}
          {review.comment ? <AppText>{review.comment}</AppText> : null}
        </Card>
      )) : !isLoading && !isError ? <EmptyState title={t('reviews.empty')} description={t('reviews.emptyBody')} /> : null}
    </ScrollView> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: spacing.x4 },
  content: { gap: spacing.x4, paddingBottom: spacing.x8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.x2 },
  detail: { minHeight: 48, justifyContent: 'center' },
  reviewSummary: { gap: spacing.x2 },
  distributionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.x2 },
  distributionTrack: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  distributionFill: { height: '100%', borderRadius: 4 },
  reviewCard: { gap: spacing.x2 },
});
