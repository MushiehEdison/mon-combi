import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AppText, Button, Card, Screen } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useSession } from '@/providers/SessionProvider';
import { supabase } from '@/services/supabase';
import { useTheme } from '@/theme/provider';
import { radius, spacing } from '@/theme/tokens';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';

export default function DeleteAccountSettingsRoute() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { profile, fakeSession } = useSession();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  useUpdateReloadBlocker('delete-account-form', busy || confirm);
  const submit = async () => {
    setBusy(true);
    setConfirm(false);
    setResult('');
    setError('');
    if (fakeSession) {
      setResult(t('auth.settings.deleteSimulated'));
      setBusy(false);
      return;
    }
    if (!profile || !supabase) {
      setBusy(false);
      setError(t('auth.settings.deleteError'));
      return;
    }
    try {
      const { error: requestError } = await supabase.from('data_deletion_requests').insert({ user_id: profile.id });
      if (requestError?.code === '23505') {
        setResult(t('auth.settings.deleteAlreadyRequested'));
        return;
      }
      if (requestError) {
        setError(t('auth.settings.deleteError'));
        return;
      }
      setResult(t('auth.settings.deleteSubmitted'));
    } catch {
      setError(t('auth.settings.deleteError'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader back title={t('auth.settings.delete')} />
        <Card>
          <AppText variant="section">{t('settings.delete.heading')}</AppText>
          <AppText style={{ color: colors.textMuted }}>{t('auth.settings.deleteInfo')}</AppText>
          <AppText style={{ color: colors.textMuted }}>{t('settings.delete.draftDetails')}</AppText>
          {result ? <AppText accessibilityRole="alert" style={{ color: colors.orangeText }}>{result}</AppText> : null}
          {error ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{error}</AppText> : null}
          <Button variant="danger" disabled={busy} onPress={() => setConfirm(true)}>{t('auth.settings.delete')}</Button>
          <Button variant="secondary" disabled={busy} onPress={() => router.back()}>{t('common.annuler')}</Button>
        </Card>
      </ScrollView>
      <Modal transparent visible={confirm} animationType="fade" onRequestClose={() => setConfirm(false)}>
        <View style={[styles.backdrop, { backgroundColor: `${colors.overlay}99` }]}>
          <View style={[styles.modal, { backgroundColor: colors.surface }]}>
            <AppText variant="title">{t('auth.settings.delete')}</AppText>
            <AppText style={{ color: colors.textMuted }}>{t('auth.settings.deleteInfo')}</AppText>
            <Button variant="danger" loading={busy} onPress={() => void submit()}>{t('auth.settings.deleteConfirm')}</Button>
            <Button variant="secondary" disabled={busy} onPress={() => setConfirm(false)}>{t('common.annuler')}</Button>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: spacing.x4 },
  content: { gap: spacing.x4 },
  backdrop: { flex: 1, justifyContent: 'flex-end', padding: spacing.x3 },
  modal: { borderRadius: radius.sheet, padding: spacing.x6, gap: spacing.x4 },
});
