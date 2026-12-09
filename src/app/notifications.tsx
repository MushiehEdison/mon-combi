import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AppText, Card, EmptyState, ErrorState, OfflineBanner, Screen, SectionTitle, Skeleton } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useNotifications, markNotificationRead, type AppNotification } from '@/features/notifications/data';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/providers/SessionProvider';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';

const routes = ['/passenger/point', '/passenger/destinations', '/driver', '/driver/map', '/driver/verification'] as const;

export default function NotificationsRoute() {
  const { t } = useTranslation();
  const query = useNotifications();
  const client = useQueryClient();
  const { user } = useSession();
  const userId = user?.id;
  const { colors } = useTheme();
  const [openError, setOpenError] = useState(false);

  const open = async (item: AppNotification) => {
    setOpenError(false);
    try {
      if (!item.read_at) await markNotificationRead(item.id);
      await client.invalidateQueries({ queryKey: ['notifications', userId] });
      const route = item.data.route;
      if (typeof route === 'string' && (routes as readonly string[]).includes(route)) router.replace(route as Href);
    } catch {
      setOpenError(true);
    }
  };

  return (
    <Screen style={styles.screen}>
      <FlatList
        data={query.data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <>
            <ScreenHeader back title={t('notifications.title')} />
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
                <SectionTitle>{item.title}</SectionTitle>
                {!item.read_at ? <View style={[styles.dot, { backgroundColor: colors.orange }]} /> : null}
              </View>
              <AppText>{item.body}</AppText>
              <AppText variant="caption" style={{ color: colors.textMuted }}>
                {new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Douala' }).format(new Date(item.created_at))}
              </AppText>
            </Card>
          </Pressable>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4 },
  content: { gap: spacing.x3, paddingBottom: spacing.x8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
