import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { AppText, Button, Card, EmptyState, ErrorState, OfflineBanner, Screen, SectionTitle, Skeleton } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useNotifications, markAllNotificationsRead, markNotificationRead, type AppNotification } from '@/features/notifications/data';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/providers/SessionProvider';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';

const routes = ['/passenger/point', '/passenger/destinations', '/driver', '/driver/map', '/driver/verification', '/driver/services', '/driver/history'] as const;
const notificationEvents = [
  'request_accepted',
  'request_declined',
  'request_cancelled',
  'nearby_request',
  'payment_reminder',
  'payment_expired',
  'payment_confirmed',
  'passenger_payment_confirmed',
  'boarding_code_ready',
  'trip_started',
  'trip_departure_reminder',
  'trip_completed',
  'trip_cancelled_minimum',
  'trip_cancelled',
  'driver_arrived',
  'verification_valide',
  'verification_refuse',
  'service_change_decision',
  'new_review',
] as const;
type NotificationEvent = (typeof notificationEvents)[number];

function isNotificationRoute(route: string): boolean {
  return (routes as readonly string[]).includes(route)
    || /^\/request\/[a-zA-Z0-9-]+$/.test(route)
    || /^\/payment\/[a-zA-Z0-9-]+$/.test(route);
}

export default function NotificationsRoute() {
  const { t, i18n } = useTranslation();
  const query = useNotifications();
  const client = useQueryClient();
  const { user, fakeSession } = useSession();
  const userId = user?.id ?? fakeSession?.profile.id;
  const { colors } = useTheme();
  const [openError, setOpenError] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  const open = async (item: AppNotification) => {
    setOpenError(false);
    try {
      if (!item.read_at) await markNotificationRead(item.id);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['notifications', userId] }),
        client.invalidateQueries({ queryKey: ['notifications-unread', userId] }),
      ]);
      const route = item.data.route;
      if (typeof route === 'string' && isNotificationRoute(route)) router.push(route as Href);
    } catch {
      setOpenError(true);
    }
  };

  const markAll = async () => {
    setOpenError(false);
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      await Promise.all([
        client.invalidateQueries({ queryKey: ['notifications', userId] }),
        client.invalidateQueries({ queryKey: ['notifications-unread', userId] }),
      ]);
    } catch {
      setOpenError(true);
    } finally {
      setMarkingAll(false);
    }
  };

  const unreadCount = query.unreadCount.data ?? 0;

  return (
    <Screen style={styles.screen}>
      <FlatList
        data={query.data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <>
            <ScreenHeader back title={t('notifications.title')} />
            {unreadCount > 0 ? <Button compact variant="secondary" loading={markingAll} onPress={() => void markAll()}>{t('notifications.markAllRead')}</Button> : null}
            {openError ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t('notifications.markReadError')}</AppText> : null}
            {query.isLoading ? <><Skeleton height={90} /><Skeleton height={90} /></> : null}
            {query.isError ? <ErrorState title={t('notifications.error')} onRetry={() => void query.refetch()} /> : null}
            {query.isError && query.error instanceof TypeError ? <OfflineBanner /> : null}
          </>
        }
        ListEmptyComponent={query.isLoading || query.isError
          ? undefined
          : <EmptyState title={t('notifications.empty')} description={t('notifications.empty')} />}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={item.title} onPress={() => void open(item)}>
            <Card style={{ borderColor: item.read_at ? colors.border : colors.blue }}>
              <View style={styles.row}>
                <SectionTitle>{notificationText(t, item, 'title')}</SectionTitle>
                {!item.read_at ? <View style={[styles.dot, { backgroundColor: colors.orange }]} /> : null}
              </View>
              <AppText>{notificationText(t, item, 'body')}</AppText>
              <AppText variant="caption" style={{ color: colors.textMuted }}>
                {new Intl.DateTimeFormat(i18n.language.startsWith('en') ? 'en-US' : 'fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Douala' }).format(new Date(item.created_at))}
              </AppText>
            </Card>
          </Pressable>
        )}
      />
    </Screen>
  );
}

function notificationText(t: TFunction, item: AppNotification, part: 'title' | 'body'): string {
  const event = item.data.event;
  if (!isNotificationEvent(event)) return item[part];
  const fallback = item[part];
  const key = `notifications.events.${event}.${part}`;
  const reason = typeof item.data.reason === 'string' ? item.data.reason : '';
  return t(key, { defaultValue: fallback, reason });
}

function isNotificationEvent(value: unknown): value is NotificationEvent {
  return typeof value === 'string' && (notificationEvents as readonly string[]).includes(value);
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4 },
  content: { gap: spacing.x3, paddingBottom: spacing.x8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
