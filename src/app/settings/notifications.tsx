import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Bell, CarFront, CreditCard, Megaphone } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText, Card, Screen } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useSession } from '@/providers/SessionProvider';
import { defaultNotificationPreferences, notificationCategories, parseNotificationPreferences, type NotificationCategory, type NotificationPreferences } from '@/features/settings/notification-preferences';
import { useTheme } from '@/theme/provider';
import { componentSizes, radius, spacing } from '@/theme/tokens';

const preferenceKey = 'mon-combi.notifications';
const simulatedPreferences = new Map<string, NotificationPreferences>();
const categoryIcons = { requests: Bell, trips: CarFront, payments: CreditCard, news: Megaphone };

export default function NotificationSettingsRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { fakeSession, user } = useSession();
  const [preferences, setPreferences] = useState<NotificationPreferences>(defaultNotificationPreferences);
  const [storageError, setStorageError] = useState<'load' | 'save' | null>(null);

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
          const saved = await AsyncStorage.getItem(`${preferenceKey}.${user.id}`);
          const legacy = saved === null ? await AsyncStorage.getItem(preferenceKey) : null;
          parsed = parseNotificationPreferences(saved ?? legacy);
          hasInvalidSavedValue = Boolean((saved ?? legacy) && !parsed);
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

  const toggle = (category: NotificationCategory, enabled: boolean) => {
    const next = { ...preferences, [category]: enabled };
    setPreferences(next);
    setStorageError(null);
    // DEV-BYPASS: remove before launch
    if (fakeSession) {
      simulatedPreferences.set(fakeSession.profile.id, next);
      return;
    }
    if (!user) return;
    void AsyncStorage.setItem(`${preferenceKey}.${user.id}`, JSON.stringify(next)).catch((error: unknown) => {
      console.error('Unable to save local notification preferences', error);
      setStorageError('save');
    });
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
              onPress={() => toggle(category, !value)}
              style={styles.label}
            >
              <AppText variant="label">{t(`settings.notificationCategories.${category}`)}</AppText>
              <AppText variant="caption" style={{ color: colors.textMuted }}>{t(`settings.notificationCategories.${category}Description`)}</AppText>
            </Pressable>
            <Switch
              accessibilityLabel={t(`settings.notificationCategories.${category}`)}
              value={value}
              onValueChange={(enabled) => toggle(category, enabled)}
              trackColor={{ false: colors.chip, true: colors.orange }}
              thumbColor={colors.surface}
            />
          </Card>;
        })}
        <AppText variant="caption" style={{ color: colors.textMuted }}>{t('settings.notificationsLocalOnly')}</AppText>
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
