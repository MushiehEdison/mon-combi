import { ScrollView, StyleSheet, View } from 'react-native';
import { Check, Languages } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppText, Card, Screen } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { componentSizes, lineWidth, radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/provider';

export default function LanguageSettingsRoute() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const language = i18n.resolvedLanguage === 'en' ? 'english' : 'french';
  return (
    <Screen style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader back title={t('settings.language.title')} />
        <AppText style={{ color: colors.textMuted }}>{t('settings.language.description')}</AppText>
        <Card style={[styles.language, { borderColor: colors.orange, borderWidth: lineWidth.standard }]}>
          <View style={[styles.icon, { backgroundColor: colors.orangeTint }]}><Languages size={componentSizes.settingsGlyph} color={colors.orangeText} /></View>
          <View style={{ flex: 1 }}>
            <AppText variant="label">{t(`settings.language.${language}`)}</AppText>
            <AppText variant="caption" style={{ color: colors.textMuted }}>{t('settings.language.followsDevice')}</AppText>
          </View>
          <Check size={componentSizes.settingsGlyph} color={colors.orangeText} />
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4 },
  content: { gap: spacing.x4 },
  language: { minHeight: componentSizes.languageRow, flexDirection: 'row', alignItems: 'center', gap: spacing.x3 },
  icon: { width: componentSizes.settingsIconLarge, height: componentSizes.settingsIconLarge, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center' },
});
