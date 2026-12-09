import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText, Screen } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/provider';

// Ces conditions doivent être relues par un professionnel du droit au Cameroun avant lancement.
const sections = ['service', 'account', 'booking', 'conduct', 'cancellation'] as const;

export default function TermsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Screen style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader back title={t('legal.terms.title')} />
        <AppText style={{ color: colors.textMuted }}>{t('legal.terms.intro')}</AppText>
        {sections.map((section) => (
          <View key={section} style={styles.section}>
            <AppText variant="section">{t(`legal.terms.${section}Title`)}</AppText>
            <AppText style={{ color: colors.textMuted }}>{t(`legal.terms.${section}`)}</AppText>
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4 },
  content: { gap: spacing.x4, paddingBottom: spacing.x8 },
  section: { gap: spacing.x2 },
});
