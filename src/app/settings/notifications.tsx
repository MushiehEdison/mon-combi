import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Bell, CarFront, CreditCard, Megaphone } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText, Button, Card, Screen } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useSession } from '@/providers/SessionProvider';
import { defaultNotificationPreferences, notificationCategories, parseNotificationPreferences, type NotificationCategory, type NotificationPreferences } from '@/features/settings/notification-preferences';
import { useTheme } from '@/theme/provider';
import { componentSizes, radius, spacing } from '@/theme/tokens';
import { supabase } from '@/services/supabase';
import { registerPushToken } from '@/services/push-notifications';

const preferenceKey = 'mon-combi.notifications';
const simulatedPreferences = new Map<string, NotificationPreferences>();
const categoryIcons = { requests: Bell, trips: CarFront, payments: CreditCard, news: Megaphone };

export default function NotificationSettingsRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { fakeSession, user } = useSession();
  const [preferences, setPreferences] = useState<NotificationPreferences>(defaultNotificationPreferences);
  const [storageError, setStorageError] = useState<'load' | 'save' | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushError, setPushError] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        await Promise.resolve();
        let parsed: NotificationPreferences | null = null;
        let hasInvalidSavedValue = false;
        // DEV-BYPASS: remove before launch
        if (fakeSession) {
          parsed = simulatedPreferences.get(fakeSession.profile.id) ?? defaultNotificationPreferences;
        } else if (user) {
          if (!supabase) throw new Error('supabase_configuration');
          const { data, error } = await supabase.from('notification_preferences')
            .select('requests,trips,payments,news')
            .eq('user_id', user.id)
            .maybeSingle();
          if (error) throw error;
          if (data) {
            parsed = { requests: data.requests, trips: data.trips, payments: data.payments, news: data.news };
          } else {
            const saved = await AsyncStorage.getItem(`${preferenceKey}.${user.id}`);
            const legacy = saved === null ? await AsyncStorage.getItem(preferenceKey) : null;
            parsed = parseNotificationPreferences(saved ?? legacy);
            hasInvalidSavedValue = Boolean((saved ?? legacy) && !parsed);
            parsed ??= defaultNotificationPreferences;
            const { error: saveError } = await supabase.from('notification_preferences').upsert(
              { user_id: user.id, ...parsed },
              { onConflict: 'user_id' },
            );
            if (saveError) throw saveError;
          }
        } else {
          parsed = defaultNotificationPreferences;
        }
        if (active) {
          setPreferences(parsed ?? defaultNotificationPreferences);
          setStorageError(hasInvalidSavedValue ? 'load' : null);
        }
      } catch (error) {
        console.error('Unable to load local notification preferences', error);
        if (active) setStorageError('load');
      }
    };
    void load();
    return () => { active = false; };
  }, [fakeSession, user]);

  const toggle = async (category: NotificationCategory, enabled: boolean) => {
    const next = { ...preferences, [category]: enabled };
    setStorageError(null);
    // DEV-BYPASS: remove before launch
    if (fakeSession) {
      setPreferences(next);
      simulatedPreferences.set(fakeSession.profile.id, next);
      return;
    }
    if (!user || !supabase) return;
    const { error } = await supabase.from('notification_preferences').upsert(
      { user_id: user.id, ...next },
      { onConflict: 'user_id' },
    );
    if (error) {
      console.error('Unable to save notification preferences', error);
      setStorageError('save');
      return;
    }
    setPreferences(next);
  };

  const enablePush = async () => {
    setPushBusy(true);
    setPushError(false);
    try {
      const registered = await registerPushToken(true);
      setPushEnabled(registered === true);
      setPushError(registered === false);
    } catch (error) {
      console.error('Unable to register push notifications', error);
      setPushError(true);
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <Screen style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader back title={t('settings.notifications')} />
        <AppText style={{ color: colors.textMuted }}>{t('settings.notificationsDescription')}</AppText>
        {notificationCategories.map((category) => {
          const Icon = categoryIcons[category];
          const value = preferences[category];
          return <Card key={category} style={styles.row}>
            <View style={[styles.icon, { backgroundColor: colors.blueTint }]}><Icon size={componentSizes.settingsGlyph} color={colors.blue} /></View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(`settings.notificationCategories.${category}`)}
              accessibilityState={{ selected: value }}
              onPress={() => void toggle(category, !value)}
              style={styles.label}
            >
              <AppText variant="label">{t(`settings.notificationCategories.${category}`)}</AppText>
              <AppText variant="caption" style={{ color: colors.textMuted }}>{t(`settings.notificationCategories.${category}Description`)}</AppText>
            </Pressable>
            <Switch
              accessibilityLabel={t(`settings.notificationCategories.${category}`)}
              value={value}
              onValueChange={(enabled) => void toggle(category, enabled)}
              trackColor={{ false: colors.chip, true: colors.orange }}
              thumbColor={colors.surface}
            />
          </Card>;
        })}
        <AppText variant="caption" style={{ color: colors.textMuted }}>{t('settings.notificationsDescription')}</AppText>
        <AppText variant="caption" style={{ color: colors.textMuted }}>{t('settings.pushPermissionExplanation')}</AppText>
        <Button variant="secondary" loading={pushBusy} disabled={pushEnabled} onPress={() => void enablePush()}>
          {t(pushEnabled ? 'settings.pushEnabled' : 'settings.enablePush')}
        </Button>
        {pushError ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t('settings.pushError')}</AppText> : null}
        {storageError ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t(storageError === 'load' ? 'settings.notificationsLoadError' : 'settings.notificationsSaveError')}</AppText> : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4 },
  content: { gap: spacing.x4 },
  row: { minHeight: componentSizes.notificationRow, flexDirection: 'row', alignItems: 'center', gap: spacing.x3 },
  icon: { width: componentSizes.settingsIconLarge, height: componentSizes.settingsIconLarge, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, minHeight: spacing.touchTarget, justifyContent: 'center', gap: spacing.x1 },
});
