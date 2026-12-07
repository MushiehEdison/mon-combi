import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AppText, Badge, Card, Chip, EmptyState, ErrorState, OfflineBanner, Screen, SectionTitle, Skeleton } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useDriverTrips } from '@/features/driver/data';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';
import { formatDate, formatTime, getDoualaDay } from '@/utils/format';

type Filter = 'all' | 'today' | 'yesterday' | 'week' | 'month';

export default function DriverHistoryRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const trips = useDriverTrips(true);
  const clock = useQuery({ queryKey: ['driver-history-clock'], queryFn: () => Date.now(), staleTime: 60_000 });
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
            <SectionTitle>{t('common.tabs.history')}</SectionTitle>
            <View style={styles.row}>
              {(['all', 'today', 'yesterday', 'week', 'month'] as Filter[]).map((value) => (
                <Chip key={value} selected={filter === value} onPress={() => setFilter(value)}>{t(`driver.trips.historyFilters.${value}`)}</Chip>
              ))}
            </View>
          </>
        }
        ListEmptyComponent={<EmptyState title={t('driver.trips.noHistory')} description={t('driver.trips.noRequests')} />}
        renderItem={({ item: trip }) => (
          <Card accessibilityLabel={`${trip.point_name}, ${trip.destination_city}`}>
            <View style={styles.row}>
              <AppText variant="label">{trip.point_name} · {trip.city} → {trip.destination_city}</AppText>
              <Badge tone={trip.status === 'annule' ? 'error' : trip.status === 'ouvert' ? 'warning' : 'success'}>
                {t(`driver.trips.status.${trip.status}`)}
              </Badge>
            </View>
            <AppText variant="caption" style={{ color: colors.textMuted }}>{formatDate(trip.depart_at)} · {formatTime(trip.depart_at)}</AppText>
            <AppText variant="caption">{t('driver.trips.passengerCount', { count: trip.passenger_count })}</AppText>
            <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.trips.earningsLater')}</AppText>
            <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.trips.ratingsLater')}</AppText>
            <Pressable accessibilityRole="link" onPress={() => router.push(`/driver/trip/${trip.id}` as Href)} style={styles.detail}>
              <AppText style={{ color: colors.blue }}>{t('driver.trips.detail')}</AppText>
            </Pressable>
          </Card>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: spacing.x4 },
  content: { gap: spacing.x4, paddingBottom: spacing.x8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.x2 },
  detail: { minHeight: 48, justifyContent: 'center' },
});
