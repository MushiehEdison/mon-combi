import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ChevronDown, ChevronUp, MessageCircle, Phone } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppText, Button, Card, Screen } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SUPPORT_CONTACT } from '@/config/support';
import { useTheme } from '@/theme/provider';
import { componentSizes, radius, spacing } from '@/theme/tokens';

const faqTopics = ['booking', 'payment', 'cancellation', 'verification'] as const;

export default function HelpSettingsRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [expandedFaq, setExpandedFaq] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const whatsapp = SUPPORT_CONTACT.whatsapp.replace(/\D/g, '');
  const phone = SUPPORT_CONTACT.phone.replace(/[^\d+]/g, '');
  const openContact = async (url: string) => {
    try {
      await Linking.openURL(url);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  return (
    <Screen style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader back title={t('settings.help.title')} />
        <Card>
          <View style={[styles.icon, { backgroundColor: colors.orangeTint }]}><MessageCircle size={componentSizes.settingsGlyphLarge} color={colors.orangeText} /></View>
          <AppText variant="section">{t('settings.help.heading')}</AppText>
          <AppText style={{ color: colors.textMuted }}>{t('settings.help.description')}</AppText>
          <Button disabled={!whatsapp} onPress={() => void openContact(`https://wa.me/${whatsapp}`)} icon={<MessageCircle size={componentSizes.settingsGlyph} color={colors.onOrange} />}>{t('settings.help.contact')}</Button>
          <Button variant="secondary" disabled={!phone} onPress={() => void openContact(`tel:${phone}`)} icon={<Phone size={componentSizes.settingsGlyph} color={colors.text} />}>{t('settings.help.phone')}</Button>
          {!whatsapp || !phone ? <AppText variant="caption" style={{ color: colors.textMuted }}>{t('settings.help.unavailable')}</AppText> : null}
          {failed ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t('settings.help.openError')}</AppText> : null}
        </Card>
        <AppText variant="section">{t('settings.help.faqTitle')}</AppText>
        <Card style={styles.faqCard}>
          {faqTopics.map((topic, index) => {
            const expanded = expandedFaq === topic;
            const Chevron = expanded ? ChevronUp : ChevronDown;
            return <View key={topic}>
              {index > 0 ? <View style={[styles.separator, { backgroundColor: colors.border }]} /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() => setExpandedFaq(expanded ? null : topic)}
                style={styles.faqQuestion}
              >
                <AppText variant="label" style={styles.faqText}>{t(`settings.help.faq.${topic}.question`)}</AppText>
                <Chevron size={componentSizes.settingsGlyph} color={colors.textMuted} />
              </Pressable>
              {expanded ? <AppText style={[styles.faqAnswer, { color: colors.textMuted }]}>{t(`settings.help.faq.${topic}.answer`)}</AppText> : null}
            </View>;
          })}
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4 },
  content: { gap: spacing.x4 },
  icon: { width: spacing.touchTarget, height: spacing.touchTarget, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center' },
  faqCard: { paddingVertical: 0 },
  separator: { height: StyleSheet.hairlineWidth },
  faqQuestion: { minHeight: spacing.touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.x3, paddingVertical: spacing.x3 },
  faqText: { flex: 1 },
  faqAnswer: { paddingBottom: spacing.x4 },
});
