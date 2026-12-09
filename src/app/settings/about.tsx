import Constants from 'expo-constants';
import { ScrollView, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText, Card, Screen } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/provider';

export default function AboutSettingsRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const version = Constants.expoConfig?.version ?? '—';
  return (
    <Screen style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader back title={t('settings.aboutTitle')} />
        <Card>
          <AppText variant="title">{t('common.homeTitle')}</AppText>
          <AppText variant="label">{t('settings.about.version', { version })}</AppText>
          <AppText style={{ color: colors.textMuted }}>{t('settings.about.description')}</AppText>
          <AppText variant="caption" style={{ color: colors.textMuted }}>{t('common.brandLine')}</AppText>
          <AppText variant="caption" style={{ color: colors.textMuted }}>{t('settings.about.credits')}</AppText>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({ screen: { padding: spacing.x4 }, content: { gap: spacing.x4 } });
